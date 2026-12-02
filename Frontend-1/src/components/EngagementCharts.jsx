import { useMemo } from "react";
import { Doughnut, Line } from "react-chartjs-2";
import {
  ArcElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from "chart.js";

ChartJS.register(
  ArcElement,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
  Filler
);

function EngagementCharts({ history = [], focused = 0, distracted = 0, drowsy = 0, threshold = 70 }) {
  const lineData = useMemo(
    () => ({
      labels: history.map((item) => item.timestamp),
      datasets: [
        {
          label: "Class Focus %",
          data: history.map((item) => item.engagement),
          borderColor: "#c8ff29",
          backgroundColor: "rgba(200, 255, 41, 0.12)",
          tension: 0.35,
          fill: true,
          pointRadius: history.length > 40 ? 0 : 3,
          pointHoverRadius: 5,
        },
        {
          label: `Goal (${threshold}%)`,
          data: history.map(() => threshold),
          borderColor: "rgba(139, 157, 255, 0.65)",
          borderDash: [6, 6],
          borderWidth: 1.5,
          pointRadius: 0,
          fill: false,
        },
      ],
    }),
    [history, threshold]
  );

  const lineOptions = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index", intersect: false },
    plugins: {
      legend: { labels: { color: "#cbd5e1", usePointStyle: true, boxWidth: 8 } },
    },
    scales: {
      x: { ticks: { color: "#64748b", maxTicksLimit: 8 }, grid: { color: "rgba(255,255,255,0.04)" } },
      y: { min: 0, max: 100, ticks: { color: "#64748b" }, grid: { color: "rgba(255,255,255,0.04)" } },
    },
  };

  const total = focused + distracted + drowsy;
  const doughnutData = {
    labels: ["Focused", "Distracted", "Drowsy"],
    datasets: [
      {
        data: total > 0 ? [focused, distracted, drowsy] : [1, 0, 0],
        backgroundColor:
          total > 0
            ? ["#3ee8a5", "#ff9f43", "#ff5a6e"]
            : ["rgba(255, 255, 255, 0.08)", "transparent", "transparent"],
        borderWidth: 0,
        hoverOffset: 4,
      },
    ],
  };

  const doughnutOptions = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "72%",
    plugins: {
      legend: { display: false },
      tooltip: { enabled: total > 0 },
    },
  };

  const focusedPct = total > 0 ? Math.round((focused / total) * 100) : 0;

  return (
    <section className="analytics-row">
      <div className="glass-card chart-card">
        <div className="section-heading">
          <div>
            <h2>Engagement Trend</h2>
            <p>Real-time classroom engagement vs. {threshold}% focus threshold</p>
          </div>
          {history.length > 0 && (
            <span className="metric-pill">{history.length} samples</span>
          )}
        </div>
        <div className="chart-wrapper">
          {history.length ? (
            <Line data={lineData} options={lineOptions} />
          ) : (
            <div className="empty-chart">
              Chart will populate once monitoring captures live session samples.
            </div>
          )}
        </div>
      </div>

      <div className="glass-card distribution-card">
        <div className="section-heading">
          <div>
            <h2>Live Breakdown</h2>
            <p>Current student attention split</p>
          </div>
        </div>

        <div className="doughnut-wrap">
          <Doughnut data={doughnutData} options={doughnutOptions} />
          <div className="doughnut-center">
            <strong>{focusedPct}%</strong>
            <span>Focused</span>
          </div>
        </div>

        <div className="distribution-list">
          <div className="distribution-row">
            <span><i className="dot focused-dot" /> Focused</span>
            <strong>{focused}</strong>
          </div>
          <div className="distribution-row">
            <span><i className="dot distracted-dot" /> Distracted</span>
            <strong>{distracted}</strong>
          </div>
          <div className="distribution-row">
            <span><i className="dot drowsy-dot" /> Drowsy</span>
            <strong>{drowsy}</strong>
          </div>
        </div>
      </div>
    </section>
  );
}

export default EngagementCharts;
