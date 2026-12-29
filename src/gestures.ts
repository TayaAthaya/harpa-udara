import {
  PINCH_END_GAP,
  PINCH_MAX_START_DIST_PX,
  PINCH_START_GAP,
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
  };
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
    stringManager: StringManager,
    scaleNotes: readonly ScaleNote[]
  ): void {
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
        // Tangan hilang dari frame -> batalkan cubitan & pratinjau tanpa menyimpan
        stringManager.clearDraft();
        if (s0.mode === 'creating_string') s0.mode = 'idle';
        if (s1.mode === 'creating_string') s1.mode = 'idle';
        return;
      }

      if (s0.isPinching && s1.isPinching && s0.pinchPoint && s1.pinchPoint) {
        stringManager.setDraft(s0.pinchPoint, s1.pinchPoint, scaleNotes);
        return;
      }

      // Salah satu atau kedua tangan melepas cubitan secara normal -> simpan jika valid
      stringManager.commitDraft(scaleNotes);
      s0.mode = 'idle';
      s1.mode = 'idle';
      return;
    }

    // 3. Mulai membuat senar jika kedua tangan mencubit berdekatan (< 150 px)
    if (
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
        stringManager.setDraft(s0.pinchPoint, s1.pinchPoint, scaleNotes);
      }
    }
  }
}
