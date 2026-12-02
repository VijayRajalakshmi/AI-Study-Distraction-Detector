import { useEffect, useState } from "react";
import { getStats } from "../api";

function StatusCard() {
  const [focus, setFocus] = useState(0);

  useEffect(() => {
    let active = true;
    const fetchFocus = async () => {
      try {
        const data = await getStats();
        if (active) setFocus(data.engagement ?? 0);
      } catch {
        // Dashboard handles connection state; this legacy component stays silent.
      }
    };
    fetchFocus();
    const interval = setInterval(fetchFocus, 1000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  return (
    <div style={{ background: "#111", color: "white", padding: "20px", borderRadius: "10px" }}>
      <h2>Classroom Engagement</h2>
      <h1>{focus}%</h1>
    </div>
  );
}

export default StatusCard;
