import {
  FilesetResolver,
  HandLandmarker,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';
import {
  CAMERA_IDEAL_HEIGHT,
  CAMERA_IDEAL_WIDTH,
  HAND_LANDMARKER_MODEL_PATH,
  HAND_MATCH_MAX_DIST_PX,
  HAND_MIN_DETECTION_CONFIDENCE,
  HAND_MIN_PRESENCE_CONFIDENCE,
  HAND_MIN_TRACKING_CONFIDENCE,
  LANDMARK_SMOOTHING_ALPHA,
  MAX_HANDS,
  MEDIAPIPE_WASM_URL,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './config';

export interface Point {
  x: number;
  y: number;
}

export type HandSlotId = 0 | 1;

export interface TrackedHand {
  id: HandSlotId;
  landmarks: Point[];
  rawIndexTip: Point;
}

export interface TrackerFrameResult {
  hands: TrackedHand[];
  detectionMs: number;
  delegate: 'GPU' | 'CPU';
  isNewVideoFrame: boolean;
}

interface SlotState {
  landmarks: Point[] | null;
  wrist: Point | null;
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function mirrorToWorld(raw: NormalizedLandmark[]): Point[] {
  return raw.map((lm) => ({
    x: (1 - lm.x) * WORLD_WIDTH,
    y: lm.y * WORLD_HEIGHT,
  }));
}

function smoothLandmarks(raw: Point[], prev: Point[], alpha: number): Point[] {
  return raw.map((pt, i) => {
    const old = prev[i];
    if (!old) return pt;
    return {
      x: alpha * pt.x + (1 - alpha) * old.x,
      y: alpha * pt.y + (1 - alpha) * old.y,
    };
  });
}

function formatCameraError(err: unknown): string {
  if (err instanceof DOMException) {
    switch (err.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return 'Izin kamera ditolak. Klik ikon kamera/gembok di address bar browser, izinkan akses kamera, lalu muat ulang halaman.';
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return 'Kamera tidak ditemukan. Pastikan webcam terhubung dan tidak dinonaktifkan di pengaturan perangkat.';
      case 'NotReadableError':
      case 'TrackStartError':
        return 'Kamera sedang digunakan oleh aplikasi lain (misalnya Zoom, Meet, atau OBS). Tutup aplikasi tersebut lalu coba lagi.';
      case 'OverconstrainedError':
        return 'Webcam tidak mendukung resolusi yang diminta. Coba sambungkan ulang kamera Anda.';
      default:
        return `Gagal mengakses kamera (${err.name}): ${err.message}`;
    }
  }
  return 'Gagal mengakses kamera. Pastikan browser memiliki izin webcam.';
}

export class HandTracker {
  private video: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private landmarker: HandLandmarker | null = null;
  private delegate: 'GPU' | 'CPU' = 'GPU';

  private lastVideoTime = -1;
  private lastTimestampMs = 0;
  private lastDetectionMs = 0;

  private slots: [SlotState, SlotState] = [
    { landmarks: null, wrist: null },
    { landmarks: null, wrist: null },
  ];
  private cachedHands: TrackedHand[] = [];

  async init(
    videoEl: HTMLVideoElement,
    onStatus?: (message: string) => void
  ): Promise<'GPU' | 'CPU'> {
    this.video = videoEl;

    onStatus?.('Membuka kamera...');
    await this.startCamera(videoEl);

    onStatus?.('Memeriksa model pelacak tangan...');
    await this.verifyModelExists();

    onStatus?.('Memuat runtime MediaPipe...');
    const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

    onStatus?.('Menyiapkan detektor tangan...');
    try {
      this.landmarker = await this.createLandmarker(vision, 'GPU');
      this.delegate = 'GPU';
    } catch {
      onStatus?.('WebGL tidak tersedia, beralih ke mode CPU...');
      this.landmarker = await this.createLandmarker(vision, 'CPU');
      this.delegate = 'CPU';
    }

    return this.delegate;
  }

  private async startCamera(videoEl: HTMLVideoElement): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        'Browser ini tidak mendukung akses webcam (getUserMedia). Gunakan Chrome atau Edge terbaru melalui HTTPS.'
      );
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          width: { ideal: CAMERA_IDEAL_WIDTH },
          height: { ideal: CAMERA_IDEAL_HEIGHT },
          facingMode: 'user',
        },
      });
      this.stream = stream;
      videoEl.srcObject = stream;
      await videoEl.play();
    } catch (err) {
      throw new Error(formatCameraError(err));
    }
  }

  private async verifyModelExists(): Promise<void> {
    let response: Response;
    try {
      response = await fetch(HAND_LANDMARKER_MODEL_PATH, { method: 'HEAD' });
    } catch {
      throw new Error(
        `Gagal mengunduh model dari ${HAND_LANDMARKER_MODEL_PATH}. Periksa koneksi atau keberadaan file model.`
      );
    }

    if (!response.ok) {
      throw new Error(
        `File model tidak ditemukan (${response.status}) di ${HAND_LANDMARKER_MODEL_PATH}. Unduh hand_landmarker.task ke public/models/.`
      );
    }
  }

  private async createLandmarker(
    vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
    delegate: 'GPU' | 'CPU'
  ): Promise<HandLandmarker> {
    return HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: HAND_LANDMARKER_MODEL_PATH,
        delegate,
      },
      runningMode: 'VIDEO',
      numHands: MAX_HANDS,
      minHandDetectionConfidence: HAND_MIN_DETECTION_CONFIDENCE,
      minHandPresenceConfidence: HAND_MIN_PRESENCE_CONFIDENCE,
      minTrackingConfidence: HAND_MIN_TRACKING_CONFIDENCE,
    });
  }

  detect(nowMs: number): TrackerFrameResult {
    const video = this.video;
    const landmarker = this.landmarker;

    if (!video || !landmarker || video.readyState < 2) {
      return {
        hands: this.cachedHands,
        detectionMs: this.lastDetectionMs,
        delegate: this.delegate,
        isNewVideoFrame: false,
      };
    }

    if (video.currentTime === this.lastVideoTime) {
      return {
        hands: this.cachedHands,
        detectionMs: this.lastDetectionMs,
        delegate: this.delegate,
        isNewVideoFrame: false,
      };
    }

    this.lastVideoTime = video.currentTime;
    const monotonicMs = Math.max(nowMs, this.lastTimestampMs + 0.01);
    this.lastTimestampMs = monotonicMs;

    const t0 = performance.now();
    const result = landmarker.detectForVideo(video, monotonicMs);
    this.lastDetectionMs = performance.now() - t0;

    const rawHands = (result.landmarks ?? [])
      .slice(0, MAX_HANDS)
      .map(mirrorToWorld);

    this.cachedHands = this.assignStableSlots(rawHands);

    return {
      hands: this.cachedHands,
      detectionMs: this.lastDetectionMs,
      delegate: this.delegate,
      isNewVideoFrame: true,
    };
  }

  private assignStableSlots(rawHands: Point[][]): TrackedHand[] {
    const slotIds: readonly HandSlotId[] = [0, 1];
    const matchedSlotForRaw = new Array<HandSlotId | null>(rawHands.length).fill(null);
    const slotTaken: [boolean, boolean] = [false, false];

    // Greedy nearest-neighbor berdasarkan jarak pergelangan tangan (landmark 0)
    const pairs: Array<{ rawIdx: number; slotId: HandSlotId; d: number }> = [];
    for (let rawIdx = 0; rawIdx < rawHands.length; rawIdx++) {
      const wrist = rawHands[rawIdx]?.[0];
      if (!wrist) continue;

      for (const slotId of slotIds) {
        const prevWrist = this.slots[slotId].wrist;
        if (!prevWrist) continue;
        const d = dist(wrist, prevWrist);
        if (d <= HAND_MATCH_MAX_DIST_PX) {
          pairs.push({ rawIdx, slotId, d });
        }
      }
    }

    pairs.sort((a, b) => a.d - b.d);

    for (const pair of pairs) {
      if (matchedSlotForRaw[pair.rawIdx] !== null || slotTaken[pair.slotId]) {
        continue;
      }
      matchedSlotForRaw[pair.rawIdx] = pair.slotId;
      slotTaken[pair.slotId] = true;
    }

    // Tangan baru yang belum cocok masuk ke slot yang kosong
    for (let rawIdx = 0; rawIdx < rawHands.length; rawIdx++) {
      if (matchedSlotForRaw[rawIdx] !== null) continue;
      for (const slotId of slotIds) {
        if (!slotTaken[slotId]) {
          matchedSlotForRaw[rawIdx] = slotId;
          slotTaken[slotId] = true;
          break;
        }
      }
    }

    // Reset state slot yang hilang di frame ini agar smoothing tidak melompat saat muncul lagi
    for (const slotId of slotIds) {
      if (!slotTaken[slotId]) {
        this.slots[slotId] = { landmarks: null, wrist: null };
      }
    }

    const activeHands: TrackedHand[] = [];
    for (let rawIdx = 0; rawIdx < rawHands.length; rawIdx++) {
      const slotId = matchedSlotForRaw[rawIdx];
      const rawPoints = rawHands[rawIdx];
      if (slotId === null || slotId === undefined || !rawPoints) continue;

      const prevLandmarks = this.slots[slotId].landmarks;
      const smoothed = prevLandmarks
        ? smoothLandmarks(rawPoints, prevLandmarks, LANDMARK_SMOOTHING_ALPHA)
        : rawPoints;

      this.slots[slotId] = {
        landmarks: smoothed,
        wrist: smoothed[0] ?? null,
      };

      activeHands.push({
        id: slotId,
        landmarks: smoothed,
        rawIndexTip: rawPoints[8] ?? smoothed[8] ?? { x: 0, y: 0 },
      });
    }

    activeHands.sort((a, b) => a.id - b.id);
    return activeHands;
  }

  dispose(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
    this.slots = [
      { landmarks: null, wrist: null },
      { landmarks: null, wrist: null },
    ];
    this.cachedHands = [];
  }
}
