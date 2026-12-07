import assert from "node:assert/strict";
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
} from "../database/db.js";

let passed = 0;

function test(name, callback) {
  callback();
  passed++;
  console.log(`${name}: PASS`);
}

try {

  test("Database initialization", () => {
    assert.equal(
      Object.keys(getDatabaseStats()).length, 5
    );
  });

  test("Telemetry persistence", () => {
    saveTelemetry({
      temperature: 28.5,
      humidity: 45,
      motion: true,
      light: true,
      fan: false,
      bedroom: false,
      door: false,
      power: 15
    }, 0.001);

    const row = getTelemetryHistory(1)[0];

    assert.equal(row.temperature, 28.5);
    assert.equal(row.power, 15);
    assert.equal(row.energy_kwh, 0.001);
  });

  test("Device event logging", () => {
    saveDeviceEvent("light", "ON", "test");
    assert.equal(getDeviceEvents(1)[0].device, "light");
  });

  test("Security event logging", () => {
    saveSecurityEvent(
      "DOOR_UNLOCKED",
      "info",
      "Test door unlocked"
    );

    assert.equal(
      getSecurityEvents(1)[0].event_type,
      "DOOR_UNLOCKED"
    );
  });

  test("Automation event logging", () => {
    saveAutomationEvent(true, 30);

    assert.equal(
      getAutomationEvents(1)[0].threshold,
      30
    );
  });

  test("Settings persistence", () => {
    setSetting("automation", {
      enabled: true,
      threshold: 30
    });

    assert.equal(
      getSetting("automation").threshold,
      30
    );
  });

  test("Settings update", () => {
    setSetting("automation", {
      enabled: false,
      threshold: 32
    });

    assert.equal(
      getSetting("automation").threshold,
      32
    );
  });

  test("Database integrity", () => {
    const result = db.prepare(
      "PRAGMA integrity_check"
    ).get();

    assert.equal(result.integrity_check, "ok");
  });

  console.log("\nTests Passed:", `${passed}/8`);

} finally {
  db.close();
}
