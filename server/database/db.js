import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dataDirectory = fileURLToPath(
  new URL("../data/", import.meta.url)
);

mkdirSync(dataDirectory, { recursive: true });

const databasePath = process.env.SMARTHOME_DB_PATH
  || fileURLToPath(
    new URL("../data/smarthome.sqlite", import.meta.url)
  );

export const db = new DatabaseSync(databasePath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS telemetry (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    temperature REAL,
    humidity REAL,
    motion INTEGER NOT NULL DEFAULT 0,
    light INTEGER NOT NULL DEFAULT 0,
    fan INTEGER NOT NULL DEFAULT 0,
    bedroom INTEGER NOT NULL DEFAULT 0,
    door INTEGER NOT NULL DEFAULT 0,
    power REAL NOT NULL DEFAULT 0,
    energy_kwh REAL NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS device_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    device TEXT NOT NULL,
    state TEXT NOT NULL,
    source TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS security_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    event_type TEXT NOT NULL,
    severity TEXT NOT NULL,
    description TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS automation_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    enabled INTEGER NOT NULL,
    threshold REAL NOT NULL
  );

  CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_telemetry_time
    ON telemetry(timestamp);

  CREATE INDEX IF NOT EXISTS idx_device_events_time
    ON device_events(timestamp);

  CREATE INDEX IF NOT EXISTS idx_security_events_time
    ON security_events(timestamp);

  CREATE INDEX IF NOT EXISTS idx_automation_events_time
    ON automation_events(timestamp);
`);

export function saveTelemetry(t, energyKwh = 0) {
  return db.prepare(`
    INSERT INTO telemetry (
      timestamp, temperature, humidity,
      motion, light, fan, bedroom, door,
      power, energy_kwh
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    t.timestamp || new Date().toISOString(),
    t.temperature ?? null,
    t.humidity ?? null,
    Number(Boolean(t.motion)),
    Number(Boolean(t.light)),
    Number(Boolean(t.fan)),
    Number(Boolean(t.bedroom)),
    Number(Boolean(t.door)),
    Number(t.power || 0),
    Number(energyKwh || 0)
  );
}

export function saveDeviceEvent(
  device, state, source = "telemetry"
) {
  return db.prepare(`
    INSERT INTO device_events
    (timestamp, device, state, source)
    VALUES (?, ?, ?, ?)
  `).run(
    new Date().toISOString(),
    device,
    state,
    source
  );
}

export function saveSecurityEvent(
  type, severity, description
) {
  return db.prepare(`
    INSERT INTO security_events
    (timestamp, event_type, severity, description)
    VALUES (?, ?, ?, ?)
  `).run(
    new Date().toISOString(),
    type,
    severity,
    description
  );
}

export function saveAutomationEvent(
  enabled, threshold
) {
  return db.prepare(`
    INSERT INTO automation_events
    (timestamp, enabled, threshold)
    VALUES (?, ?, ?)
  `).run(
    new Date().toISOString(),
    Number(Boolean(enabled)),
    Number(threshold)
  );
}

function safeLimit(limit) {
  return Math.max(
    1,
    Math.min(10000, Math.trunc(Number(limit) || 100))
  );
}

export function getTelemetryHistory(limit = 120) {
  return db.prepare(`
    SELECT * FROM telemetry
    ORDER BY id DESC LIMIT ?
  `).all(safeLimit(limit)).reverse();
}

export function getDeviceEvents(limit = 100) {
  return db.prepare(`
    SELECT * FROM device_events
    ORDER BY id DESC LIMIT ?
  `).all(safeLimit(limit));
}

export function getSecurityEvents(limit = 100) {
  return db.prepare(`
    SELECT * FROM security_events
    ORDER BY id DESC LIMIT ?
  `).all(safeLimit(limit));
}

export function getAutomationEvents(limit = 100) {
  return db.prepare(`
    SELECT * FROM automation_events
    ORDER BY id DESC LIMIT ?
  `).all(safeLimit(limit));
}

export function setSetting(key, value) {
  db.prepare(`
    INSERT INTO system_settings (key, value)
    VALUES (?, ?)
    ON CONFLICT(key)
    DO UPDATE SET value = excluded.value
  `).run(key, JSON.stringify(value));
}

export function getSetting(key, fallback = null) {
  const row = db.prepare(`
    SELECT value FROM system_settings
    WHERE key = ?
  `).get(key);

  return row ? JSON.parse(row.value) : fallback;
}

export function getDatabaseStats() {
  const tables = [
    "telemetry",
    "device_events",
    "security_events",
    "automation_events",
    "system_settings"
  ];

  return Object.fromEntries(
    tables.map(table => [
      table,
      db.prepare(
        `SELECT COUNT(*) AS count FROM ${table}`
      ).get().count
    ])
  );
}

export default db;
