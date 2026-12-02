import { useEffect, useState } from "react";
import { getStats } from "../api";

function AlertBox() {
  const [status, setStatus] = useState("No students detected");

  useEffect(() => {
    let active = true;
    const fetchStats = async () => {
      try {
        const data = await getStats();
        if (active) setStatus(data.status);
      } catch {
        if (active) setStatus("Backend offline");
      }
    };
    fetchStats();
    const interval = setInterval(fetchStats, 1000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  const attention = status === "Needs Attention";

  return (
    <div style={{ background: attention ? "#7f1d1d" : "#166534", color: "white", padding: "20px", borderRadius: "15px", marginTop: "20px" }}>
      <h2>{attention ? "⚠ Classroom Attention Alert" : "✓ Monitoring Status"}</h2>
      <p>{status}</p>
    </div>
  );
}

export default AlertBox;
