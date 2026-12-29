import { AUDIO_DURATION_S, AUDIO_TARGET_DECAY_S } from './config';
import type { ScaleNote } from './scales';

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function createKarplusStrongBuffer(ctx: AudioContext, midi: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const freq = midiToFreq(midi);
  const totalSamples = Math.floor(sampleRate * AUDIO_DURATION_S);
  const buffer = ctx.createBuffer(1, totalSamples, sampleRate);
  const data = buffer.getChannelData(0);

  // Kompensasi fractional delay dengan interpolasi linear agar nada tinggi (hingga G6) tidak fals
  const exactPeriod = sampleRate / freq;
  const lowpassBlend = 0.22; // Low-pass hangat tanpa membunuh harmonik nada tinggi terlalu cepat
  const filterGroupDelay = lowpassBlend;
  const delaySamples = Math.max(2, exactPeriod - filterGroupDelay);

  const intDelay = Math.floor(delaySamples);
  const frac = delaySamples - intDelay;
  const ringSize = intDelay + 3;
  const ring = new Float32Array(ringSize);

  // Eksitasi noise awal yang dihaluskan (2-pass 3-point average) agar karakter bunyi hangat seperti harpa
  for (let i = 0; i < ringSize; i++) {
    ring[i] = Math.random() * 2 - 1;
  }
  for (let pass = 0; pass < 2; pass++) {
    const copy = new Float32Array(ring);
    for (let i = 0; i < ringSize; i++) {
      const prev = copy[(i - 1 + ringSize) % ringSize]!;
      const curr = copy[i]!;
      const next = copy[(i + 1) % ringSize]!;
      ring[i] = (prev + curr + next) / 3;
    }
  }

  // Kompensasi peluruhan per frekuensi agar C3–G6 meluruh merata ~2 detik
  const damping = Math.min(
    0.99985,
    Math.pow(0.001, 1 / (freq * AUDIO_TARGET_DECAY_S))
  );

  let writeIdx = 0;
  let prevFiltered = 0;
  let peak = 0;

  for (let i = 0; i < totalSamples; i++) {
    const readIdxA = (writeIdx - intDelay + ringSize) % ringSize;
    const readIdxB = (readIdxA - 1 + ringSize) % ringSize;
    const delayed = ring[readIdxA]! * (1 - frac) + ring[readIdxB]! * frac;

    const filtered = (1 - lowpassBlend) * delayed + lowpassBlend * prevFiltered;
    prevFiltered = filtered;

    const sample = filtered * damping;
    ring[writeIdx] = sample;
    data[i] = sample;

    const absVal = Math.abs(sample);
    if (absVal > peak) peak = absVal;

    writeIdx = (writeIdx + 1) % ringSize;
  }

  // Normalisasi puncak amplitudo ke 0.78 agar volume semua nada seimbang
  if (peak > 1e-6) {
    const norm = 0.78 / peak;
    for (let i = 0; i < totalSamples; i++) {
      data[i] = data[i]! * norm;
    }
  }

  // Micro fade-out 10 ms di akhir buffer agar bebas click
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.01), totalSamples);
  for (let i = 0; i < fadeSamples; i++) {
    const pos = totalSamples - fadeSamples + i;
    data[pos] = data[pos]! * (1 - i / fadeSamples);
  }

  return buffer;
}

export class HarpAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private buffers = new Map<number, AudioBuffer>();

  async init(): Promise<void> {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      compressor.release.setValueAtTime(0.2, this.ctx.currentTime);

      const masterGain = this.ctx.createGain();
      masterGain.gain.setValueAtTime(0.9, this.ctx.currentTime);

      compressor.connect(masterGain);
      masterGain.connect(this.ctx.destination);

      this.compressor = compressor;
      this.masterGain = masterGain;
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  prebakeScale(notes: readonly ScaleNote[]): void {
    if (!this.ctx) return;
    for (const note of notes) {
      if (!this.buffers.has(note.midi)) {
        this.buffers.set(note.midi, createKarplusStrongBuffer(this.ctx, note.midi));
      }
    }
  }

  playNote(midi: number, gain: number): void {
    if (!this.ctx || !this.compressor) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    let buffer = this.buffers.get(midi);
    if (!buffer) {
      buffer = createKarplusStrongBuffer(this.ctx, midi);
      this.buffers.set(midi, buffer);
    }

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;

    const noteGain = this.ctx.createGain();
    const clampedGain = Math.min(1, Math.max(0.15, gain));
    noteGain.gain.setValueAtTime(clampedGain, this.ctx.currentTime);

    source.connect(noteGain);
    noteGain.connect(this.compressor);
    source.start();
  }

  dispose(): void {
    if (this.masterGain) {
      this.masterGain.disconnect();
      this.masterGain = null;
    }
    if (this.compressor) {
      this.compressor.disconnect();
      this.compressor = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.buffers.clear();
  }
}
