import express from "express";
import cors from "cors";
import mqtt from "mqtt";
import dotenv from "dotenv";
import http from "http";
import axios from "axios";
import { Server } from "socket.io";

import {
  db,
  saveTelemetry,
  saveDeviceEvent,
  saveSecurityEvent,
  saveAutomationEvent,
  getTelemetryHistory,
  getDeviceEvents,
  getSecurityEvents,
  getAutomationEvents,
  setSetting,
  getSetting,
  getDatabaseStats
} from "./database/db.js";

dotenv.config();

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: ["http://localhost:5173", "http://127.0.0.1:5173"]
  }
});

app.use(cors({
  origin: ["http://localhost:5173", "http://127.0.0.1:5173"]
}));

app.use(express.json());

let baseTopic = process.env.MQTT_TOPIC;
let brokerConnected = false;
let lastSeen = null;
let telemetry = null;
let energyHistory = [];
let energyKwh = 0;
let automationEnabled = false;
let temperatureThreshold = 30;

let databaseHealthy = true;
let databaseError = null;

const storedTopic = getSetting(
  "baseTopic",
  baseTopic
);

if (
  typeof storedTopic === "string" &&
  /^smarthome\/twin\/[a-fA-F0-9]{1,8}$/.test(storedTopic)
) {
  baseTopic = storedTopic;
}

const savedAutomation = getSetting(
  "automation",
  { enabled: false, threshold: 30 }
);

automationEnabled = savedAutomation.enabled === true;

if (
  Number.isFinite(savedAutomation.threshold) &&
  savedAutomation.threshold >= 15 &&
  savedAutomation.threshold <= 45
) {
  temperatureThreshold = savedAutomation.threshold;
}

energyKwh = Math.max(
  0,
  Number(getSetting("energyKwh", 0)) || 0
);

const savedHistory = getTelemetryHistory(120);

energyHistory = savedHistory.map(row => ({
  time: new Date(row.timestamp).toLocaleTimeString(),
  power: row.power,
  energy: Number(row.energy_kwh.toFixed(6))
}));

console.log("[DATABASE] Energy restored:", energyKwh);
console.log("[DATABASE] History restored:", energyHistory.length);
console.log("[DATABASE] Automation restored:", automationEnabled);

function persistTelemetry(previous, current) {
  const deviceEvents = [];
  const securityEvents = [];

  try {
    db.exec("BEGIN IMMEDIATE");

    try {
      saveTelemetry(current, energyKwh);
      setSetting("energyKwh", energyKwh);

      if (previous) {
        for (const device of [
          "light", "fan", "bedroom", "door"
        ]) {
          if (previous[device] !== current[device]) {
            const state = current[device] ? "ON" : "OFF";

            saveDeviceEvent(
              device,
              state,
              "telemetry"
            );

            deviceEvents.push({
              device,
              state,
              timestamp: current.timestamp
            });
          }
        }

        if (previous.door !== current.door) {
          const event = {
            event_type: current.door
              ? "DOOR_UNLOCKED"
              : "DOOR_LOCKED",
            severity: current.door
              ? "warning"
              : "info",
            description: current.door
              ? "Smart entrance unlocked"
              : "Smart entrance locked",
            timestamp: current.timestamp
          };

          saveSecurityEvent(
            event.event_type,
            event.severity,
            event.description
          );

          securityEvents.push(event);
        }

        if (!previous.motion && current.motion) {
          const event = {
            event_type: "MOTION_DETECTED",
            severity: "info",
            description: "Virtual PIR sensor detected motion",
            timestamp: current.timestamp
          };

          saveSecurityEvent(
            event.event_type,
            event.severity,
            event.description
          );

          securityEvents.push(event);
        }
      }

      db.exec("COMMIT");

    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }

    databaseHealthy = true;
    databaseError = null;

    for (const event of deviceEvents) {
      io.emit("device-event", event);
    }

    for (const event of securityEvents) {
      io.emit("security-event", event);
      console.log("[SECURITY]", event.event_type);
    }

  } catch (error) {
    databaseHealthy = false;
    databaseError = error.message;
    console.error("[DATABASE]", error.message);
  }
}

const mqttClient = mqtt.connect(
  process.env.MQTT_BROKER,
  {
    clientId: "SmartHomeBackend-" + Math.random().toString(16).slice(2),
    reconnectPeriod: 3000,
    connectTimeout: 15000,
    clean: true
  }
);

function isOnline() {
  return brokerConnected &&
    lastSeen !== null &&
    Date.now() - lastSeen < 15000;
}

function getStatus() {
  return {
    brokerConnected,
    deviceOnline: isOnline(),
    baseTopic,
    lastSeen,
    telemetry,
    energyKwh,
    automationEnabled,
    temperatureThreshold,
    databaseConnected: databaseHealthy
  };
}

function broadcastStatus() {
  io.emit("status", getStatus());
}

mqttClient.on("connect", () => {
  brokerConnected = true;

  console.log("[MQTT] Broker connected");

  mqttClient.subscribe(baseTopic + "/telemetry", (err) => {
    if (err) {
      console.error("[MQTT] Subscription failed:", err.message);
      return;
    }

    console.log("[MQTT] Subscribed:", baseTopic + "/telemetry");
  });

  broadcastStatus();
});

mqttClient.on("offline", () => {
  brokerConnected = false;
  broadcastStatus();
});

mqttClient.on("close", () => {
  brokerConnected = false;
  broadcastStatus();
});

mqttClient.on("error", (err) => {
  console.error("[MQTT]", err.message);
});

function sendCommand(device, state) {
  if (!isOnline()) return false;

  mqttClient.publish(
    `${baseTopic}/cmd/${device}`,
    state,
    { qos: 0, retain: false }
  );

  console.log("[COMMAND]", device, state);
  return true;
}

mqttClient.on("message", (topic, message) => {
  if (topic !== baseTopic + "/telemetry") return;

  try {
    const data = JSON.parse(message.toString());

    if (!data || typeof data !== "object") return;

    if (!Number.isFinite(data.power) || data.power < 0) return;

    const now = Date.now();

    if (lastSeen && telemetry) {
      const elapsed = (now - lastSeen) / 3600000;

      if (elapsed > 0 && elapsed < 15 / 3600) {
        energyKwh += (telemetry.power / 1000) * elapsed;
      }
    }

    const previousTelemetry = telemetry;

    lastSeen = now;

    telemetry = {
      temperature: Number.isFinite(data.temperature)
        ? data.temperature : null,
      humidity: Number.isFinite(data.humidity)
        ? data.humidity : null,
      motion: data.motion === 1,
      light: data.light === 1,
      fan: data.fan === 1,
      bedroom: data.bedroom === 1,
      door: data.door === 1,
      power: data.power,
      timestamp: new Date(now).toISOString()
    };

    persistTelemetry(previousTelemetry, telemetry);

    energyHistory.push({
      time: new Date(now).toLocaleTimeString(),
      power: telemetry.power,
      energy: Number(energyKwh.toFixed(6))
    });

    if (energyHistory.length > 120) {
      energyHistory.shift();
    }

    console.log("[LIVE DATA]", JSON.stringify(telemetry));

    io.emit("telemetry", telemetry);
    io.emit("energy-history", energyHistory);

    if (
      automationEnabled &&
      telemetry.temperature !== null
    ) {
      if (
        telemetry.temperature >= temperatureThreshold &&
        !telemetry.fan
      ) {
        sendCommand("fan", "ON");
      }

      if (
        telemetry.temperature <= temperatureThreshold - 2 &&
        telemetry.fan
      ) {
        sendCommand("fan", "OFF");
      }
    }

    broadcastStatus();

  } catch (err) {
    console.error("[TELEMETRY]", err.message);
  }
});

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    service: "SmartHome Digital Twin",
    uptime: process.uptime(),
    ...getStatus()
  });
});

app.get("/api/telemetry", (req, res) => {
  res.json(getStatus());
});

app.get("/api/energy", (req, res) => {
  res.json({
    history: energyHistory,
    energyKwh,
    estimatedCost: energyKwh * 8,
    tariffPerKwh: 8,
    simulated: true
  });
});

app.post("/api/device/control", (req, res) => {
  const { device, state } = req.body;

  if (
    !["light", "fan", "bedroom", "door"].includes(device) ||
    !["ON", "OFF"].includes(state)
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid device or command"
    });
  }

  if (!sendCommand(device, state)) {
    return res.status(503).json({
      success: false,
      message: "ESP32 is offline"
    });
  }

  res.json({
    success: true,
    message: "Command sent; awaiting device telemetry",
    device,
    state
  });
});

app.post("/api/config/topic", (req, res) => {
  const { topic } = req.body;

  if (
    typeof topic !== "string" ||
    !/^smarthome\/twin\/[a-fA-F0-9]{1,8}$/.test(topic)
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid MQTT base topic"
    });
  }

  if (topic === baseTopic) {
    return res.json({
      success: true,
      baseTopic
    });
  }

  try {
    db.exec("BEGIN IMMEDIATE");

    try {
      setSetting("baseTopic", topic);

      setSetting("automation", {
        enabled: false,
        threshold: temperatureThreshold
      });

      saveAutomationEvent(
        false,
        temperatureThreshold
      );

      db.exec("COMMIT");

    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }

  } catch (error) {
    databaseHealthy = false;
    databaseError = error.message;

    return res.status(503).json({
      success: false,
      message: "Unable to persist topic configuration"
    });
  }

  if (mqttClient.connected) {
    mqttClient.unsubscribe(baseTopic + "/telemetry");
  }

  baseTopic = topic;
  telemetry = null;
  lastSeen = null;
  automationEnabled = false;

  // Historical energy belongs to this installation.
  // Preserve accumulated consumption across topic changes.

  if (mqttClient.connected) {
    mqttClient.subscribe(baseTopic + "/telemetry");
  }

  broadcastStatus();

  res.json({
    success: true,
    baseTopic
  });
});

app.post("/api/automation", (req, res) => {
  const { enabled, threshold } = req.body;

  if (
    typeof enabled !== "boolean" ||
    !Number.isFinite(threshold) ||
    threshold < 15 ||
    threshold > 45
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid automation configuration"
    });
  }

  try {
    db.exec("BEGIN IMMEDIATE");

    try {
      setSetting("automation", {
        enabled,
        threshold
      });

      saveAutomationEvent(enabled, threshold);

      db.exec("COMMIT");

    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }

  } catch (error) {
    databaseHealthy = false;
    databaseError = error.message;

    return res.status(503).json({
      success: false,
      message: "Unable to persist automation settings"
    });
  }

  automationEnabled = enabled;
  temperatureThreshold = threshold;

  broadcastStatus();

  res.json({
    success: true,
    automationEnabled,
    temperatureThreshold
  });
});

function databaseResponse(res, callback) {
  try {
    res.json({
      success: true,
      ...callback()
    });
  } catch (error) {
    console.error("[DATABASE API]", error.message);

    res.status(503).json({
      success: false,
      message: "Database query unavailable"
    });
  }
}

app.get("/api/database/status", (req, res) => {
  databaseResponse(res, () => ({
    connected: databaseHealthy,
    lastError: databaseError,
    tables: getDatabaseStats(),
    storage: "SQLite",
    persistent: true
  }));
});

app.get("/api/history/telemetry", (req, res) => {
  databaseResponse(res, () => ({
    records: getTelemetryHistory(
      req.query.limit || 120
    )
  }));
});

app.get("/api/history/devices", (req, res) => {
  databaseResponse(res, () => ({
    records: getDeviceEvents(
      req.query.limit || 100
    )
  }));
});

app.get("/api/history/automation", (req, res) => {
  databaseResponse(res, () => ({
    records: getAutomationEvents(
      req.query.limit || 100
    )
  }));
});

app.get("/api/security/events", (req, res) => {
  databaseResponse(res, () => ({
    records: getSecurityEvents(
      req.query.limit || 100
    )
  }));
});

app.get("/api/security/status", (req, res) => {
  databaseResponse(res, () => ({
    deviceOnline: isOnline(),
    doorLocked: isOnline() && telemetry
      ? !telemetry.door
      : null,
    motionDetected: isOnline() && telemetry
      ? telemetry.motion
      : null,
    lastSeen,
    simulated: true,
    recentEvents: getSecurityEvents(10)
  }));
});

app.get("/api/weather", async (req, res) => {
  try {
    const city = String(req.query.city || "Dadri").slice(0, 80);

    const geo = await axios.get(
      "https://geocoding-api.open-meteo.com/v1/search",
      {
        params: {
          name: city,
          count: 1,
          language: "en",
          format: "json"
        },
        timeout: 10000
      }
    );

    const location = geo.data.results?.[0];

    if (!location) {
      return res.status(404).json({
        success: false,
        message: "City not found"
      });
    }

    const weather = await axios.get(
      "https://api.open-meteo.com/v1/forecast",
      {
        params: {
          latitude: location.latitude,
          longitude: location.longitude,
          current: "temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,is_day",
          daily: "sunrise,sunset",
          timezone: "auto",
          forecast_days: 1
        },
        timeout: 10000
      }
    );

    res.json({
      success: true,
      location: location.name,
      country: location.country,
      ...weather.data
    });

  } catch (err) {
    res.status(502).json({
      success: false,
      message: "Weather service unavailable"
    });
  }
});

io.on("connection", (socket) => {
  console.log("[SOCKET] Dashboard connected");

  socket.emit("status", getStatus());
  socket.emit("energy-history", energyHistory);

  if (telemetry) {
    socket.emit("telemetry", telemetry);
  }
});

setInterval(broadcastStatus, 3000);

server.listen(
  Number(process.env.PORT || 5000),
  "127.0.0.1",
  () => {
    console.log("=====================================");
    console.log("SMART HOME DIGITAL TWIN BACKEND");
    console.log("=====================================");
    console.log("Server: http://localhost:5000");
    console.log("MQTT Topic:", baseTopic);
    console.log("Real-time Socket.IO: ENABLED");
    console.log("Weather API: ENABLED");
    console.log("Energy Monitoring: ENABLED");
    console.log("Smart Automation: ENABLED");
    console.log("SQLite Persistence: ENABLED");
    console.log("Security Monitoring: ENABLED");
    console.log("Historical Analytics: ENABLED");
    console.log("=====================================");
  }
);

