import { API_BASE } from "../api";

function WebcamFeed() {
  return (
    <div className="camera-container">
      <div className="camera-header">
        <div>
          <h1>AI Live Monitoring</h1>
          <p>Real-time multi-student distraction analysis</p>
        </div>
        <div className="camera-status"><span className="live-dot" /> LIVE TRACKING</div>
      </div>
      <div className="camera-box">
        <img src={`${API_BASE}/video_feed`} alt="Webcam Feed" className="camera-feed" />
      </div>
    </div>
  );
}

export default WebcamFeed;
