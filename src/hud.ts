import { HUD_MAX_LOG_ENTRIES, WORLD_HEIGHT, WORLD_WIDTH } from './config';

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

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export class HudPanel {
  private entries: HudLogEntry[] = [];
  private lastThrottleByKey = new Map<string, number>();
  private expanded = true;
  private toggleRect: Rect = { x: 0, y: 0, w: 0, h: 0 };

  isExpanded(): boolean {
    return this.expanded;
  }

  toggle(): boolean {
    this.expanded = !this.expanded;
    return this.expanded;
  }

  isPointInToggle(worldX: number, worldY: number): boolean {
    const r = this.toggleRect;
    return (
      worldX >= r.x &&
      worldX <= r.x + r.w &&
      worldY >= r.y &&
      worldY <= r.y + r.h
    );
  }

  log(
    left: string,
    right: string,
    nowMs: number,
    throttleKey?: string,
    throttleMs = 220
  ): void {
    if (throttleKey) {
      const last = this.lastThrottleByKey.get(throttleKey) ?? -Infinity;
      if (nowMs - last < throttleMs) return;
      this.lastThrottleByKey.set(throttleKey, nowMs);
    }

    this.entries.push({ left, right, timestampMs: nowMs });
    if (this.entries.length > HUD_MAX_LOG_ENTRIES) {
      this.entries.shift();
    }
  }

  draw(ctx: CanvasRenderingContext2D, telemetry: HudTelemetry): void {
    const pad = 16;
    const boxW = 392;
    const headerH = 54;
    const lineH = 18;
    const visibleCount = this.expanded ? this.entries.length : 0;
    const boxH = this.expanded
      ? headerH + (visibleCount > 0 ? visibleCount * lineH + 10 : 8)
      : headerH;

    const x = WORLD_WIDTH - boxW - pad;
    const y = WORLD_HEIGHT - boxH - pad;

    // Area klik tombol panah di pojok kanan atas panel HUD
    const btnSize = 24;
    const btnX = x + boxW - btnSize - 8;
    const btnY = y + 6;
    this.toggleRect = { x: btnX - 4, y: btnY - 4, w: btnSize + 8, h: btnSize + 8 };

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

    // Ikon panah chevron di pojok kanan atas panel (panah bawah saat terbuka, panah atas saat tertutup)
    this.drawChevronButton(ctx, btnX, btnY, btnSize, this.expanded);

    if (!this.expanded) {
      ctx.restore();
      return;
    }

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

  private drawChevronButton(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    isExpanded: boolean
  ): void {
    const cx = x + size * 0.5;
    const cy = y + size * 0.5;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, 4);
    ctx.fill();

    ctx.strokeStyle = '#d4d4d8';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();

    if (isExpanded) {
      // Panah ke bawah (tutup log)
      ctx.moveTo(cx - 4.5, cy - 2);
      ctx.lineTo(cx, cy + 2.5);
      ctx.lineTo(cx + 4.5, cy - 2);
    } else {
      // Panah ke atas (buka log)
      ctx.moveTo(cx - 4.5, cy + 2);
      ctx.lineTo(cx, cy - 2.5);
      ctx.lineTo(cx + 4.5, cy + 2);
    }
    ctx.stroke();
  }
}
