import {
  FIST_CURL_TOLERANCE_RATIO,
  FIST_DELETE_RADIUS_PX,
  FIST_HOLD_DURATION_S,
  FIST_POST_DELETE_COOLDOWN_MS,
  FIST_STILL_MAX_SPEED_PX_S,
  GRAB_ENDPOINT_RADIUS_PX,
  HUD_TIP_THROTTLE_MS,
  PINCH_END_GAP,
  PINCH_MAX_START_DIST_PX,
  PINCH_START_GAP,
  PLUCK_COOLDOWN_MS,
  PLUCK_MIN_INTENSITY,
  PLUCK_MIN_SPEED_PX_S,
  PLUCK_SPEED_RANGE_PX_S,
  STRING_LABEL_DURATION_PLUCK_S,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './config';
import type { HudPanel } from './hud';
import type { ScaleNote } from './scales';
import { distanceBetween, type StringManager } from './strings';
import type { HandSlotId, Point, TrackedHand } from './tracker';

export type HandGestureMode =
  | 'idle'
  | 'grabbing_endpoint'
  | 'creating_string'
  | 'fist_holding';

export interface GrabTarget {
  stringId: number;
  endpoint: 'a' | 'b';
}

export interface HandGestureState {
  id: HandSlotId;
  isPresent: boolean;
  isPinching: boolean;
  pinchPoint: Point | null;
  gap: number;
  mode: HandGestureMode;
  grabTarget: GrabTarget | null;
  fistCenter: Point | null;
  fistProgress: number;
  fistCooldownUntilMs: number;
  prevIndexTip: Point | null;
  prevTimeMs: number | null;
}

export interface PluckEvent {
  handId: HandSlotId;
  stringId: number;
  stringColor: string;
  midi: number;
  noteName: string;
  gain: number;
  speedPxPerSec: number;
  point: Point;
}

const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_PIP = 6;
const INDEX_TIP = 8;
const MIDDLE_MCP = 9;
const MIDDLE_PIP = 10;
const MIDDLE_TIP = 12;
const RING_PIP = 14;
const RING_TIP = 16;
const PINKY_PIP = 18;
const PINKY_TIP = 20;

function createDefaultHandState(id: HandSlotId): HandGestureState {
  return {
    id,
    isPresent: false,
    isPinching: false,
    pinchPoint: null,
    gap: 1,
    mode: 'idle',
    grabTarget: null,
    fistCenter: null,
    fistProgress: 0,
    fistCooldownUntilMs: 0,
    prevIndexTip: null,
    prevTimeMs: null,
  };
}

function isFistCurled(landmarks: readonly Point[]): boolean {
  const wrist = landmarks[WRIST];
  if (!wrist) return false;

  const fingerPairs: readonly [number, number][] = [
    [INDEX_TIP, INDEX_PIP],
    [MIDDLE_TIP, MIDDLE_PIP],
    [RING_TIP, RING_PIP],
    [PINKY_TIP, PINKY_PIP],
  ];

  for (const [tipIdx, pipIdx] of fingerPairs) {
    const tip = landmarks[tipIdx];
    const pip = landmarks[pipIdx];
    if (!tip || !pip) return false;

    const tipToWrist = distanceBetween(tip, wrist);
    const pipToWrist = distanceBetween(pip, wrist);
    if (tipToWrist >= pipToWrist * FIST_CURL_TOLERANCE_RATIO) {
      return false;
    }
  }

  return true;
}

function segmentsIntersect(p1: Point, p2: Point, a: Point, b: Point): Point | null {
  const rX = p2.x - p1.x;
  const rY = p2.y - p1.y;
  const sX = b.x - a.x;
  const sY = b.y - a.y;

  const denom = rX * sY - rY * sX;
  const qpx = a.x - p1.x;
  const qpy = a.y - p1.y;

  if (Math.abs(denom) < 1e-6) {
    const cross = qpx * rY - qpy * rX;
    if (Math.abs(cross) > 1e-4) return null;
    const minPX = Math.min(p1.x, p2.x);
    const maxPX = Math.max(p1.x, p2.x);
    const minPY = Math.min(p1.y, p2.y);
    const maxPY = Math.max(p1.y, p2.y);
    const overlap =
      Math.max(minPX, Math.min(a.x, b.x)) <= Math.min(maxPX, Math.max(a.x, b.x)) &&
      Math.max(minPY, Math.min(a.y, b.y)) <= Math.min(maxPY, Math.max(a.y, b.y));
    return overlap ? { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 } : null;
  }

  const t = (qpx * sY - qpy * sX) / denom;
  const u = (qpx * rY - qpy * rX) / denom;

  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return {
      x: p1.x + t * rX,
      y: p1.y + t * rY,
    };
  }
  return null;
}

export class GestureController {
  private states: [HandGestureState, HandGestureState] = [
    createDefaultHandState(0),
    createDefaultHandState(1),
  ];

  getHandStates(): readonly HandGestureState[] {
    return this.states;
  }

  update(
    hands: readonly TrackedHand[],
    nowMs: number,
    stringManager: StringManager,
    scaleNotes: readonly ScaleNote[],
    hud: HudPanel
  ): PluckEvent[] {
    const pluckEvents: PluckEvent[] = [];
    const handById = new Map<HandSlotId, TrackedHand>();
    for (const hand of hands) {
      handById.set(hand.id, hand);
    }

    const hadCreating =
      this.states[0].mode === 'creating_string' ||
      this.states[1].mode === 'creating_string';

    let missingHandCancelledPinch = false;
    const justStartedPinch: [boolean, boolean] = [false, false];

    // 1. Update status cubitan per slot tangan (0 dan 1)
    for (const slotId of [0, 1] as const) {
      const hand = handById.get(slotId);
      const state = this.states[slotId];

      if (!hand) {
        if (state.isPresent) {
          hud.log('hand left the picture', 'let it go', nowMs);
        }
        if (state.isPinching) {
          missingHandCancelledPinch = true;
        }
        this.states[slotId] = createDefaultHandState(slotId);
        continue;
      }

      if (!state.isPresent) {
        hud.log('new hand, 21 points', 'follow it', nowMs);
      }
      state.isPresent = true;

      const wrist = hand.landmarks[WRIST];
      const thumbTip = hand.landmarks[THUMB_TIP];
      const indexTip = hand.landmarks[INDEX_TIP];
      const middleMcp = hand.landmarks[MIDDLE_MCP];

      if (!wrist || !thumbTip || !indexTip || !middleMcp) {
        if (state.isPinching) {
          missingHandCancelledPinch = true;
        }
        this.states[slotId] = createDefaultHandState(slotId);
        continue;
      }

      const wasPinching = state.isPinching;
      const pinchDist = distanceBetween(thumbTip, indexTip);
      const handScale = Math.max(distanceBetween(wrist, middleMcp), 1e-4);
      const gap = pinchDist / handScale;
      state.gap = gap;

      if (!state.isPinching && gap < PINCH_START_GAP) {
        state.isPinching = true;
      } else if (state.isPinching && gap > PINCH_END_GAP) {
        state.isPinching = false;
      }

      justStartedPinch[slotId] = !wasPinching && state.isPinching;
      if (justStartedPinch[slotId]) {
        hud.log(`fingers touch, gap ${gap.toFixed(2)}`, 'pinch', nowMs);
      }

      state.pinchPoint = state.isPinching
        ? {
            x: (thumbTip.x + indexTip.x) * 0.5,
            y: (thumbTip.y + indexTip.y) * 0.5,
          }
        : null;

      // Log posisi ujung telunjuk secara ter-throttle agar rapi seperti video demo
      const normX = (indexTip.x / WORLD_WIDTH).toFixed(3);
      const normY = (indexTip.y / WORLD_HEIGHT).toFixed(3);
      hud.log(
        `index tip ${normX}, ${normY}`,
        `gap ${gap.toFixed(2)}`,
        nowMs,
        `tip-${slotId}`,
        HUD_TIP_THROTTLE_MS
      );
    }

    // 2. Prioritas F5: Lanjutkan atau mulai grabbing_endpoint (radius 30 px dari ujung senar)
    for (const slotId of [0, 1] as const) {
      const state = this.states[slotId];

      if (state.mode === 'grabbing_endpoint') {
        if (state.isPinching && state.pinchPoint && state.grabTarget) {
          const moved = stringManager.moveEndpoint(
            state.grabTarget.stringId,
            state.grabTarget.endpoint,
            state.pinchPoint,
            scaleNotes
          );
          if (!moved) {
            state.grabTarget = null;
            state.mode = 'idle';
          }
        } else {
          state.grabTarget = null;
          state.mode = 'idle';
        }
        continue;
      }

      if (justStartedPinch[slotId] && state.pinchPoint) {
        const otherSlot: HandSlotId = slotId === 0 ? 1 : 0;
        const otherGrab = this.states[otherSlot].grabTarget;
        const target = this.findEndpointWithinRadius(
          state.pinchPoint,
          stringManager,
          GRAB_ENDPOINT_RADIUS_PX,
          otherGrab
        );
        if (target) {
          if (hadCreating) {
            stringManager.clearDraft();
            if (this.states[otherSlot].mode === 'creating_string') {
              this.states[otherSlot].mode = 'idle';
            }
          }
          state.mode = 'grabbing_endpoint';
          state.grabTarget = target;
          state.fistProgress = 0;
          state.fistCenter = null;
          stringManager.moveEndpoint(
            target.stringId,
            target.endpoint,
            state.pinchPoint,
            scaleNotes
          );
          hud.log('pinch near endpoint', `move string ${target.stringId}`, nowMs);
        }
      }
    }

    const s0 = this.states[0];
    const s1 = this.states[1];

    // 3. F3 Buat senar (hanya jika tidak sedang grabbing_endpoint)
    if (s0.mode === 'creating_string' || s1.mode === 'creating_string') {
      if (missingHandCancelledPinch) {
        stringManager.clearDraft();
        if (s0.mode === 'creating_string') s0.mode = 'idle';
        if (s1.mode === 'creating_string') s1.mode = 'idle';
      } else if (s0.isPinching && s1.isPinching && s0.pinchPoint && s1.pinchPoint) {
        stringManager.setDraft(s0.pinchPoint, s1.pinchPoint, scaleNotes);
      } else {
        const draftLen = Math.round(stringManager.getDraft()?.lengthPx ?? 0);
        const created = stringManager.commitDraft(scaleNotes);
        if (created) {
          hud.log(
            `let go, ${draftLen} px`,
            `string ${created.id} is ${created.noteName}`,
            nowMs
          );
        }
        if (s0.mode === 'creating_string') s0.mode = 'idle';
        if (s1.mode === 'creating_string') s1.mode = 'idle';
      }
    } else if (
      s0.isPinching &&
      s1.isPinching &&
      s0.pinchPoint &&
      s1.pinchPoint &&
      s0.mode === 'idle' &&
      s1.mode === 'idle' &&
      stringManager.canAddString()
    ) {
      const startDist = distanceBetween(s0.pinchPoint, s1.pinchPoint);
      if (startDist < PINCH_MAX_START_DIST_PX) {
        s0.mode = 'creating_string';
        s1.mode = 'creating_string';
        s0.fistProgress = 0;
        s1.fistProgress = 0;
        stringManager.setDraft(s0.pinchPoint, s1.pinchPoint, scaleNotes);
        hud.log('both hands pinch', 'pull a string', nowMs);
      }
    }

    // 4. F6 Kepalan hapus & F4 Petikan senar per tangan
    const strings = stringManager.getStrings();
    for (const slotId of [0, 1] as const) {
      const hand = handById.get(slotId);
      const state = this.states[slotId];
      if (!hand) continue;

      const dt =
        state.prevTimeMs !== null
          ? Math.min(Math.max((nowMs - state.prevTimeMs) / 1000, 0.001), 0.1)
          : 0.016;

      const canCheckFist =
        !state.isPinching &&
        (state.mode === 'idle' || state.mode === 'fist_holding') &&
        nowMs >= state.fistCooldownUntilMs;

      if (canCheckFist && isFistCurled(hand.landmarks)) {
        const wrist = hand.landmarks[WRIST]!;
        const middleMcp = hand.landmarks[MIDDLE_MCP]!;
        const center: Point = {
          x: (wrist.x + middleMcp.x) * 0.5,
          y: (wrist.y + middleMcp.y) * 0.5,
        };

        const prevCenter = state.fistCenter;
        const fistSpeed = prevCenter ? distanceBetween(prevCenter, center) / dt : 0;
        const nearest = stringManager.findNearestString(center, FIST_DELETE_RADIUS_PX);

        if (nearest && fistSpeed <= FIST_STILL_MAX_SPEED_PX_S) {
          state.mode = 'fist_holding';
          state.fistCenter = center;
          state.fistProgress = Math.min(1, state.fistProgress + dt / FIST_HOLD_DURATION_S);

          if (state.fistProgress >= 1) {
            stringManager.removeById(nearest.id);
            hud.log('fist hold 1.0s', `remove string ${nearest.id}`, nowMs);
            state.fistProgress = 0;
            state.fistCenter = null;
            state.mode = 'idle';
            state.fistCooldownUntilMs = nowMs + FIST_POST_DELETE_COOLDOWN_MS;
          }
        } else {
          state.fistProgress = 0;
          state.fistCenter = center;
          if (state.mode === 'fist_holding') state.mode = 'idle';
        }
      } else {
        state.fistProgress = 0;
        state.fistCenter = null;
        if (state.mode === 'fist_holding') state.mode = 'idle';
      }

      const currTip = hand.rawIndexTip;
      if (
        !state.isPinching &&
        state.mode === 'idle' &&
        state.prevIndexTip &&
        state.prevTimeMs !== null
      ) {
        const speedPxPerSec = distanceBetween(state.prevIndexTip, currTip) / dt;

        if (speedPxPerSec > PLUCK_MIN_SPEED_PX_S) {
          for (const s of strings) {
            const lastPluck = s.lastPluckedAtByHand[slotId] ?? -Infinity;
            if (nowMs - lastPluck < PLUCK_COOLDOWN_MS) continue;

            const hitPoint = segmentsIntersect(state.prevIndexTip, currTip, s.a, s.b);
            if (!hitPoint) continue;

            s.lastPluckedAtByHand[slotId] = nowMs;
            const intensity = Math.min(
              1.0,
              Math.max(
                PLUCK_MIN_INTENSITY,
                (speedPxPerSec - PLUCK_MIN_SPEED_PX_S) / PLUCK_SPEED_RANGE_PX_S
              )
            );
            s.vibrationAmplitude = Math.max(s.vibrationAmplitude, 6 + intensity * 14);
            s.noteLabelTimer = STRING_LABEL_DURATION_PLUCK_S;

            stringManager.spawnParticles(hitPoint, s.color, intensity);
            hud.log(
              `flick ${Math.round(speedPxPerSec)} px/s`,
              `play ${s.noteName}`,
              nowMs
            );

            pluckEvents.push({
              handId: slotId,
              stringId: s.id,
              stringColor: s.color,
              midi: s.midi,
              noteName: s.noteName,
              gain: intensity,
              speedPxPerSec,
              point: hitPoint,
            });
          }
        }
      }

      state.prevIndexTip = { ...currTip };
      state.prevTimeMs = nowMs;
    }

    return pluckEvents;
  }

  private findEndpointWithinRadius(
    point: Point,
    stringManager: StringManager,
    radiusPx: number,
    excluded: GrabTarget | null
  ): GrabTarget | null {
    let best: GrabTarget | null = null;
    let bestDist = radiusPx;

    for (const s of stringManager.getStrings()) {
      if (!(excluded && excluded.stringId === s.id && excluded.endpoint === 'a')) {
        const da = distanceBetween(point, s.a);
        if (da <= bestDist) {
          bestDist = da;
          best = { stringId: s.id, endpoint: 'a' };
        }
      }
      if (!(excluded && excluded.stringId === s.id && excluded.endpoint === 'b')) {
        const db = distanceBetween(point, s.b);
        if (db <= bestDist) {
          bestDist = db;
          best = { stringId: s.id, endpoint: 'b' };
        }
      }
    }

    return best;
  }
}
