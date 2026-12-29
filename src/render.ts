import { HandLandmarker } from '@mediapipe/tasks-vision';
import {
  HAND_LANDMARK_COLOR,
  HAND_LANDMARK_RADIUS,
  HAND_SKELETON_COLOR,
  HAND_SKELETON_LINE_WIDTH,
  MAX_STRINGS,
  VIDEO_BRIGHTEN_OVERLAY,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './config';
import type { HandGestureState } from './gestures';
import type { DraftString, HarpString } from './strings';
import type { Point, TrackedHand } from './tracker';

export interface RenderTelemetry {
  fps: number;
  detectionMs: number;
  handsCount: number;
  stringsCount: number;
  delegate: 'GPU' | 'CPU';
  scaleId: number;
  scaleName: string;
}

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  hands: readonly TrackedHand[],
  handStates: readonly HandGestureState[],
  strings: readonly HarpString[],
  draft: DraftString | null,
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

  // 2. Gambar senar menetap
  for (const s of strings) {
    drawSettledString(ctx, s);
  }

  // 3. Gambar pratinjau senar saat ditarik
  if (draft) {
    drawDraftString(ctx, draft);
  }

  // 4. Gambar tulang tangan (merah), titik (hijau kekuningan), dan indikator cubit
  for (const hand of hands) {
    drawHandSkeleton(ctx, hand);
  }
  for (const state of handStates) {
    if (state.isPinching && state.pinchPoint) {
      drawPinchMarker(ctx, state.pinchPoint);
    }
    if (state.mode === 'fist_holding' && state.fistCenter && state.fistProgress > 0) {
      drawFistProgress(ctx, state.fistCenter, state.fistProgress);
    }
  }

  // 5. Indikator tangga nada & petunjuk tombol singkat di kiri atas, telemetri di kanan bawah
  drawScaleAndControlsHint(ctx, telemetry.scaleId, telemetry.scaleName);
  drawSimpleTelemetry(ctx, telemetry);
}

function drawSettledString(ctx: CanvasRenderingContext2D, s: HarpString): void {
  ctx.save();

  if (s.vibrationAmplitude >= 0.3) {
    drawVibratingLine(ctx, s.a, s.b, s.vibrationAmplitude, s.vibrationPhase, s.color, 3);
    drawVibratingLine(ctx, s.a, s.b, s.vibrationAmplitude, s.vibrationPhase, '#ffffff', 1.25);
  } else {
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(s.a.x, s.a.y);
    ctx.lineTo(s.b.x, s.b.y);
    ctx.stroke();

    // Inti putih tipis
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(s.a.x, s.a.y);
    ctx.lineTo(s.b.x, s.b.y);
    ctx.stroke();
  }

  // Penanda kecil di kedua ujung
  drawEndpoint(ctx, s.a, s.color);
  drawEndpoint(ctx, s.b, s.color);

  if (s.noteLabelTimer > 0) {
    const midX = (s.a.x + s.b.x) * 0.5;
    const midY = (s.a.y + s.b.y) * 0.5;
    drawNoteLabel(ctx, s.noteName, midX, midY);
  }
  ctx.restore();
}

function drawVibratingLine(
  ctx: CanvasRenderingContext2D,
  a: Point,
  b: Point,
  amp: number,
  phase: number,
  color: string,
  lineWidth: number
): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.max(Math.hypot(dx, dy), 1e-4);
  const nx = -dy / len;
  const ny = dx / len;
  const segments = 28;

  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.beginPath();

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const offset = amp * Math.sin(u * Math.PI) * Math.sin(phase);
    const x = a.x + dx * u + nx * offset;
    const y = a.y + dy * u + ny * offset;
    if (i === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
  }
  ctx.stroke();
}

function drawDraftString(ctx: CanvasRenderingContext2D, draft: DraftString): void {
  ctx.save();
  ctx.strokeStyle = draft.isValidLength ? draft.color : 'rgba(244, 244, 245, 0.45)';
  ctx.lineWidth = draft.isValidLength ? 2.5 : 1.5;
  if (!draft.isValidLength) {
    ctx.setLineDash([6, 6]);
  }
  ctx.beginPath();
  ctx.moveTo(draft.a.x, draft.a.y);
  ctx.lineTo(draft.b.x, draft.b.y);
  ctx.stroke();
  ctx.setLineDash([]);

  drawEndpoint(ctx, draft.a, draft.color);
  drawEndpoint(ctx, draft.b, draft.color);

  const midX = (draft.a.x + draft.b.x) * 0.5;
  const midY = (draft.a.y + draft.b.y) * 0.5;
  const label = draft.isValidLength
    ? draft.noteName
    : `${Math.round(draft.lengthPx)} px`;
  drawNoteLabel(ctx, label, midX, midY);
  ctx.restore();
}

function drawEndpoint(ctx: CanvasRenderingContext2D, p: Point, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
  ctx.fill();
}

function drawNoteLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number
): void {
  ctx.font = 'bold 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.fillText(text, x + 1, y - 13);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, x, y - 14);
}

function drawPinchMarker(ctx: CanvasRenderingContext2D, p: Point): void {
  ctx.save();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawFistProgress(
  ctx: CanvasRenderingContext2D,
  center: Point,
  progress: number
): void {
  const radius = 28;
  const startAngle = -Math.PI / 2;
  const endAngle = startAngle + progress * Math.PI * 2;

  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius, startAngle, endAngle);
  ctx.stroke();
  ctx.restore();
}

function drawScaleAndControlsHint(
  ctx: CanvasRenderingContext2D,
  scaleId: number,
  scaleName: string
): void {
  const pad = 16;
  const x = pad;
  const y = pad;
  const boxW = 468;
  const boxH = 52;

  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, 6);
  ctx.fill();

  ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.fillStyle = '#f4f4f5';
  ctx.fillText(`Tangga nada [${scaleId}]: ${scaleName}`, x + 12, y + 20);

  ctx.fillStyle = '#a1a1aa';
  ctx.fillText('1-4: Nada  |  Z: Hapus terakhir  |  C: Hapus semua  |  Kepal 1d: Hapus', x + 12, y + 39);
  ctx.restore();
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
  const boxW = 268;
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
    `hands ${telemetry.handsCount}  strings ${telemetry.stringsCount}/${MAX_STRINGS}  ${telemetry.delegate}`,
    x + 12,
    y + 48
  );
  ctx.restore();
}
