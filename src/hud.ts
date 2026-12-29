import { WORLD_HEIGHT, WORLD_WIDTH } from './config';

export interface HudLogEntry {
  left: string;
  right: string;
  timestampMs: number;
}

export interface HudTelemetry {
  fps: number;
  detectionMs: number;
  handsCount: number;
  stringsCount: number;
}

const MAX_LOG_ENTRIES = 10;

export class HudPanel {
  private entries: HudLogEntry[] = [];
  private lastThrottleByKey = new Map<string, number>();

  log(left: string, right: string, nowMs: number, throttleKey?: string, throttleMs = 220): void {
    if (throttleKey) {
      const last = this.lastThrottleByKey.get(throttleKey) ?? -Infinity;
      if (nowMs - last < throttleMs) return;
      this.lastThrottleByKey.set(throttleKey, nowMs);
    }

    this.entries.push({ left, right, timestampMs: nowMs });
    if (this.entries.length > MAX_LOG_ENTRIES) {
      this.entries.shift();
    }
  }

  draw(ctx: CanvasRenderingContext2D, telemetry: HudTelemetry): void {
    const pad = 16;
    const boxW = 392;
    const headerH = 54;
    const lineH = 18;
    const visibleCount = this.entries.length;
    const boxH = headerH + (visibleCount > 0 ? visibleCount * lineH + 10 : 8);

    const x = WORLD_WIDTH - boxW - pad;
    const y = WORLD_HEIGHT - boxH - pad;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.68)';
    ctx.beginPath();
    ctx.roundRect(x, y, boxW, boxH, 6);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Judul: live tracking, FPS, waktu deteksi ms
    ctx.fillStyle = '#f4f4f5';
    ctx.fillText(
      `live tracking   ${Math.round(telemetry.fps)} FPS   ${telemetry.detectionMs.toFixed(1)} ms`,
      x + 12,
      y + 21
    );

    // Baris status: hands, points, face -, strings
    ctx.fillStyle = '#a1a1aa';
    ctx.fillText(
      `hands ${telemetry.handsCount}   points ${telemetry.handsCount * 21}   face −   strings ${telemetry.stringsCount}`,
      x + 12,
      y + 41
    );

    if (visibleCount > 0) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.beginPath();
      ctx.moveTo(x + 12, y + 50);
      ctx.lineTo(x + boxW - 12, y + 50);
      ctx.stroke();
    }

    // 10 baris kejadian terbaru, yang lama makin redup
    const startY = y + headerH + 12;
    for (let i = 0; i < visibleCount; i++) {
      const entry = this.entries[i]!;
      const recency = visibleCount === 1 ? 1 : i / (visibleCount - 1);
      const alpha = 0.28 + recency * 0.67;

      const leftText = `> ${entry.left.padEnd(23, ' ')}`;
      const lineText = `${leftText} → ${entry.right}`;

      ctx.fillStyle = `rgba(228, 228, 231, ${alpha.toFixed(2)})`;
      ctx.fillText(lineText, x + 12, startY + i * lineH, boxW - 24);
    }

    ctx.restore();
  }
}
