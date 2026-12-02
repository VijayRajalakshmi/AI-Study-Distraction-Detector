import axios from "axios";

export const API_BASE =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:5000";

export const api = axios.create({
  baseURL: API_BASE,
  timeout: 4000,
});

export async function getStats() {
  const response = await api.get("/stats");
  return response.data;
}

export async function controlSession(action) {
  const response = await api.post("/session", { action });
  return response.data;
}

export async function updateSettings(settings) {
  const response = await api.post("/settings", settings);
  return response.data;
}
