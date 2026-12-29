import {
  MAX_MAPPED_LENGTH_RATIO,
  MAX_MIDI_NOTE,
  MIN_MIDI_NOTE,
  MIN_STRING_LENGTH_PX,
  WORLD_WIDTH,
} from './config';

export type ScaleId = 1 | 2 | 3 | 4;

export interface ScaleDefinition {
  id: ScaleId;
  name: string;
  intervals: readonly number[];
}

export interface ScaleNote {
  midi: number;
  name: string;
}

export const SCALES: Record<ScaleId, ScaleDefinition> = {
  1: { id: 1, name: 'Jepang (Hirajoshi)', intervals: [0, 2, 3, 7, 8] },
  2: { id: 2, name: 'Pentatonik Mayor', intervals: [0, 2, 4, 7, 9] },
  3: { id: 3, name: 'Mayor', intervals: [0, 2, 4, 5, 7, 9, 11] },
  4: { id: 4, name: 'Minor Natural', intervals: [0, 2, 3, 5, 7, 8, 10] },
};

const NOTE_NAMES_FLAT = [
  'C',
  'D♭',
  'D',
  'E♭',
  'E',
  'F',
  'G♭',
  'G',
  'A♭',
  'A',
  'B♭',
  'B',
] as const;

export function midiToNoteName(midi: number): string {
  const pitchClass = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES_FLAT[pitchClass]}${octave}`;
}

export function buildScaleNotes(scaleId: ScaleId): ScaleNote[] {
  const def = SCALES[scaleId];
  const intervalSet = new Set(def.intervals);
  const notes: ScaleNote[] = [];

  for (let midi = MIN_MIDI_NOTE; midi <= MAX_MIDI_NOTE; midi++) {
    const pitchClass = ((midi % 12) + 12) % 12;
    if (intervalSet.has(pitchClass)) {
      notes.push({
        midi,
        name: midiToNoteName(midi),
      });
    }
  }

  return notes;
}

export function mapLengthToNote(lengthPx: number, scaleNotes: readonly ScaleNote[]): ScaleNote {
  if (scaleNotes.length === 0) {
    return { midi: 60, name: 'C4' };
  }

  const minLen = MIN_STRING_LENGTH_PX;
  const maxLen = WORLD_WIDTH * MAX_MAPPED_LENGTH_RATIO;
  const span = Math.max(maxLen - minLen, 1);

  const t = Math.min(1, Math.max(0, (lengthPx - minLen) / span));
  const index = Math.round((1 - t) * (scaleNotes.length - 1));
  return scaleNotes[index] ?? scaleNotes[0]!;
}
