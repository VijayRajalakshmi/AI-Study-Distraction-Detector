# FocusRoom (Classroom Monitor) — Complete Project Documentation

## 1. Project Overview

**FocusRoom** (Classroom Monitor) is a local, privacy-first, multi-student attention and engagement monitoring application. It combines a **React + Vite** web dashboard (`Frontend-1`) with a **Flask + OpenCV** computer-vision backend (`backend`) to detect faces and eye regions in real time, assign anonymous temporary tracking IDs, compute visual attention estimates, and provide live analytics and session exports.

### Core Capabilities
- **Anonymous Multi-Student Tracking:** Assigns temporary session-scoped IDs (`Student 01`, `Student 02`, ...) using centroid tracking without biometric identification or persistent storage.
- **Shared Camera Ownership:** A single background worker thread in Flask owns the `cv2.VideoCapture` device so multiple browser tabs or viewers can share one camera feed and one session state.
- **Session Lifecycle Controls:** Start, pause (releases the camera), and reset (clears metrics, history, and events) via UI buttons or keyboard shortcuts (`Space` to Start/Pause, `R` to Reset).
- **Live Video & Attention Telemetry:** Streams an annotated MJPEG feed (`/video_feed`) alongside per-student attention scores, eye state, head direction, and distraction event counters.
- **Multi-View Analytics Workspace:**
  - **Live Studio:** Cinema-mode expandable classroom feed, filterable/sortable Student Attention Roster, circular Engagement Ring gauge, Session Pulse metrics, and live Attention Event feed.
  - **Analytics:** Session KPI summary, Engagement Trend line chart (with configurable target threshold line), and Live Breakdown doughnut chart.
  - **Event Log:** Filterable (`All`, `Alerts`, `Recovered`) real-time transition log.
- **Runtime Configuration & Alerts:** Live modal to tune `attention_threshold` (`40%–95%`), `drowsiness_seconds` (`1.0s–5.0s`), `camera_index` (`0–10`), and optional Web Audio API alert chimes.
- **Data Export:** Downloadable CSV (`/export`) and structured JSON session reports (`/export/json`).
- **Resilient States:** Clear **Backend Offline** (with retry button and startup command hint) and **Camera Unavailable** (with quick camera-index switcher) states.

---

## 2. Architecture & Data Flow

```text
+-----------------------------------+          HTTP / CORS (1s polling + POST)          +----------------------------------+
|   React + Vite Frontend (5173/4)  |  <--------------------------------------------->  |   Flask API Server (127.0.0.1:5000) |
|                                   |                                                   |                                  |
|  - Dashboard.jsx (Live Studio,    |          GET /stats, /health, /events             |  - app.py (Monitor singleton)    |
|    Analytics, Event Log)          |          POST /session, /settings                 |  - Background worker thread      |
|  - EngagementCharts.jsx           |          GET /export, /export/json                |  - OpenCV VideoCapture(index)    |
|  - SettingsModal.jsx / Toast.jsx  |                                                   |  - detection/face_detector.py    |
|  - ErrorBoundary.jsx              |          GET /video_feed (MJPEG stream)           |    (Haar cascades + tracker)     |
+-----------------------------------+  <----------------------------------------------  +----------------------------------+
```

### Privacy & Limitations
- All video frames are processed strictly in memory on the local machine running Flask; no video or audio is recorded or uploaded.
- Haar cascade classifiers (`haarcascade_frontalface_default.xml` and `haarcascade_eye_tree_eyeglasses.xml`) provide lightweight visual heuristics (`Focused`, `Distracted`, `Drowsy`) rather than medical or biometric measurements. Glasses, occlusion, lighting, and head angle can affect accuracy.

---

## 3. Repository Structure

```text
AI-NEw/
├── .gitignore
├── README.md
├── PROJECT_DOCUMENTATION.md
├── backend/
│   ├── app.py                      # Flask API, Monitor worker, CORS, exports, MJPEG stream
│   ├── requirements.txt            # Python dependencies (pinned)
│   ├── test_core.py                # Unit tests (unittest)
│   └── detection/
│       └── face_detector.py        # StudentTracker, StudentTrack, process_frame()
└── Frontend-1/
    ├── index.html                  # App entry HTML + Google Fonts (Space Grotesk, DM Sans, Space Mono)
    ├── package.json                # Node dependencies & scripts
    ├── vite.config.js              # Vite + React plugin + React dedupe config
    ├── eslint.config.js            # ESLint flat config
    ├── public/
    │   ├── favicon.svg             # Custom FocusRoom SVG icon
    │   └── icons.svg
    └── src/
        ├── main.jsx                # React root mount
        ├── App.jsx                 # Wraps Dashboard in ErrorBoundary
        ├── api.js                  # Axios client + getStats, controlSession, updateSettings
        ├── pages/
        │   └── Dashboard.jsx       # Main multi-tab workspace, controls, KPIs, roster
        ├── components/
        │   ├── EngagementCharts.jsx # Chart.js Line trend + Doughnut breakdown
        │   ├── ErrorBoundary.jsx   # React error boundary fallback UI
        │   ├── EventTimeline.jsx   # Filterable attention transition timeline
        │   ├── FocusLogo.jsx       # Custom FocusRoom SVG brand mark
        │   ├── SettingsModal.jsx   # Threshold, drowsiness, camera index & sound settings
        │   └── Toast.jsx           # Toast notification component
        ├── styles/
        │   └── dashboard.css       # Matte charcoal + Acid Lime Gen-Z design system
        └── utils/
            └── sound.js            # Web Audio API alert chime helper
```

---

## 4. Backend Reference (`backend/`)

### Dependencies (`backend/requirements.txt`)
- `Flask==3.1.3`
- `flask-cors==6.0.5`
- `opencv-python==4.12.0.88`
- `numpy==2.2.6`

### Computer Vision Pipeline (`backend/detection/face_detector.py`)
1. **Face Detection:** Converts each horizontally flipped frame to grayscale, applies `cv2.equalizeHist`, and runs `FACE_CASCADE.detectMultiScale` (`scaleFactor=1.08`, `minNeighbors=5`, `minSize=(60, 60)`).
2. **Centroid Tracking (`StudentTracker`):** Matches detected face bounding boxes to existing `StudentTrack` centroids within `max_distance=120` pixels. Unmatched faces receive incrementing anonymous IDs (`next_id`); tracks missing beyond `max_missing / 10.0` seconds (`2.0s`) are pruned.
3. **Eye & Head Proxy (`_analyse_student`):**
   - Runs `EYE_CASCADE.detectMultiScale` on the upper `62%` of each face crop.
   - `>= 2` eyes detected → `Eyes open` (`eye_score = 100`); `1` eye → `One eye / turned` (`65`); `0` eyes → `Eyes not detected` (`35` or `15` after `8` closed frames).
   - Evaluates horizontal eye midpoint symmetry relative to face center (`abs(symmetry_offset) > 0.12` → `Looking sideways`).
   - Flags `Drowsy` (`Head down / eyes closed`) when eyes are missing for `>= drowsiness_seconds` (default `2.0s`).
   - Computes smoothed score: `score = (eye_score * 0.55) + (head_score * 0.45)`, blended `0.75 * prev + 0.25 * current`.

### API Endpoints (`backend/app.py`)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/` | Returns API name and version (`Classroom Monitor API`, `3.1`). |
| `GET` | `/health` | Returns `{ backend: "ok", camera_available, monitoring }`. |
| `GET` | `/stats`, `/focus` | Full snapshot: counts, engagement %, average/peak/low, duration, `students`, `history` (up to 1800 samples), `event_log`, `settings`. |
| `GET` | `/students` | Returns currently visible tracked students. |
| `GET` | `/events` | Returns recent attention transition events (`Distracted`, `Drowsy`, `Recovered`). |
| `GET` / `POST` | `/settings` | Reads or updates `attention_threshold` (`40–95`), `drowsiness_seconds` (`1.0–5.0`), and `camera_index` (`0–10`). |
| `POST` | `/session` | Body `{"action": "start" \| "pause" \| "reset"}`. Validates input (`400` on invalid action/JSON). |
| `GET` | `/export` | Downloads `classroom-session.csv` (`timestamp,engagement,students,focused,distracted,drowsy`). |
| `GET` | `/export/json` | Downloads `classroom-session-report.json` with summary, settings, students, history, and event log. |
| `GET` | `/video_feed` | Shared `multipart/x-mixed-replace; boundary=frame` MJPEG stream while monitoring is enabled. |

### Environment Variables & CORS
- `PORT`: Flask port (default `5000`).
- `CAMERA_INDEX`: Initial OpenCV camera index (default `0`).
- `ALLOWED_ORIGINS`: Comma-separated CORS origins. When unset, defaults to `localhost` and `127.0.0.1` on ports `5173`, `5174`, `4173`, and local loopback regex patterns (`^https?://localhost(:\d+)?$`, `^https?://127\.0\.0\.1(:\d+)?$`).

---

## 5. Frontend Reference (`Frontend-1/`)

### Key Dependencies (`Frontend-1/package.json`)
- `react` & `react-dom` (`^19.2.6`)
- `vite` (`^8.0.12`) & `@vitejs/plugin-react` (`^6.0.1`)
- `axios` (`^1.16.0`)
- `chart.js` (`^4.5.1`) & `react-chartjs-2` (`^5.3.1`)
- `lucide-react` (`^1.16.0`)

### Configuration (`Frontend-1/vite.config.js` & `src/api.js`)
- `vite.config.js` configures `resolve.dedupe: ['react', 'react-dom']` to prevent duplicate React instances in dev mode.
- `API_BASE` defaults to `http://127.0.0.1:5000` and can be overridden with `VITE_API_BASE_URL` in `Frontend-1/.env`.

### UI Design System (`Frontend-1/src/styles/dashboard.css`)
- **Color Palette:** Matte Charcoal (`#0B0C0F`), Card Surface (`#14151A`), Elevated Surface (`#1B1D24`), Acid Lime (`#C8FF29`), Electric Periwinkle (`#8B9DFF`), Mint (`#3EE8A5`), Tangerine (`#FF9F43`), Coral (`#FF5A6E`).
- **Typography:** `Space Grotesk` (headings), `DM Sans` (body), `Space Mono` (numeric telemetry, timers, scores).

---

## 6. Setup, Run & Verification Commands (Windows PowerShell)

### First-Time Setup
**Backend:**
```powershell
cd C:\Users\admin\Documents\AI-NEw\backend
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

**Frontend:**
```powershell
cd C:\Users\admin\Documents\AI-NEw\Frontend-1
npm ci
```

### Running the Application
**Terminal 1 (Backend):**
```powershell
cd C:\Users\admin\Documents\AI-NEw\backend
.\.venv\Scripts\python.exe app.py
```

**Terminal 2 (Frontend):**
```powershell
cd C:\Users\admin\Documents\AI-NEw\Frontend-1
npm run dev
```
Open `http://localhost:5173` (or `http://localhost:5174` if `5173` is occupied).

### Running Tests, Lint & Build
```powershell
# Backend unit tests
cd C:\Users\admin\Documents\AI-NEw\backend
.\.venv\Scripts\python.exe -m unittest -v test_core

# Frontend lint & production build
cd C:\Users\admin\Documents\AI-NEw\Frontend-1
npm run lint
npm run build
```

---

## 7. Troubleshooting

- **Blank dark screen in Vite dev server:** Ensure no stale `node_modules` directory exists inside `Frontend-1/public/` (which would shadow Vite's pre-bundled `/node_modules/.vite/deps/` requests).
- **Backend Offline:** Confirm Flask is running on `http://127.0.0.1:5000/health` and check `Frontend-1/.env` if using a custom port.
- **Camera Unavailable:** Close other apps using the webcam, verify Windows Camera privacy permissions for desktop apps, or switch `Local Camera Index` inside the **Settings** modal (`0`–`4`).
