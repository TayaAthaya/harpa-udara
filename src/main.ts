import { HarpAudioEngine } from './audio';
import { WORLD_HEIGHT, WORLD_WIDTH } from './config';
import { GestureController } from './gestures';
import { HudPanel } from './hud';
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
const hud = new HudPanel();

let currentScaleId: ScaleId = 1;
let scaleNotes = buildScaleNotes(currentScaleId);

let rafId: number | null = null;
let lastFrameMs = 0;
let fpsEma = 30;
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
  hud.log(`scale key ${nextId}`, SCALES[nextId].name, performance.now());
}

window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (!isStarted || e.ctrlKey || e.metaKey || e.altKey) return;

  const key = e.key.toLowerCase();
  if (key === '1' || key === '2' || key === '3' || key === '4') {
    e.preventDefault();
    switchScale(Number(key) as ScaleId);
  } else if (key === 'z') {
    e.preventDefault();
    const removed = stringManager.removeLast();
    if (removed) {
      hud.log('key Z', `remove string ${removed.id}`, performance.now());
    }
  } else if (key === 'c') {
    e.preventDefault();
    const count = stringManager.clearAll();
    if (count > 0) {
      hud.log('key C', `clear ${count} strings`, performance.now());
    }
  }
});

function toCanvasWorldCoords(e: MouseEvent): { x: number; y: number } {
  const rect = canvasEl!.getBoundingClientRect();
  const scale = Math.min(rect.width / WORLD_WIDTH, rect.height / WORLD_HEIGHT);
  const drawnW = WORLD_WIDTH * scale;
  const drawnH = WORLD_HEIGHT * scale;
  const offsetX = (rect.width - drawnW) * 0.5;
  const offsetY = (rect.height - drawnH) * 0.5;

  return {
    x: ((e.clientX - rect.left - offsetX) / Math.max(drawnW, 1)) * WORLD_WIDTH,
    y: ((e.clientY - rect.top - offsetY) / Math.max(drawnH, 1)) * WORLD_HEIGHT,
  };
}

canvasEl.addEventListener('pointerdown', (e: PointerEvent) => {
  if (!isStarted) return;
  const pos = toCanvasWorldCoords(e);
  if (hud.isPointInToggle(pos.x, pos.y)) {
    hud.toggle();
  }
});

canvasEl.addEventListener('mousemove', (e: MouseEvent) => {
  if (!isStarted) {
    canvasEl.style.cursor = 'default';
    return;
  }
  const pos = toCanvasWorldCoords(e);
  canvasEl.style.cursor = hud.isPointInToggle(pos.x, pos.y) ? 'pointer' : 'default';
});

function loop(nowMs: number): void {
  const dtMs = lastFrameMs > 0 ? Math.min(Math.max(nowMs - lastFrameMs, 1), 100) : 16.67;
  const dtSec = dtMs / 1000;
  lastFrameMs = nowMs;

  const instantFps = 1000 / dtMs;
  fpsEma = fpsEma * 0.9 + instantFps * 0.1;

  const frame = tracker.detect(nowMs);

  if (frame.isNewVideoFrame) {
    const pluckEvents = gestureController.update(
      frame.hands,
      nowMs,
      stringManager,
      scaleNotes,
      hud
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
      stringManager.getParticles(),
      hud,
      {
        fps: fpsEma,
        detectionMs: frame.detectionMs,
        handsCount: frame.hands.length,
        stringsCount: stringManager.getStrings().length,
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

    const delegate = await tracker.init(videoEl, setStatus);
    hud.log('system ready', `delegate ${delegate}`, performance.now());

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
