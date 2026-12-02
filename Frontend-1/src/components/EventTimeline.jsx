import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock } from "lucide-react";

function badgeClass(type) {
  if (type === "Recovered") return "focused";
  if (type === "Drowsy") return "drowsy";
  return "distracted";
}

function EventTimeline({ events = [], expanded = false }) {
  const [filter, setFilter] = useState("All");

  const filtered = useMemo(() => {
    if (filter === "Alerts") {
      return events.filter((e) => e.type === "Distracted" || e.type === "Drowsy");
    }
    if (filter === "Recovered") {
      return events.filter((e) => e.type === "Recovered");
    }
    return events;
  }, [events, filter]);

  return (
    <div className={`glass-card timeline-card ${expanded ? "timeline-expanded" : ""}`}>
      <div className="section-heading wrap-heading">
        <div>
          <h2>Attention Event Log</h2>
          <p>Real-time distraction, drowsiness &amp; recovery feed</p>
        </div>
        <div className="roster-controls">
          <div className="filter-pills" role="tablist" aria-label="Filter events">
            {["All", "Alerts", "Recovered"].map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={filter === tab}
                className={`filter-pill ${filter === tab ? "active" : ""}`}
                onClick={() => setFilter(tab)}
              >
                {tab}
              </button>
            ))}
          </div>
          <span className="metric-pill">
            <Clock size={13} /> {filtered.length}
          </span>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state compact-empty">
          <CheckCircle2 size={26} />
          <strong>No attention events yet</strong>
          <span>Transitions will appear here during an active session.</span>
        </div>
      ) : (
        <ul className="timeline-list">
          {filtered.map((item) => (
            <li key={item.id} className="timeline-item">
              <div className={`timeline-icon ${badgeClass(item.type)}`}>
                {item.type === "Recovered" ? (
                  <CheckCircle2 size={15} />
                ) : (
                  <AlertTriangle size={15} />
                )}
              </div>
              <div className="timeline-body">
                <div className="timeline-top">
                  <strong>{item.student_id}</strong>
                  <span className={`status-chip ${badgeClass(item.type)}`}>
                    {item.type}
                  </span>
                </div>
                <p>{item.detail}</p>
              </div>
              <div className="timeline-meta">
                <span>{item.timestamp}</span>
                <strong>{item.score}%</strong>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default EventTimeline;
