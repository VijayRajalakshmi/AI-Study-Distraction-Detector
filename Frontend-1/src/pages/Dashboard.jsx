import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  AudioLines,
  BarChart2,
  Camera,
  Download,
  Eye,
  FileJson,
  LayoutGrid,
  ListChecks,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Timer,
  TrendingUp,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { API_BASE, controlSession, getStats, updateSettings } from "../api";
import EngagementCharts from "../components/EngagementCharts";
import EventTimeline from "../components/EventTimeline";
import FocusLogo from "../components/FocusLogo";
import SettingsModal from "../components/SettingsModal";
import Toast from "../components/Toast";
import { playAlertChime, playDetectedChime, speakAnnouncement } from "../utils/sound";
import "../styles/dashboard.css";

const EMPTY_STATS = {
  total_students: 0,
  focused: 0,
  distracted: 0,
  drowsy: 0,
  engagement: 0,
  average_attention: 0,
  peak_engagement: 0,
  low_engagement: 0,
  distraction_events: 0,
  study_duration: "00:00:00",
  status: "Connecting...",
  fps: 0,
  monitoring: false,
  camera_available: false,
  error: null,
  students: [],
  history: [],
  event_log: [],
  settings: {
    attention_threshold: 70,
    drowsiness_seconds: 2.0,
    camera_index: 0,
  },
};

const SPRINT_MODES = [
  { id: "free", label: "Free Run", minutes: null },
  { id: "pomo25", label: "25m Sprint", minutes: 25 },
  { id: "deep50", label: "50m Deep", minutes: 50 },
];

function statusClass(status) {
  if (status === "Focused") return "focused";
  if (status === "Drowsy") return "drowsy";
  return "distracted";
}

function EngagementRing({ value = 0, threshold = 70, size = 122 }) {
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, value));
  const offset = circumference - (clamped / 100) * circumference;
  const tone = clamped >= threshold ? "#c8ff29" : clamped >= 50 ? "#ff9f43" : "#ff5a6e";

  return (
    <div
      className="ring-container"
      style={{ width: size, height: size }}
      aria-label={`Engagement ${clamped}%`}
    >
      <svg className="ring-svg" viewBox="0 0 120 120">
        <circle className="ring-track" cx="60" cy="60" r={radius} />
        <circle
          className="ring-progress"
          cx="60"
          cy="60"
          r={radius}
          style={{
            strokeDasharray: circumference,
            strokeDashoffset: offset,
            stroke: tone,
          }}
        />
      </svg>
      <div className="ring-center">
        <strong>{clamped}%</strong>
        <span>ENGAGED</span>
      </div>
    </div>
  );
}

function MiniScoreBadge({ score, status }) {
  const color =
    status === "Focused" ? "#3ee8a5" : status === "Drowsy" ? "#ff5a6e" : "#ff9f43";
  return (
    <span className="mini-score-pill" style={{ borderColor: color, color }}>
      {score}%
    </span>
  );
}

function Dashboard() {
  const [stats, setStats] = useState(EMPTY_STATS);
  const [backendOnline, setBackendOnline] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [streamReady, setStreamReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedKey, setFeedKey] = useState(0);
  const [activeTab, setActiveTab] = useState("studio");
  const [cinemaMode, setCinemaMode] = useState(false);
  const [sprintMode, setSprintMode] = useState("free");
  const [sessionLabel, setSessionLabel] = useState("Study Session #1");
  const [filterStatus, setFilterStatus] = useState("All");
  const [sortBy, setSortBy] = useState("id");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      return localStorage.getItem("cm_sound_alerts") === "true";
    } catch {
      return false;
    }
  });
  const [voiceEnabled, setVoiceEnabled] = useState(() => {
    try {
      return localStorage.getItem("cm_voice_over") === "true";
    } catch {
      return false;
    }
  });

  const requestSeqRef = useRef(0);
  const prevStatusRef = useRef("");
  const prevStudentIdsRef = useRef(new Set());
  const lastVoiceTimeRef = useRef(0);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message, type = "success") => {
    setToast({ message, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const control = useCallback(
    async (action) => {
      const seq = ++requestSeqRef.current;
      setBusy(true);
      setError("");
      try {
        const data = await controlSession(action);
        if (seq === requestSeqRef.current) {
          setStats(data);
          setBackendOnline(true);
          setInitialLoading(false);
          setStreamReady(false);
          setFeedKey((key) => key + 1);
          if (action === "start") {
            showToast("Monitoring started");
            if (voiceEnabled) speakAnnouncement("Monitoring started", { interrupt: true });
          }
          if (action === "pause") {
            showToast("Monitoring paused");
            if (voiceEnabled) speakAnnouncement("Monitoring paused", { interrupt: true });
          }
          if (action === "reset") {
            prevStudentIdsRef.current = new Set();
            showToast("Session stats cleared");
            if (voiceEnabled) speakAnnouncement("Session reset", { interrupt: true });
          }
        }
      } catch {
        setError("Could not update the session. Check that the backend is running.");
        showToast("Session update failed", "error");
      } finally {
        setBusy(false);
      }
    },
    [showToast, voiceEnabled]
  );

  const fetchNow = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    try {
      const data = await getStats();
      if (seq === requestSeqRef.current) {
        setStats(data);
        setBackendOnline(true);
        setInitialLoading(false);
      }
    } catch {
      if (seq === requestSeqRef.current) {
        setBackendOnline(false);
        setStats(EMPTY_STATS);
        setInitialLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    let timer;

    const poll = async () => {
      if (!mounted) return;
      await fetchNow();
      if (mounted) timer = setTimeout(poll, 1000);
    };

    poll();
    return () => {
      mounted = false;
      clearTimeout(timer);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [fetchNow]);

  useEffect(() => {
    if (!backendOnline || !stats.monitoring) {
      prevStatusRef.current = stats.status;
      return;
    }

    const now = Date.now();
    const currentIds = new Set((stats.students || []).map((s) => s.student_id));
    const newlyFound = [...currentIds].filter((id) => !prevStudentIdsRef.current.has(id));

    if (newlyFound.length > 0) {
      if (soundEnabled) playDetectedChime();
      if (voiceEnabled && now - lastVoiceTimeRef.current > 3500) {
        lastVoiceTimeRef.current = now;
        const msg =
          newlyFound.length === 1
            ? `${newlyFound[0]} detected`
            : `${newlyFound.length} students detected`;
        speakAnnouncement(msg);
      }
    }
    prevStudentIdsRef.current = currentIds;

    if (
      stats.status === "Needs Attention" &&
      prevStatusRef.current !== "Needs Attention"
    ) {
      if (soundEnabled) playAlertChime();
      if (voiceEnabled && now - lastVoiceTimeRef.current > 6000) {
        lastVoiceTimeRef.current = now;
        speakAnnouncement(`Attention alert. Engagement at ${stats.engagement} percent.`);
      }
    }
    prevStatusRef.current = stats.status;
  }, [soundEnabled, voiceEnabled, backendOnline, stats.monitoring, stats.status, stats.students, stats.engagement]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (settingsOpen || !backendOnline || busy) return;
      const tag = event.target?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (event.code === "Space") {
        event.preventDefault();
        control(stats.monitoring ? "pause" : "start");
      } else if (event.key === "r" || event.key === "R") {
        event.preventDefault();
        control("reset");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [settingsOpen, backendOnline, busy, stats.monitoring, control]);

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("cm_sound_alerts", String(next));
      } catch {
        // Ignore storage restrictions.
      }
      showToast(next ? "Audio chimes enabled" : "Audio chimes muted");
      return next;
    });
  };

  const toggleVoice = () => {
    setVoiceEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("cm_voice_over", String(next));
      } catch {
        // Ignore storage restrictions.
      }
      if (next) {
        speakAnnouncement("Voice-over enabled", { interrupt: true });
      }
      showToast(next ? "Voice-over enabled" : "Voice-over turned off");
      return next;
    });
  };

  const handleSaveSettings = async (nextSettings) => {
    const saved = await updateSettings(nextSettings);
    setStats((prev) => ({ ...prev, settings: saved }));
    showToast("Detection settings updated");
  };

  const filteredStudents = useMemo(() => {
    const list = (stats.students || []).filter((student) =>
      filterStatus === "All" ? true : student.status === filterStatus
    );
    if (sortBy === "score") {
      return [...list].sort((a, b) => a.score - b.score);
    }
    return list;
  }, [stats.students, filterStatus, sortBy]);

  const threshold = stats.settings?.attention_threshold ?? 70;
  const isLive = backendOnline && stats.monitoring && stats.camera_available;
  const hasHistory = Boolean(stats.history?.length);
  const selectedSprint = SPRINT_MODES.find((s) => s.id === sprintMode) || SPRINT_MODES[0];

  return (
    <div className="dashboard">
      <header className="topbar-wrap">
        <nav className="navbar">
          <div className="nav-left">
            <div className="logo-box">
              <FocusLogo size={24} />
            </div>
            <div>
              <div className="brand-title-row">
                <h1>FocusRoom</h1>
                <span className="version-chip">
                  <Sparkles size={11} /> Study Mode
                </span>
              </div>
              <p>Live classroom vibe check · zero recording, 100% local</p>
            </div>
          </div>

          <div className="nav-tabs" role="tablist" aria-label="Workspace views">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "studio"}
              className={`nav-tab ${activeTab === "studio" ? "active" : ""}`}
              onClick={() => setActiveTab("studio")}
            >
              <LayoutGrid size={15} /> Live Studio
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "analytics"}
              className={`nav-tab ${activeTab === "analytics" ? "active" : ""}`}
              onClick={() => setActiveTab("analytics")}
            >
              <BarChart2 size={15} /> Analytics
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "events"}
              className={`nav-tab ${activeTab === "events" ? "active" : ""}`}
              onClick={() => setActiveTab("events")}
            >
              <ListChecks size={15} /> Event Log
              {stats.event_log?.length > 0 && (
                <span className="tab-count">{stats.event_log.length}</span>
              )}
            </button>
          </div>

          <div className="nav-right">
            {backendOnline && (
              <div className="telemetry-group">
                <span className="telemetry-pill" title="Processing frame rate">
                  <Activity size={13} /> {stats.fps} FPS
                </span>
                <span className="telemetry-pill" title="Active camera index">
                  <Camera size={13} /> CAM #{stats.settings?.camera_index ?? 0}
                </span>
              </div>
            )}

            <button
              type="button"
              className={`icon-button ${voiceEnabled ? "active-accent" : ""}`}
              onClick={toggleVoice}
              title={voiceEnabled ? "Disable voice-over" : "Enable voice-over announcements"}
              aria-label={voiceEnabled ? "Disable voice-over" : "Enable voice-over announcements"}
            >
              <AudioLines size={17} />
            </button>

            <button
              type="button"
              className={`icon-button ${soundEnabled ? "active-accent" : ""}`}
              onClick={toggleSound}
              title={soundEnabled ? "Mute audio alerts" : "Enable audio alerts"}
              aria-label={soundEnabled ? "Mute audio alerts" : "Enable audio alerts"}
            >
              {soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
            </button>

            <button
              type="button"
              className="icon-button"
              onClick={() => setSettingsOpen(true)}
              title="Monitoring settings"
              aria-label="Open monitoring settings"
            >
              <Sliders size={17} />
            </button>

            <div
              className={`status-badge ${initialLoading ? "connecting" : backendOnline ? "online" : "offline"}`}
              aria-live="polite"
            >
              {initialLoading ? (
                <Loader2 size={13} className="spin" />
              ) : (
                <span className="pulse-dot" />
              )}
              {initialLoading
                ? "Connecting…"
                : backendOnline
                ? isLive
                  ? "Monitoring Active"
                  : stats.status
                : "Backend Offline"}
            </div>
          </div>
        </nav>
      </header>

      <main className="main-layout">
        {backendOnline && stats.monitoring && stats.status === "Needs Attention" && (
          <div className="alert-banner glass-card" role="status">
            <ShieldAlert size={19} />
            <span>
              <strong>Attention Alert:</strong> Classroom engagement ({stats.engagement}%) dropped below your {threshold}% target threshold.
            </span>
          </div>
        )}

        <section className="command-bar glass-card">
          <div className="command-info">
            <div className="command-meta-row">
              <span className="eyebrow">
                <Radio size={12} /> LIVE SESSION
              </span>
              <input
                type="text"
                className="session-tag-input"
                value={sessionLabel}
                onChange={(e) => setSessionLabel(e.target.value)}
                aria-label="Session title"
                maxLength={40}
              />
            </div>
            <div className="sprint-row">
              <div className="filter-pills" role="group" aria-label="Study sprint preset">
                {SPRINT_MODES.map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    className={`filter-pill ${sprintMode === mode.id ? "active" : ""}`}
                    onClick={() => setSprintMode(mode.id)}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
              <span className="shortcut-hint">
                <kbd>Space</kbd> Start/Pause · <kbd>R</kbd> Reset
              </span>
            </div>
          </div>

          <div className="session-actions">
            <button
              type="button"
              className="primary-button"
              disabled={!backendOnline || busy}
              onClick={() => control(stats.monitoring ? "pause" : "start")}
            >
              {busy ? (
                <Loader2 size={15} className="spin" />
              ) : stats.monitoring ? (
                <Pause size={15} />
              ) : (
                <Play size={15} />
              )}
              {busy ? "Updating…" : stats.monitoring ? "Pause monitoring" : "Start monitoring"}
            </button>

            <button
              type="button"
              disabled={!backendOnline || busy}
              onClick={() => control("reset")}
            >
              {busy ? <Loader2 size={15} className="spin" /> : <RotateCcw size={15} />}
              Reset session
            </button>

            <a
              className="export-button"
              href={`${API_BASE}/export`}
              download="classroom-session.csv"
              aria-disabled={!backendOnline || !hasHistory}
              onClick={(event) => {
                if (!backendOnline || !hasHistory) {
                  event.preventDefault();
                } else {
                  showToast("Downloading CSV export");
                }
              }}
            >
              <Download size={15} />
              Export CSV
            </a>

            <a
              className="export-button"
              href={`${API_BASE}/export/json`}
              download="classroom-session-report.json"
              aria-disabled={!backendOnline}
              onClick={(event) => {
                if (!backendOnline) {
                  event.preventDefault();
                } else {
                  showToast("Downloading JSON report");
                }
              }}
            >
              <FileJson size={15} />
              JSON Report
            </a>
          </div>

          {error && (
            <p className="session-error" role="alert">
              {error}
            </p>
          )}
        </section>

        {activeTab === "studio" && (
          <>
            <section className={`left-panel ${cinemaMode ? "full-span" : ""}`}>
              <div className="webcam-card glass-card">
                <div className="card-top">
                  <div>
                    <h2>Live Classroom Feed</h2>
                    <p>
                      {sessionLabel} · {selectedSprint.minutes ? `${selectedSprint.minutes}m sprint goal` : "Open-ended focus"}
                    </p>
                  </div>
                  <div className="card-top-actions">
                    <div className={`live-tag ${isLive ? "active" : ""}`}>
                      <span className="live-dot-mini" />
                      {isLive ? "LIVE STREAM" : "STANDBY"}
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setCinemaMode((v) => !v)}
                      title={cinemaMode ? "Exit cinema view" : "Expand classroom view"}
                      aria-label={cinemaMode ? "Exit cinema view" : "Expand classroom view"}
                    >
                      {cinemaMode ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                    </button>
                  </div>
                </div>

                <div className="camera-wrapper">
                  <div className="camera-stage">
                    {isLive ? (
                      <>
                        {!streamReady && (
                          <div className="stream-loader">
                            <Loader2 size={28} className="spin" />
                            <span>Loading live video stream…</span>
                          </div>
                        )}
                        <img
                          key={feedKey}
                          src={`${API_BASE}/video_feed?session=${feedKey}`}
                          alt="Live classroom webcam feed"
                          className="camera-feed"
                          onLoad={() => setStreamReady(true)}
                          onError={() => setStreamReady(false)}
                        />
                      </>
                    ) : (
                      <div className="camera-placeholder">
                        <div className="placeholder-icon">
                          {initialLoading ? (
                            <Loader2 size={30} className="spin" />
                          ) : !backendOnline ? (
                            <ShieldAlert size={30} />
                          ) : stats.monitoring ? (
                            <Camera size={30} />
                          ) : (
                            <Eye size={30} />
                          )}
                        </div>
                        <h3>
                          {initialLoading
                            ? "Connecting to FocusRoom…"
                            : !backendOnline
                            ? "Connect your backend"
                            : stats.monitoring
                            ? "Camera unavailable"
                            : "Ready when you are"}
                        </h3>
                        <p>
                          {initialLoading
                            ? "Checking Flask API and local camera status…"
                            : !backendOnline
                            ? "Start the Flask API server on port 5000, then click Retry or wait for auto-reconnect."
                            : stats.monitoring
                            ? stats.error || "Connecting to local camera…"
                            : "Start monitoring to open your local camera and track classroom attention."}
                        </p>
                        {!initialLoading && !backendOnline && (
                          <div className="offline-hint">
                            <code>.\.venv\Scripts\python.exe app.py</code>
                            <button type="button" className="primary-button" onClick={fetchNow}>
                              <RefreshCw size={14} /> Retry connection
                            </button>
                          </div>
                        )}
                        {!initialLoading && backendOnline && stats.monitoring && (
                          <button type="button" onClick={() => setSettingsOpen(true)}>
                            <Sliders size={14} /> Switch camera index
                          </button>
                        )}
                      </div>
                    )}

                    <div className="hud-corners" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                      <span />
                    </div>

                    <div className="overlay-box">
                      <div className="overlay-card">
                        <Users size={15} />
                        <span>{stats.total_students} Students</span>
                      </div>
                      <div className="overlay-card danger">
                        <AlertTriangle size={15} />
                        <span>{stats.distraction_events} Events</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="glass-card student-section">
                <div className="section-heading wrap-heading">
                  <div>
                    <h2>Student Attention Roster</h2>
                    <p>Anonymous live tracking per detected student</p>
                  </div>
                  <div className="roster-controls">
                    <div className="filter-pills" role="tablist" aria-label="Filter students by status">
                      {["All", "Focused", "Distracted", "Drowsy"].map((tab) => (
                        <button
                          key={tab}
                          type="button"
                          role="tab"
                          aria-selected={filterStatus === tab}
                          className={`filter-pill ${filterStatus === tab ? "active" : ""}`}
                          onClick={() => setFilterStatus(tab)}
                        >
                          {tab}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="sort-button"
                      onClick={() => setSortBy((s) => (s === "id" ? "score" : "id"))}
                    >
                      <TrendingUp size={14} />
                      {sortBy === "id" ? "Sort: ID" : "Sort: Lowest"}
                    </button>
                  </div>
                </div>

                {filteredStudents.length === 0 ? (
                  <div className="empty-state">
                    <Eye size={28} />
                    <strong>
                      {stats.students.length === 0
                        ? "Waiting for students"
                        : `No ${filterStatus.toLowerCase()} students`}
                    </strong>
                    <span>
                      {stats.students.length === 0
                        ? "Face the camera during an active session to begin real-time analysis."
                        : "Choose another filter tab above to view tracked students."}
                    </span>
                  </div>
                ) : (
                  <div className="student-grid">
                    {filteredStudents.map((student) => (
                      <div className="student-card" key={student.student_id}>
                        <div className="student-top">
                          <div className="student-avatar">
                            <Users size={17} />
                          </div>
                          <div>
                            <strong>{student.student_id}</strong>
                            <span>{student.head_direction}</span>
                          </div>
                          <MiniScoreBadge score={student.score} status={student.status} />
                        </div>
                        <div className="score-row">
                          <span className={`status-chip ${statusClass(student.status)}`}>
                            {student.status}
                          </span>
                          <span>Events: {student.events}</span>
                        </div>
                        <div className="score-track">
                          <div
                            className={`score-fill ${statusClass(student.status)}`}
                            style={{ width: `${student.score}%` }}
                          />
                        </div>
                        <div className="student-meta">
                          <span>Eyes: {student.eye_state}</span>
                          <span>Head: {student.head_direction}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {!cinemaMode && (
              <aside className="right-panel">
                <div className="glass-card hero-gauge-card">
                  <div className="gauge-header">
                    <div>
                      <span className="eyebrow">CLASSROOM SCORE</span>
                      <h2>Live Engagement</h2>
                    </div>
                    <span className={`status-chip ${stats.status === "Needs Attention" ? "distracted" : "focused"}`}>
                      {backendOnline ? stats.status : "Offline"}
                    </span>
                  </div>

                  <div className="gauge-body">
                    <EngagementRing value={stats.engagement} threshold={threshold} />
                    <div className="gauge-stats">
                      <div className="gauge-stat-row">
                        <span>Target Goal</span>
                        <strong>{threshold}%</strong>
                      </div>
                      <div className="gauge-stat-row">
                        <span>Locked In</span>
                        <strong>{stats.focused} / {stats.total_students}</strong>
                      </div>
                      <div className="gauge-stat-row">
                        <span>Session Avg</span>
                        <strong>{stats.average_attention}%</strong>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="glass-card pulse-grid-card">
                  <div className="section-heading compact-heading">
                    <div>
                      <h2>Session Pulse</h2>
                      <p>Live session telemetry</p>
                    </div>
                    <Timer size={18} className="muted-icon" />
                  </div>

                  <div className="bento-mini-grid">
                    <div className="bento-mini">
                      <span>Duration</span>
                      <strong className="mono">{stats.study_duration}</strong>
                    </div>
                    <div className="bento-mini">
                      <span>Peak Focus</span>
                      <strong className="cyan-text">{stats.peak_engagement ?? 0}%</strong>
                    </div>
                    <div className="bento-mini">
                      <span>Low Focus</span>
                      <strong className="amber-text">{stats.low_engagement ?? 0}%</strong>
                    </div>
                    <div className="bento-mini">
                      <span>Alert Events</span>
                      <strong className="rose-text">{stats.distraction_events}</strong>
                    </div>
                  </div>
                </div>

                <div className={`glass-card status-banner-card ${stats.status === "Needs Attention" ? "warning" : "success"}`}>
                  <div className={`icon-circle small-icon ${stats.status === "Needs Attention" ? "amber" : "green"}`}>
                    <ShieldCheck size={18} />
                  </div>
                  <div>
                    <strong>{backendOnline ? stats.status : "Backend Offline"}</strong>
                    <p>
                      {!backendOnline
                        ? "Waiting for Flask API connection"
                        : stats.total_students === 0
                        ? "No students detected currently"
                        : `${stats.focused} focused · ${stats.distracted} distracted · ${stats.drowsy} drowsy`}
                    </p>
                  </div>
                </div>

                <EventTimeline events={stats.event_log} />
              </aside>
            )}

            <EngagementCharts
              history={stats.history}
              focused={stats.focused}
              distracted={stats.distracted}
              drowsy={stats.drowsy}
              threshold={threshold}
            />
          </>
        )}

        {activeTab === "analytics" && (
          <section className="full-span analytics-view">
            <div className="analytics-kpi-grid">
              <div className="glass-card bento-mini">
                <span>Session Duration</span>
                <strong className="mono">{stats.study_duration}</strong>
              </div>
              <div className="glass-card bento-mini">
                <span>Average Attention</span>
                <strong className="cyan-text">{stats.average_attention}%</strong>
              </div>
              <div className="glass-card bento-mini">
                <span>Peak Engagement</span>
                <strong className="mint-text">{stats.peak_engagement ?? 0}%</strong>
              </div>
              <div className="glass-card bento-mini">
                <span>Total Alert Events</span>
                <strong className="rose-text">{stats.distraction_events}</strong>
              </div>
            </div>

            <EngagementCharts
              history={stats.history}
              focused={stats.focused}
              distracted={stats.distracted}
              drowsy={stats.drowsy}
              threshold={threshold}
            />
          </section>
        )}

        {activeTab === "events" && (
          <section className="full-span events-view">
            <EventTimeline events={stats.event_log} expanded />
          </section>
        )}

        <footer className="privacy-note">
          Anonymous session IDs · Video processed locally without recording · Attention scores are experimental visual estimates and may be inaccurate with glasses, occlusion, or poor lighting.
        </footer>
      </main>

      <SettingsModal
        key={`${settingsOpen}-${threshold}-${stats.settings?.drowsiness_seconds}-${stats.settings?.camera_index}`}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        initialSettings={stats.settings}
        soundEnabled={soundEnabled}
        onToggleSound={toggleSound}
        voiceEnabled={voiceEnabled}
        onToggleVoice={toggleVoice}
        backendOnline={backendOnline}
        onSave={handleSaveSettings}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default Dashboard;
