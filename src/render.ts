import { HandLandmarker } from '@mediapipe/tasks-vision';
import {
  HAND_LANDMARK_COLOR,
  HAND_LANDMARK_RADIUS,
  HAND_SKELETON_COLOR,
  HAND_SKELETON_LINE_WIDTH,
  VIDEO_BRIGHTEN_OVERLAY,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './config';
import type { TrackedHand } from './tracker';

export interface RenderTelemetry {
  fps: number;
  detectionMs: number;
  handsCount: number;
  delegate: 'GPU' | 'CPU';
}

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  hands: TrackedHand[],
  telemetry: RenderTelemetry
): void {
  // 1. Gambar feed video cermin + overlay pencerah ringan
  ctx.save();
  ctx.translate(WORLD_WIDTH, 0);
  ctx.scale(-1, 1);
  if (video.readyState >= 2) {
    ctx.drawImage(video, 0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  } else {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  }
  ctx.restore();

  ctx.fillStyle = VIDEO_BRIGHTEN_OVERLAY;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // 2. Gambar tulang tangan (merah) & titik landmark (hijau kekuningan)
  for (const hand of hands) {
    drawHandSkeleton(ctx, hand);
  }

  // 3. Telemetry sederhana M1 di kanan bawah
  drawSimpleTelemetry(ctx, telemetry);
}

function drawHandSkeleton(ctx: CanvasRenderingContext2D, hand: TrackedHand): void {
  const pts = hand.landmarks;
  if (pts.length === 0) return;

  ctx.save();
  ctx.strokeStyle = HAND_SKELETON_COLOR;
  ctx.lineWidth = HAND_SKELETON_LINE_WIDTH;
  ctx.lineCap = 'round';
  ctx.beginPath();

  for (const conn of HandLandmarker.HAND_CONNECTIONS) {
    const start = pts[conn.start];
    const end = pts[conn.end];
    if (!start || !end) continue;
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
  }
  ctx.stroke();

  ctx.fillStyle = HAND_LANDMARK_COLOR;
  for (const pt of pts) {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, HAND_LANDMARK_RADIUS, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSimpleTelemetry(
  ctx: CanvasRenderingContext2D,
  telemetry: RenderTelemetry
): void {
  const boxW = 248;
  const boxH = 72;
  const pad = 16;
  const x = WORLD_WIDTH - boxW - pad;
  const y = WORLD_HEIGHT - boxH - pad;

  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, 6);
  ctx.fill();

  ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.fillStyle = '#f4f4f5';
  ctx.fillText(
    `live tracking  ${Math.round(telemetry.fps)} FPS  ${telemetry.detectionMs.toFixed(1)} ms`,
    x + 12,
    y + 24
  );

  ctx.fillStyle = '#a1a1aa';
  ctx.fillText(
    `hands ${telemetry.handsCount}  points ${telemetry.handsCount * 21}  ${telemetry.delegate}`,
    x + 12,
    y + 48
  );
  ctx.restore();
}
