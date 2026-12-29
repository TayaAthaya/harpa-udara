# Harpa Udara

A real-time virtual air harp in the browser. Harpa Udara turns your webcam into an interactive musical instrument using hand tracking, gesture geometry, HTML5 Canvas visual effects, and pure JavaScript Karplus-Strong audio synthesis.

**Live Demo:** [https://harpa-udara.vercel.app](https://harpa-udara.vercel.app)

---

## Features

- **2-Hand Landmark Tracking:** Tracks up to 2 hands (21 landmarks per hand) using MediaPipe `HandLandmarker` (`@mediapipe/tasks-vision`) with automatic GPU-to-CPU fallback, mirrored coordinates, and exponential smoothing.
- **Pinch & Pull String Creation:** Pinch with both hands close together (`< 150 px`), pull apart (`>= 80 px`), and release to anchor up to 8 glowing virtual strings with live note previews.
- **Velocity-Sensitive Plucking:** Flick your index finger across any string to pluck it. Uses line-segment intersection and velocity thresholding (`> 300 px/s`) so slow movements near strings stay silent.
- **Karplus-Strong Audio Synthesis:** Pure Web Audio API plucked-string synthesis with fractional delay interpolation, frequency-compensated decay (`C3`–`G6`), and a `DynamicsCompressorNode` output chain—no external audio sample files required.
- **Live String Editing & Deletion:** Grab any string endpoint with a single-hand pinch to reposition it and update its pitch in real time, or delete strings via keyboard shortcuts or a fist-hold gesture.
- **4 Musical Scales:** Switch scales on the fly (`1` Hirajoshi, `2` Major Pentatonic, `3` Major, `4` Natural Minor) with all existing strings immediately remapped.
- **Canvas VFX & Collapsible HUD:** Multi-pass additive glow, damped sine-wave string vibration, pluck particles, and a collapsible bottom-right live tracking telemetry panel.
- **100% Client-Side Privacy:** All webcam frames are processed locally in your browser. No video is ever recorded, stored, or sent to a server.

---

## How to Use

1. Open [https://harpa-udara.vercel.app](https://harpa-udara.vercel.app) in a recent desktop **Chrome** or **Edge** browser.
2. Click **Mulai** and grant webcam permission.
3. **Create a string:** Bring both hands close together, pinch thumb and index finger on both hands, pull apart to set the string length (shorter = higher pitch, longer = lower pitch), then release one hand.
4. **Pluck a string:** Flick your index finger swiftly across a string.
5. **Move an endpoint:** Pinch with one hand near either endpoint of an existing string and drag it to a new position.
6. **Delete a string:**
   - Hold a closed fist near a string for **1 second** (a red progress ring will fill up), **or**
   - Press `Z` to remove the last string, or `C` to clear all strings.
7. **Switch scales:** Press keys `1`–`4` at any time:
   - `1` — Japanese (Hirajoshi) *(default)*: `C, D, E♭, G, A♭`
   - `2` — Major Pentatonic: `C, D, E, G, A`
   - `3` — Major: `C, D, E, F, G, A, B`
   - `4` — Natural Minor: `C, D, E♭, F, G, A♭, B♭`
8. **Toggle log panel:** Click the chevron button in the top-right corner of the bottom-right HUD panel to expand or collapse the live event log.

---

## Tech Stack

- **Build & Language:** Vite + TypeScript (`strict: true`)
- **Hand Tracking:** `@mediapipe/tasks-vision` (`HandLandmarker` in `VIDEO` mode)
- **Graphics:** HTML5 Canvas 2D (`1280×720` internal coordinate space)
- **Audio:** Web Audio API (Karplus-Strong synthesis)
- **Hosting:** Vercel (static deployment)

---

## Project Structure

```text
harpa-udara/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── public/
│   └── models/
│       └── hand_landmarker.task
└── src/
    ├── main.ts        # Main loop (rAF), start flow, keyboard & pointer events
    ├── config.ts      # Centralized thresholds, colors, and performance flags
    ├── tracker.ts     # Webcam capture, MediaPipe HandLandmarker, smoothing
    ├── gestures.ts    # Pinch, string creation, endpoint grab, pluck, fist delete
    ├── strings.ts     # String state, vibration decay, particle system
    ├── scales.ts      # Musical scales and length-to-pitch mapping (C3–G6)
    ├── audio.ts       # Karplus-Strong synthesis and Web Audio graph
    ├── render.ts      # Mirrored video, hand skeleton, additive glow VFX
    └── hud.ts         # Collapsible bottom-right live tracking log panel
```

---

## Local Development

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Type-check and build for production
npm run build
```

> **Note:** Tuning thresholds and the optional `LOW_POWER_MODE` flag are centralized in `src/config.ts`.
