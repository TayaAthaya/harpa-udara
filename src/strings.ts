import type { Point } from './tracker';

// Stub M1: akan diimplementasikan penuh di M2–M5 (state senar, getaran, partikel)
export interface HarpString {
  id: number;
  a: Point;
  b: Point;
  noteName: string;
  color: string;
  vibrationAmplitude: number;
  lastPluckedAtByHand: Record<number, number>;
}
