import { HarpAudioEngine } from './audio';
import { GestureController } from './gestures';
import { renderFrame } from './render';
import { buildScaleNotes, SCALES, type ScaleId } from './scales';
import { StringManager } from './strings';
import { HandTracker } from './tracker';

const videoEl = document.getElementById('webcam-video') as HTMLVideoElement | null;
const canvasEl = document.getElementById('harp-canvas') as HTMLCanvasElement | null;
const overlayEl = document.getElementById('start-overlay') as HTMLElement | null;
const startBtn = document.getElementById('start-btn') as HTMLButtonElement | null;
const statusText = document.getElementById('status-text') as HTMLElement | null;
const errorBox = document.getElementById('error-box') as HTMLElement | null;

if (!videoEl || !canvasEl || !overlayEl || !startBtn || !statusText || !errorBox) {
  throw new Error('Elemen antarmuka utama Harpa Udara tidak ditemukan di DOM.');
}

const ctx = canvasEl.getContext('2d');
if (!ctx) {
  throw new Error('Browser tidak mendukung konteks HTML5 Canvas 2D.');
}

const tracker = new HandTracker();
const audio = new HarpAudioEngine();
const stringManager = new StringManager();
const gestureController = new GestureController();

let currentScaleId: ScaleId = 1;
let scaleNotes = buildScaleNotes(currentScaleId);

let rafId: number | null = null;
let lastFrameMs = 0;
let fpsEma = 30;
let activeDelegate: 'GPU' | 'CPU' = 'GPU';
let isStarted = false;

function setStatus(message: string): void {
  if (statusText) {
    statusText.textContent = message;
  }
}

function showError(message: string): void {
  if (errorBox) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }
}

function clearError(): void {
  if (errorBox) {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }
}

function switchScale(nextId: ScaleId): void {
  if (nextId === currentScaleId) return;
  currentScaleId = nextId;
  scaleNotes = buildScaleNotes(currentScaleId);
  audio.prebakeScale(scaleNotes);
  stringManager.remapScale(scaleNotes);
}

window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (!isStarted || e.ctrlKey || e.metaKey || e.altKey) return;

  const key = e.key.toLowerCase();
  if (key === '1' || key === '2' || key === '3' || key === '4') {
    e.preventDefault();
    switchScale(Number(key) as ScaleId);
  } else if (key === 'z') {
    e.preventDefault();
    stringManager.removeLast();
  } else if (key === 'c') {
    e.preventDefault();
    stringManager.clearAll();
  }
});

function loop(nowMs: number): void {
  const dtMs = lastFrameMs > 0 ? Math.min(Math.max(nowMs - lastFrameMs, 1), 100) : 16.67;
  const dtSec = dtMs / 1000;
  lastFrameMs = nowMs;

  const instantFps = 1000 / dtMs;
  fpsEma = fpsEma * 0.9 + instantFps * 0.1;

  const frame = tracker.detect(nowMs);
  activeDelegate = frame.delegate;

  if (frame.isNewVideoFrame) {
    const pluckEvents = gestureController.update(
      frame.hands,
      nowMs,
      stringManager,
      scaleNotes
    );
    for (const pluck of pluckEvents) {
      audio.playNote(pluck.midi, pluck.gain);
    }
  }

  stringManager.update(dtSec);

  if (ctx && videoEl) {
    renderFrame(
      ctx,
      videoEl,
      frame.hands,
      gestureController.getHandStates(),
      stringManager.getStrings(),
      stringManager.getDraft(),
      {
        fps: fpsEma,
        detectionMs: frame.detectionMs,
        handsCount: frame.hands.length,
        stringsCount: stringManager.getStrings().length,
        delegate: activeDelegate,
        scaleId: currentScaleId,
        scaleName: SCALES[currentScaleId].name,
      }
    );
  }

  rafId = requestAnimationFrame(loop);
}

startBtn.addEventListener('click', async () => {
  if (rafId !== null) return;

  clearError();
  startBtn.disabled = true;

  try {
    setStatus('Menyiapkan suara...');
    await audio.init();
    audio.prebakeScale(scaleNotes);

    activeDelegate = await tracker.init(videoEl, setStatus);
    isStarted = true;
    setStatus('');
    overlayEl.classList.add('hidden');
    lastFrameMs = performance.now();
    rafId = requestAnimationFrame(loop);
  } catch (err) {
    tracker.dispose();
    audio.dispose();
    isStarted = false;
    setStatus('');
    startBtn.disabled = false;
    const message =
      err instanceof Error ? err.message : 'Terjadi kesalahan saat memulai Harpa Udara.';
    showError(message);
  }
});
