export const DEMO_MODE =
  import.meta.env.VITE_IOT_MODE === "browser";

const KEY = "smarthome-browser-demo-v1";
const started = Date.now();
const listeners = new Map();

let saved = {};

if (DEMO_MODE) {
  try {
    saved = JSON.parse(localStorage.getItem(KEY) || "{}") || {};
  } catch {}
}

const state = {
  temperature: 28,
  humidity: 45,
  motion: false,
  light: false,
  fan: false,
  bedroom: false,
  door: false,
  power: 0,
  ...saved.state,
  timestamp: new Date().toISOString()
};

let energy = Number(saved.energy || 0);
let enabled = Boolean(saved.enabled);
let threshold = Number(saved.threshold || 30);
let records = saved.records || [];
let devices = saved.devices || [];
let security = saved.security || [];
let automation = saved.automation || [];
let sequence = Number(saved.sequence || 0);
let lastTick = Date.now();
let storageAvailable = true;

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      state, energy, enabled, threshold,
      records, devices, security, automation, sequence
    }));
    storageAvailable = true;
  } catch {
    storageAvailable = false;
  }
}

function emit(event, data) {
  for (const callback of listeners.get(event) || []) {
    callback(data);
  }
}

function timestamp() {
  return new Date().toISOString();
}

function append(list, data, limit = 500) {
  list.push({
    id: ++sequence,
    timestamp: timestamp(),
    ...data
  });

  if (list.length > limit) {
    list.splice(0, list.length - limit);
  }
}

function tables() {
  return {
    telemetry: records.length,
    device_events: devices.length,
    security_events: security.length,
    automation_events: automation.length,
    system_settings: 2
  };
}

function status() {
  return {
    success: true,
    service: "SmartHome Browser Demo",
    uptime: (Date.now() - started) / 1000,
    deviceOnline: true,
    brokerConnected: false,
    databaseConnected: false,
    browserStorageAvailable: storageAvailable,
    baseTopic: "Browser simulation",
    lastSeen: Date.parse(state.timestamp),
    telemetry: { ...state },
    energyKwh: energy,
    automationEnabled: enabled,
    temperatureThreshold: threshold,
    simulated: true
  };
}

function history() {
  return records.slice(-120).map(row => ({
    time: row.timestamp,
    power: row.power,
    energy: row.energy_kwh
  }));
}

function accumulateEnergy() {
  const now = Date.now();
  const elapsed = Math.min(15000, now - lastTick);

  energy += state.power * elapsed / 3600000000;
  lastTick = now;
}

function securityEvent(type, severity, description) {
  append(security, {
    event_type: type,
    severity,
    description
  });

  emit("security-event", security.at(-1));
}

function changeDevice(device, value, source = "browser") {
  if (state[device] === value) return;

  accumulateEnergy();
  state[device] = value;

  append(devices, {
    device,
    state: value ? "ON" : "OFF",
    source
  });

  emit("device-event", devices.at(-1));

  if (device === "door") {
    securityEvent(
      value ? "DOOR_UNLOCKED" : "DOOR_LOCKED",
      value ? "warning" : "info",
      value ? "Virtual entrance unlocked" : "Virtual entrance locked"
    );
  }
}

function applyAutomation() {
  if (!enabled) return;

  if (state.temperature >= threshold) {
    changeDevice("fan", true, "automation");
  } else if (state.temperature <= threshold - 2) {
    changeDevice("fan", false, "automation");
  }
}

function publish() {
  accumulateEnergy();

  state.power =
    Number(state.light) * 15 +
    Number(state.fan) * 75 +
    Number(state.bedroom) * 12;

  state.timestamp = timestamp();

  append(records, {
    ...state,
    energy_kwh: energy
  });

  persist();

  emit("telemetry", { ...state });
  emit("status", status());
  emit("energy-history", history());
}

function tick() {
  accumulateEnergy();

  const target = state.fan ? 25 : 31;

  state.temperature = Number(
    (state.temperature +
      (target - state.temperature) * 0.025).toFixed(2)
  );

  state.humidity = Number(
    Math.max(35, Math.min(65,
      state.humidity + (Math.random() - 0.5) * 0.3
    )).toFixed(2)
  );

  const previousMotion = state.motion;
  state.motion = Math.random() < 0.15;

  if (state.motion && !previousMotion) {
    securityEvent(
      "MOTION_DETECTED",
      "info",
      "Simulated motion sensor activated"
    );
  }

  applyAutomation();
  publish();
}

export const demoSocket = {
  connected: false,

  on(event, callback) {
    if (!listeners.has(event)) {
      listeners.set(event, new Set());
    }

    listeners.get(event).add(callback);
    return this;
  },

  off(event, callback) {
    listeners.get(event)?.delete(callback);
    return this;
  },

  connect() {
    this.connected = true;
    emit("connect");
    emit("status", status());
    emit("telemetry", { ...state });
    emit("energy-history", history());
    return this;
  },

  disconnect() {
    this.connected = false;
    emit("disconnect");
    return this;
  }
};

async function weather(city) {
  const search = await fetch(
    "https://geocoding-api.open-meteo.com/v1/search?count=1&name=" +
    encodeURIComponent(city)
  );

  if (!search.ok) throw new Error("Geocoding unavailable");

  const geo = await search.json();
  const location = geo.results?.[0];

  if (!location) throw new Error("City not found");

  const response = await fetch(
    "https://api.open-meteo.com/v1/forecast?" +
    new URLSearchParams({
      latitude: location.latitude,
      longitude: location.longitude,
      current: "temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,is_day",
      timezone: "auto"
    })
  );

  if (!response.ok) throw new Error("Weather unavailable");

  return {
    success: true,
    location: location.name,
    country: location.country,
    ...await response.json()
  };
}

export const demoApi = {
  async get(path, config = {}) {
    const url = new URL(path, "https://demo.local");
    const route = url.pathname;

    const limit = Math.max(1, Math.min(
      500, Number(url.searchParams.get("limit")) || 100
    ));

    let data;

    switch (route) {
      case "/health":
      case "/telemetry":
        data = status();
        break;

      case "/energy":
        data = {
          success: true,
          history: history(),
          energyKwh: energy,
          estimatedCost: energy * 8,
          tariffPerKwh: 8,
          simulated: true
        };
        break;

      case "/database/status":
        data = {
          success: true,
          connected: false,
          storage: "Browser localStorage",
          persistent: storageAvailable,
          tables: tables()
        };
        break;

      case "/history/telemetry":
        data = { success: true, records: records.slice(-limit) };
        break;

      case "/history/devices":
        data = { success: true, records: devices.slice(-limit).reverse() };
        break;

      case "/history/automation":
        data = { success: true, records: automation.slice(-limit).reverse() };
        break;

      case "/security/events":
        data = { success: true, records: security.slice(-limit).reverse() };
        break;

      case "/security/status":
        data = {
          success: true,
          deviceOnline: true,
          doorLocked: !state.door,
          motionDetected: state.motion,
          simulated: true,
          recentEvents: security.slice(-10).reverse()
        };
        break;

      case "/weather":
        data = await weather(config.params?.city || "Dadri");
        break;

      default:
        throw new Error("Unsupported demo endpoint: " + route);
    }

    return { data };
  },

  async post(path, body = {}) {
    if (path === "/device/control") {
      if (!["light", "fan", "bedroom", "door"].includes(body.device)) {
        throw new Error("Invalid device");
      }

      if (!["ON", "OFF"].includes(body.state)) {
        throw new Error("Invalid state");
      }

      changeDevice(body.device, body.state === "ON");
      publish();

    } else if (path === "/automation") {
      const value = Number(body.threshold);

      if (!Number.isFinite(value) || value < 15 || value > 45) {
        throw new Error("Invalid threshold");
      }

      enabled = Boolean(body.enabled);
      threshold = value;

      append(automation, {
        enabled: Number(enabled),
        threshold
      });

      applyAutomation();
      publish();

    } else {
      throw new Error("Unsupported demo command");
    }

    return { data: { success: true, simulated: true } };
  }
};

if (DEMO_MODE) {
  publish();
  setInterval(tick, 3000);
}
