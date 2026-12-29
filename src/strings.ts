import {
  MAX_PARTICLES,
  MAX_STRINGS,
  MIN_STRING_LENGTH_PX,
  PARTICLES_PER_PLUCK_MAX,
  PARTICLES_PER_PLUCK_MIN,
  PARTICLE_GRAVITY_PX_S2,
  PARTICLE_LIFE_S,
  STRING_COLORS,
  STRING_LABEL_DURATION_CREATE_S,
  STRING_LABEL_DURATION_DRAG_S,
  STRING_VIBRATION_DECAY_RATE,
  STRING_VIBRATION_FREQ,
} from './config';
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

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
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
  private particles: Particle[] = [];
  private nextId = 1;
  private nextColorIndex = 0;

  getStrings(): readonly HarpString[] {
    return this.strings;
  }

  getDraft(): DraftString | null {
    return this.draft;
  }

  getParticles(): readonly Particle[] {
    return this.particles;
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
      noteLabelTimer: STRING_LABEL_DURATION_CREATE_S,
    };

    this.nextColorIndex++;
    this.strings.push(created);
    return created;
  }

  spawnParticles(origin: Point, color: string, intensity: number): void {
    const count = Math.round(
      PARTICLES_PER_PLUCK_MIN +
        intensity * (PARTICLES_PER_PLUCK_MAX - PARTICLES_PER_PLUCK_MIN)
    );

    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) {
        // Swap-remove partikel tertua/awal agar tidak pernah melebihi batas 500
        this.particles[0] = this.particles[this.particles.length - 1]!;
        this.particles.pop();
      }

      const angle = Math.random() * Math.PI * 2;
      const speed = (40 + Math.random() * 140) * (0.6 + intensity * 0.7);
      const maxLife = PARTICLE_LIFE_S * (0.7 + Math.random() * 0.3);

      this.particles.push({
        x: origin.x,
        y: origin.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 30,
        life: maxLife,
        maxLife,
        color,
        size: 1.8 + Math.random() * 2.2,
      });
    }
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
    target.noteLabelTimer = STRING_LABEL_DURATION_DRAG_S;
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
        s.vibrationPhase += dtSec * STRING_VIBRATION_FREQ;
        s.vibrationAmplitude *= Math.exp(-STRING_VIBRATION_DECAY_RATE * dtSec);
        if (s.vibrationAmplitude < 0.3) {
          s.vibrationAmplitude = 0;
        }
      }
    }

    // Update partikel in-place dengan swap-remove (zero GC pressure)
    let i = this.particles.length;
    while (i--) {
      const p = this.particles[i]!;
      p.life -= dtSec;
      if (p.life <= 0) {
        this.particles[i] = this.particles[this.particles.length - 1]!;
        this.particles.pop();
        continue;
      }
      p.vy += PARTICLE_GRAVITY_PX_S2 * dtSec;
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
    }
  }
}
