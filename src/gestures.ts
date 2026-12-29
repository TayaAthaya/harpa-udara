import {
  PINCH_END_GAP,
  PINCH_MAX_START_DIST_PX,
  PINCH_START_GAP,
  PLUCK_COOLDOWN_MS,
  PLUCK_MIN_SPEED_PX_S,
} from './config';
import type { ScaleNote } from './scales';
import { distanceBetween, type StringManager } from './strings';
import type { HandSlotId, Point, TrackedHand } from './tracker';

export type HandGestureMode =
  | 'idle'
  | 'grabbing_endpoint'
  | 'creating_string'
  | 'fist_holding';

export interface HandGestureState {
  id: HandSlotId;
  isPinching: boolean;
  pinchPoint: Point | null;
  gap: number;
  mode: HandGestureMode;
  prevIndexTip: Point | null;
  prevTimeMs: number | null;
}

export interface PluckEvent {
  handId: HandSlotId;
  stringId: number;
  midi: number;
  noteName: string;
  gain: number;
  speedPxPerSec: number;
  point: Point;
}

const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_TIP = 8;
const MIDDLE_MCP = 9;

function createDefaultHandState(id: HandSlotId): HandGestureState {
  return {
    id,
    isPinching: false,
    pinchPoint: null,
    gap: 1,
    mode: 'idle',
    prevIndexTip: null,
    prevTimeMs: null,
  };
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
    // Cek kolinear dengan proyeksi bounding box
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
    scaleNotes: readonly ScaleNote[]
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

    // 1. Update status cubitan per slot tangan (0 dan 1)
    for (const slotId of [0, 1] as const) {
      const hand = handById.get(slotId);
      const state = this.states[slotId];

      if (!hand) {
        if (state.isPinching) {
          missingHandCancelledPinch = true;
        }
        this.states[slotId] = createDefaultHandState(slotId);
        continue;
      }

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

      const pinchDist = distanceBetween(thumbTip, indexTip);
      const handScale = Math.max(distanceBetween(wrist, middleMcp), 1e-4);
      const gap = pinchDist / handScale;
      state.gap = gap;

      if (!state.isPinching && gap < PINCH_START_GAP) {
        state.isPinching = true;
      } else if (state.isPinching && gap > PINCH_END_GAP) {
        state.isPinching = false;
      }

      state.pinchPoint = state.isPinching
        ? {
            x: (thumbTip.x + indexTip.x) * 0.5,
            y: (thumbTip.y + indexTip.y) * 0.5,
          }
        : null;
    }

    const s0 = this.states[0];
    const s1 = this.states[1];

    // 2. Jika sedang membuat senar, periksa kelanjutan atau pelepasan
    if (hadCreating) {
      if (missingHandCancelledPinch) {
        stringManager.clearDraft();
        if (s0.mode === 'creating_string') s0.mode = 'idle';
        if (s1.mode === 'creating_string') s1.mode = 'idle';
      } else if (s0.isPinching && s1.isPinching && s0.pinchPoint && s1.pinchPoint) {
        stringManager.setDraft(s0.pinchPoint, s1.pinchPoint, scaleNotes);
      } else {
        stringManager.commitDraft(scaleNotes);
        s0.mode = 'idle';
        s1.mode = 'idle';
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
      // 3. Mulai membuat senar jika kedua tangan mencubit berdekatan (< 150 px)
      const startDist = distanceBetween(s0.pinchPoint, s1.pinchPoint);
      if (startDist < PINCH_MAX_START_DIST_PX) {
        s0.mode = 'creating_string';
        s1.mode = 'creating_string';
        stringManager.setDraft(s0.pinchPoint, s1.pinchPoint, scaleNotes);
      }
    }

    // 4. Deteksi petikan senar (F4) — tangan yang sedang mencubit tidak memetik
    const strings = stringManager.getStrings();
    for (const slotId of [0, 1] as const) {
      const hand = handById.get(slotId);
      const state = this.states[slotId];
      if (!hand) continue;

      const currTip = hand.landmarks[INDEX_TIP];
      if (!currTip) continue;

      if (
        !state.isPinching &&
        state.mode === 'idle' &&
        state.prevIndexTip &&
        state.prevTimeMs !== null
      ) {
        const dt = Math.min(Math.max((nowMs - state.prevTimeMs) / 1000, 0.001), 0.1);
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
              Math.max(0.15, (speedPxPerSec - PLUCK_MIN_SPEED_PX_S) / 2500)
            );
            s.vibrationAmplitude = Math.max(s.vibrationAmplitude, 6 + intensity * 14);
            s.noteLabelTimer = 1.2;

            pluckEvents.push({
              handId: slotId,
              stringId: s.id,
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
}
