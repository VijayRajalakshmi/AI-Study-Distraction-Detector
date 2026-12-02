import { useState } from "react";
import { AudioLines, Loader2, Play, Sliders, Volume2, VolumeX, X } from "lucide-react";
import { speakAnnouncement } from "../utils/sound";

function SettingsModal({
  open,
  onClose,
  initialSettings,
  soundEnabled,
  onToggleSound,
  voiceEnabled,
  onToggleVoice,
  backendOnline,
  onSave,
}) {
  const [threshold, setThreshold] = useState(
    initialSettings?.attention_threshold ?? 70
  );
  const [drowsinessSec, setDrowsinessSec] = useState(
    initialSettings?.drowsiness_seconds ?? 2.0
  );
  const [cameraIndex, setCameraIndex] = useState(
    initialSettings?.camera_index ?? 0
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  if (!open) return null;

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setSaveError("");
    try {
      await onSave({
        attention_threshold: Number(threshold),
        drowsiness_seconds: Number(drowsinessSec),
        camera_index: Number(cameraIndex),
      });
      onClose();
    } catch {
      setSaveError("Could not save settings. Verify the backend is online.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <div className="modal-card glass-card">
        <div className="modal-header">
          <div className="modal-title-group">
            <div className="icon-circle cyan small-icon">
              <Sliders size={18} />
            </div>
            <div>
              <h2 id="settings-title">Monitoring Settings</h2>
              <p>Tune detection sensitivity, camera source, and voice-over</p>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close settings"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="settings-form">
          <label className="setting-item">
            <div className="setting-label-row">
              <span>Attention Alert Threshold</span>
              <strong>{threshold}%</strong>
            </div>
            <input
              type="range"
              min="40"
              max="95"
              step="5"
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
            />
            <small>Marks classroom as &ldquo;Needs Attention&rdquo; below this score.</small>
          </label>

          <label className="setting-item">
            <div className="setting-label-row">
              <span>Drowsiness Trigger Window</span>
              <strong>{Number(drowsinessSec).toFixed(1)}s</strong>
            </div>
            <input
              type="range"
              min="1"
              max="5"
              step="0.5"
              value={drowsinessSec}
              onChange={(e) => setDrowsinessSec(Number(e.target.value))}
            />
            <small>Seconds with eyes not detected before flagging drowsiness.</small>
          </label>

          <label className="setting-item">
            <div className="setting-label-row">
              <span>Local Camera Index</span>
              <strong>Camera {cameraIndex}</strong>
            </div>
            <select
              value={cameraIndex}
              onChange={(e) => setCameraIndex(Number(e.target.value))}
              className="setting-select"
            >
              {[0, 1, 2, 3, 4].map((idx) => (
                <option key={idx} value={idx}>
                  Camera {idx} {idx === 0 ? "(Default)" : ""}
                </option>
              ))}
            </select>
            <small>Switch index if your webcam is not on device 0.</small>
          </label>

          <div className="setting-toggle-row">
            <div>
              <span>Audio Alert Chime</span>
              <small>Plays chimes when a student is detected or engagement drops</small>
            </div>
            <button
              type="button"
              className={`toggle-pill ${soundEnabled ? "active" : ""}`}
              onClick={onToggleSound}
            >
              {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
              {soundEnabled ? "On" : "Muted"}
            </button>
          </div>

          <div className="setting-toggle-row">
            <div>
              <span>Voice-Over Announcements</span>
              <small>Speaks when a student is found, drowsy, or engagement drops</small>
            </div>
            <div className="voice-controls-inline">
              <button
                type="button"
                className="toggle-pill"
                onClick={() =>
                  speakAnnouncement("FocusRoom voice-over active. Student 01 detected.", {
                    interrupt: true,
                  })
                }
                title="Test voice-over"
              >
                <Play size={13} /> Test
              </button>
              <button
                type="button"
                className={`toggle-pill ${voiceEnabled ? "active" : ""}`}
                onClick={onToggleVoice}
              >
                <AudioLines size={15} />
                {voiceEnabled ? "On" : "Off"}
              </button>
            </div>
          </div>

          <div className="shortcut-box">
            <span>Keyboard Shortcuts</span>
            <div>
              <kbd>Space</kbd> Start / Pause
              <kbd>R</kbd> Reset session
            </div>
          </div>

          {saveError && <p className="session-error" role="alert">{saveError}</p>}

          <div className="modal-actions">
            <button type="button" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="primary-button"
              disabled={!backendOnline || saving}
            >
              {saving && <Loader2 size={15} className="spin" />}
              {saving ? "Saving…" : "Apply settings"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default SettingsModal;
