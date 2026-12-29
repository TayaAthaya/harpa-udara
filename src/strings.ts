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

export function pointToSegmentDistance(p: Point, a: Point, b: Point): number {
  const abX = b.x - a.x;
  const abY = b.y - a.y;
  const lenSq = abX * abX + abY * abY;
  if (lenSq === 0) return distanceBetween(p, a);

  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abX + (p.y - a.y) * abY) / lenSq));
  const projX = a.x + t * abX;
  const projY = a.y + t * abY;
  return Math.hypot(p.x - projX, p.y - projY);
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

  moveEndpoint(
    stringId: number,
    endpoint: 'a' | 'b',
    pos: Point,
    scaleNotes: readonly ScaleNote[]
  ): boolean {
    const target = this.strings.find((s) => s.id === stringId);
    if (!target) return false;

    if (endpoint === 'a') {
      target.a = { ...pos };
    } else {
      target.b = { ...pos };
    }

    const lengthPx = distanceBetween(target.a, target.b);
    const note = mapLengthToNote(lengthPx, scaleNotes);
    target.midi = note.midi;
    target.noteName = note.name;
    target.noteLabelTimer = 0.6;
    return true;
  }

  remapScale(scaleNotes: readonly ScaleNote[]): void {
    for (const s of this.strings) {
      const lengthPx = distanceBetween(s.a, s.b);
      const note = mapLengthToNote(lengthPx, scaleNotes);
      s.midi = note.midi;
      s.noteName = note.name;
      s.noteLabelTimer = 1.2;
    }
    if (this.draft) {
      const note = mapLengthToNote(this.draft.lengthPx, scaleNotes);
      this.draft.midi = note.midi;
      this.draft.noteName = note.name;
    }
  }

  removeLast(): HarpString | null {
    return this.strings.pop() ?? null;
  }

  clearAll(): number {
    const count = this.strings.length;
    this.strings = [];
    return count;
  }

  removeById(id: number): HarpString | null {
    const idx = this.strings.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    const [removed] = this.strings.splice(idx, 1);
    return removed ?? null;
  }

  findNearestString(p: Point, maxRadiusPx: number): HarpString | null {
    let best: HarpString | null = null;
    let bestDist = maxRadiusPx;

    for (const s of this.strings) {
      const d = pointToSegmentDistance(p, s.a, s.b);
      if (d <= bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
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
