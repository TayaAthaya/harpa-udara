export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;

// Resolusi capture webcam (16:9 ringan agar MediaPipe & Canvas >= 30 FPS di iGPU)
export const CAMERA_IDEAL_WIDTH = 640;
export const CAMERA_IDEAL_HEIGHT = 360;

// Mode performa ringan: ubah ke `true` bila FPS < 24 pada perangkat lambat
// (mengurangi layer glow, jumlah partikel, dan segmen gelombang getaran)
export const LOW_POWER_MODE = false;

// MediaPipe Tasks Vision (versi harus sama persis dengan package.json)
export const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
export const HAND_LANDMARKER_MODEL_PATH = `${import.meta.env.BASE_URL}models/hand_landmarker.task`;

export const MAX_HANDS = 2;
export const HAND_MIN_DETECTION_CONFIDENCE = 0.5;
export const HAND_MIN_PRESENCE_CONFIDENCE = 0.5;
export const HAND_MIN_TRACKING_CONFIDENCE = 0.5;

// Smoothing & stabilitas slot tangan
export const LANDMARK_SMOOTHING_ALPHA = 0.6;
export const HAND_MATCH_MAX_DIST_PX = 240;

// Cubitan (F2)
export const PINCH_START_GAP = 0.25;
export const PINCH_END_GAP = 0.35;

// Buat & geser senar (F3, F5)
export const PINCH_MAX_START_DIST_PX = 150;
export const MIN_STRING_LENGTH_PX = 80;
export const MAX_STRINGS = 8;
export const GRAB_ENDPOINT_RADIUS_PX = 30;

// Petik senar (F4)
export const PLUCK_MIN_SPEED_PX_S = 300;
export const PLUCK_COOLDOWN_MS = 120;
export const PLUCK_SPEED_RANGE_PX_S = 2500;
export const PLUCK_MIN_INTENSITY = 0.15;

// Kepalan hapus (F6)
export const FIST_HOLD_DURATION_S = 1.0;
export const FIST_DELETE_RADIUS_PX = 80;
export const FIST_CURL_TOLERANCE_RATIO = 1.0;
export const FIST_STILL_MAX_SPEED_PX_S = 180;
export const FIST_POST_DELETE_COOLDOWN_MS = 700;

// Tangga nada & pemetaan (F7, F8)
export const MIN_MIDI_NOTE = 48; // C3
export const MAX_MIDI_NOTE = 91; // G6
export const MAX_MAPPED_LENGTH_RATIO = 0.8;

// Audio Karplus-Strong (F9)
export const AUDIO_DURATION_S = 2.2;
export const AUDIO_TARGET_DECAY_S = 2.0;

// Visual tangan & senar
export const VIDEO_BRIGHTEN_OVERLAY = 'rgba(255, 255, 255, 0.06)';
export const HAND_SKELETON_COLOR = '#ef4444';
export const HAND_SKELETON_LINE_WIDTH = 2;
export const HAND_LANDMARK_COLOR = '#d9f99d';
export const HAND_LANDMARK_RADIUS = 3.5;

export const STRING_COLORS = [
  '#e9d5ff', // putih ungu
  '#fde047', // kuning
  '#f472b6', // merah muda
  '#60a5fa', // biru muda
] as const;

export const STRING_VIBRATION_DECAY_RATE = 3.5;
export const STRING_VIBRATION_FREQ = 48;
export const STRING_VIBRATION_SEGMENTS = LOW_POWER_MODE ? 16 : 28;
export const ENABLE_OUTER_GLOW_PASS = !LOW_POWER_MODE;
export const STRING_LABEL_DURATION_CREATE_S = 1.5;
export const STRING_LABEL_DURATION_PLUCK_S = 1.2;
export const STRING_LABEL_DURATION_DRAG_S = 0.6;

// Partikel
export const MAX_PARTICLES = LOW_POWER_MODE ? 200 : 500;
export const PARTICLES_PER_PLUCK_MIN = LOW_POWER_MODE ? 10 : 20;
export const PARTICLES_PER_PLUCK_MAX = LOW_POWER_MODE ? 20 : 40;
export const PARTICLE_LIFE_S = 1.0;
export const PARTICLE_GRAVITY_PX_S2 = 180;

// Panel log HUD
export const HUD_MAX_LOG_ENTRIES = 10;
export const HUD_TIP_THROTTLE_MS = 260;
