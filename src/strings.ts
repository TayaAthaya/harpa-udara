import { MAX_STRINGS, MIN_STRING_LENGTH_PX, STRING_COLORS } from './config';
import { mapLengthToNote, type ScaleNote } from './scales';
import type { Point } from './tracker';

export interface HarpString {
  id: number;
  a: Point;
  b: Point;
  midi: number;
  noteName: string;
  color: string;
  vibrationAmplitude: number;
  vibrationPhase: number;
  lastPluckedAtByHand: Record<number, number>;
  noteLabelTimer: number;
}

export interface DraftString {
  a: Point;
  b: Point;
  lengthPx: number;
  midi: number;
  noteName: string;
  color: string;
  isValidLength: boolean;
}

export function distanceBetween(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export class StringManager {
  private strings: HarpString[] = [];
  private draft: DraftString | null = null;
  private nextId = 1;
  private nextColorIndex = 0;

  getStrings(): readonly HarpString[] {
    return this.strings;
  }

  getDraft(): DraftString | null {
    return this.draft;
  }

  canAddString(): boolean {
    return this.strings.length < MAX_STRINGS;
  }

  getNextColor(): string {
    return STRING_COLORS[this.nextColorIndex % STRING_COLORS.length] ?? STRING_COLORS[0];
  }

  setDraft(a: Point, b: Point, scaleNotes: readonly ScaleNote[]): DraftString {
    const lengthPx = distanceBetween(a, b);
    const note = mapLengthToNote(lengthPx, scaleNotes);
    const draft: DraftString = {
      a: { ...a },
      b: { ...b },
      lengthPx,
      midi: note.midi,
      noteName: note.name,
      color: this.getNextColor(),
      isValidLength: lengthPx >= MIN_STRING_LENGTH_PX,
    };
    this.draft = draft;
    return draft;
  }

  clearDraft(): void {
    this.draft = null;
  }

  commitDraft(scaleNotes: readonly ScaleNote[]): HarpString | null {
    const draft = this.draft;
    this.draft = null;
    if (!draft) return null;

    const lengthPx = distanceBetween(draft.a, draft.b);
    if (lengthPx < MIN_STRING_LENGTH_PX || !this.canAddString()) {
      return null;
    }

    const note = mapLengthToNote(lengthPx, scaleNotes);
    const created: HarpString = {
      id: this.nextId++,
      a: { ...draft.a },
      b: { ...draft.b },
      midi: note.midi,
      noteName: note.name,
      color: this.getNextColor(),
      vibrationAmplitude: 0,
      vibrationPhase: 0,
      lastPluckedAtByHand: {},
      noteLabelTimer: 1.5,
    };

    this.nextColorIndex++;
    this.strings.push(created);
    return created;
  }

  update(dtSec: number): void {
    for (const s of this.strings) {
      if (s.noteLabelTimer > 0) {
        s.noteLabelTimer = Math.max(0, s.noteLabelTimer - dtSec);
      }
      if (s.vibrationAmplitude > 0) {
        s.vibrationPhase += dtSec * 48;
        s.vibrationAmplitude *= Math.exp(-3.5 * dtSec);
        if (s.vibrationAmplitude < 0.3) {
          s.vibrationAmplitude = 0;
        }
      }
    }
  }
}
