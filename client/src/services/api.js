import { DEMO_MODE, demoApi } from "./browserDemo.js";
import axios from "axios";

const api = DEMO_MODE ? demoApi : axios.create({
  baseURL: import.meta.env.VITE_API_URL
    || "http://127.0.0.1:5000/api",
  timeout: 15000
});

export const getHealth = async () =>
  (await api.get("/health")).data;

export const getTelemetry = async () =>
  (await api.get("/telemetry")).data;

export const getEnergy = async () =>
  (await api.get("/energy")).data;

export const controlDevice = async (device, state) =>
  (await api.post("/device/control", {
    device,
    state
  })).data;

export const getWeather = async (city = "Dadri") =>
  (await api.get("/weather", {
    params: { city }
  })).data;

export const configureAutomation = async (
  enabled,
  threshold
) =>
  (await api.post("/automation", {
    enabled,
    threshold
  })).data;

export const configureTopic = async (topic) =>
  (await api.post("/config/topic", {
    topic
  })).data;

export default api;

