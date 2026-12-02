import { Line } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
} from "chart.js";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend);

function FocusChart({ history = [] }) {
  const data = {
    labels: history.map((item) => item.timestamp),
    datasets: [{
      label: "Engagement %",
      data: history.map((item) => item.engagement),
      borderColor: "#22d3ee",
      backgroundColor: "rgba(34,211,238,0.12)",
      fill: true,
      tension: 0.35,
    }],
  };

  return (
    <div style={{ background: "#111", padding: "20px", borderRadius: "10px", marginTop: "20px", minHeight: "250px" }}>
      <h2 style={{ color: "white" }}>Classroom Engagement Analytics</h2>
      {history.length ? <Line data={data} /> : <p style={{ color: "#94a3b8", marginTop: "20px" }}>Waiting for live data...</p>}
    </div>
  );
}

export default FocusChart;
