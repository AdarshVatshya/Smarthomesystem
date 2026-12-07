import { DEMO_MODE } from "../../services/browserDemo.js";
import { useEffect, useState } from "react";
import {
  ShieldCheck, Lock, Unlock, Activity, Database,
  Zap, Download, BrainCircuit, History, RefreshCw,
  Thermometer, AlertTriangle
} from "lucide-react";

import {
  ResponsiveContainer, AreaChart, Area,
  XAxis, YAxis, Tooltip, CartesianGrid
} from "recharts";

import api from "../../services/api.js";
import socket from "../../services/socket.js";

function dateLabel(value) {
  return value ? new Date(value).toLocaleString() : "--";
}

function Stat({ icon: Icon, label, value, color = "#22d3ee" }) {
  return (
    <div className="advanced-stat">
      <Icon size={22} color={color} />
      <span>{label}</span>
      <strong style={{ color }}>{value}</strong>
    </div>
  );
}

export default function AdvancedDashboard() {
  const [health, setHealth] = useState(null);
  const [database, setDatabase] = useState(null);
  const [security, setSecurity] = useState([]);
  const [devices, setDevices] = useState([]);
  const [automation, setAutomation] = useState([]);
  const [records, setRecords] = useState([]);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      const responses = await Promise.all([
        api.get("/health"),
        api.get("/database/status"),
        api.get("/security/events?limit=50"),
        api.get("/history/devices?limit=50"),
        api.get("/history/automation?limit=30"),
        api.get("/history/telemetry?limit=500")
      ]);

      setHealth(responses[0].data);
      setDatabase(responses[1].data);
      setSecurity(responses[2].data.records || []);
      setDevices(responses[3].data.records || []);
      setAutomation(responses[4].data.records || []);
      setRecords(responses[5].data.records || []);
      setError("");
    } catch {
      setError("Historical data unavailable. Check backend connectivity.");
    }
  }

  useEffect(() => {
    refresh();

    const timer = setInterval(refresh, 5000);

    socket.on("security-event", refresh);
    socket.on("device-event", refresh);

    return () => {
      clearInterval(timer);
      socket.off("security-event", refresh);
      socket.off("device-event", refresh);
    };
  }, []);

  const online = Boolean(health?.deviceOnline && !error);
  const t = online ? health?.telemetry || {} : {};
  const energy = Number(health?.energyKwh || 0);

  const peak = records.length
    ? Math.max(...records.map(r => Number(r.power || 0)))
    : 0;

  const average = records.length
    ? records.reduce((sum, r) => sum + Number(r.power || 0), 0) / records.length
    : 0;

  const monthlyProjection = average * 24 * 30 / 1000;

  const events = [
    ...security.map(r => ({
      ...r,
      category: "security",
      title: r.event_type.replaceAll("_", " "),
      detail: r.description
    })),
    ...devices.map(r => ({
      ...r,
      category: "device",
      title: `${r.device.toUpperCase()} - ${r.state}`,
      detail: "Confirmed appliance state change"
    })),
    ...automation.map(r => ({
      ...r,
      category: "automation",
      title: r.enabled ? "Automation enabled" : "Automation disabled",
      detail: `Temperature threshold: ${r.threshold} C`
    }))
  ].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  const visibleEvents = events.filter(
    e => filter === "all" || e.category === filter
  ).slice(0, 30);

  const insights = [];

  if (!online) {
    insights.push("Live device unavailable. Check the virtual ESP32 and MQTT broker.");
  } else {
    if (t.light && t.bedroom) {
      insights.push("Both lights are active. Switch off unused room lighting.");
    }

    if (t.fan && t.temperature < 26) {
      insights.push("Indoor temperature is below 26 C. Review whether cooling is still needed.");
    }

    if (t.temperature >= 30 && !health.automationEnabled) {
      insights.push("Indoor temperature is elevated. Consider automatic cooling.");
    }

    if (t.door) {
      insights.push("The simulated entrance is unlocked. Lock it when access is no longer required.");
    }

    if (t.motion) {
      insights.push("Virtual motion sensor is active. Review the security timeline.");
    }

    if (!insights.length) {
      insights.push("No immediate optimization opportunity detected in the latest reading.");
    }
  }

  async function toggleDoor() {
    if (!online || busy) return;

    setBusy(true);

    try {
      const desired = !t.door;

      await api.post("/device/control", {
        device: "door",
        state: desired ? "ON" : "OFF"
      });

      let confirmed = false;

      for (let i = 0; i < 12; i++) {
        await new Promise(resolve => setTimeout(resolve, 500));

        const response = await api.get("/health");

        if (
          response.data.deviceOnline &&
          response.data.telemetry?.door === desired
        ) {
          confirmed = true;
          break;
        }
      }

      await refresh();

      if (!confirmed) {
        setError("Door command sent, but state confirmation timed out.");
      }
    } catch {
      setError("Door command failed. Check device connectivity.");
    } finally {
      setBusy(false);
    }
  }

  function exportCSV() {
    const columns = [
      "timestamp", "temperature", "humidity",
      "motion", "light", "fan", "bedroom",
      "door", "power", "energy_kwh"
    ];

    const lines = [
      columns.join(","),
      ...records.map(row =>
        columns.map(key => row[key] ?? "").join(",")
      )
    ];

    const blob = new Blob(
      [lines.join("\n")],
      { type: "text/csv;charset=utf-8" }
    );

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = "smarthome-telemetry.csv";
    anchor.click();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const chartData = records.map(row => ({
    time: new Date(row.timestamp).toLocaleTimeString(),
    temperature: row.temperature,
    humidity: row.humidity,
    power: row.power
  }));

  return (
    <div className="advanced-dashboard">

      {error && (
        <div className="notice">
          <AlertTriangle size={18} />
          {error}
        </div>
      )}

      <section id="security" className="panel section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">SECURITY OPERATIONS</span>
            <h2>Home Security Center</h2>
            <p>Virtual entrance and motion monitoring</p>
          </div>
          <ShieldCheck color="#34d399" size={30} />
        </div>

        <div className="advanced-grid">
          <Stat
            icon={t.door ? Unlock : Lock}
            label="Smart entrance"
            value={!online ? "Unknown" : t.door ? "Unlocked" : "Locked"}
            color={!online ? "#94a3b8" : t.door ? "#f59e0b" : "#34d399"}
          />

          <Stat
            icon={Activity}
            label="Motion sensor"
            value={!online ? "Unknown" : t.motion ? "Detected" : "Clear"}
            color={t.motion ? "#f59e0b" : "#22d3ee"}
          />

          <Stat
            icon={Database}
            label="Security records"
            value={database?.tables?.security_events ?? "--"}
          />

          <Stat
            icon={ShieldCheck}
            label="Monitoring"
            value={online ? "Active" : "Offline"}
            color={online ? "#34d399" : "#94a3b8"}
          />
        </div>

        <div className="advanced-actions">
          <button
            className="primary-button"
            disabled={!online || busy}
            onClick={toggleDoor}
          >
            {busy ? "Confirming..." : t.door ? "Lock entrance" : "Unlock entrance"}
          </button>

          <button className="secondary-button" onClick={refresh}>
            <RefreshCw size={15} /> Refresh
          </button>
        </div>

        <p className="muted">
          Simulated security monitoring. Not a physical alarm system.
        </p>
      </section>

      <section id="historical" className="panel section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">PERSISTENT ANALYTICS</span>
            <h2>Energy Intelligence</h2>
            <p>{DEMO_MODE ? "Browser-stored historical consumption" : "SQLite-backed historical consumption"}</p>
          </div>
          <Zap color="#facc15" size={28} />
        </div>

        <div className="advanced-grid">
          <Stat icon={Zap} label="Peak sampled demand"
            value={`${peak.toFixed(0)} W`} />

          <Stat icon={Activity} label="Sample average"
            value={`${average.toFixed(1)} W`} />

          <Stat icon={Database} label="Stored energy"
            value={`${energy.toFixed(5)} kWh`} />

          <Stat icon={History} label="Estimated total cost"
            value={`Rs. ${(energy * 8).toFixed(3)}`}
            color="#34d399" />
        </div>

        <div className="projection-panel">
          <div>
            <span>Illustrative monthly consumption</span>
            <strong>{monthlyProjection.toFixed(2)} kWh</strong>
          </div>
          <div>
            <span>Illustrative monthly cost</span>
            <strong>Rs. {(monthlyProjection * 8).toFixed(2)}</strong>
          </div>
        </div>

        <p className="muted">
          Projection assumes the sampled average demand continues
          24 hours a day for 30 days at Rs. 8/kWh.
          It is not a measured monthly electricity bill.
        </p>

        <h3 className="advanced-chart-title">
          Historical indoor temperature and humidity
        </h3>

        <div className="advanced-chart">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <CartesianGrid stroke="#243247" vertical={false} />
              <XAxis dataKey="time" hide />
              <YAxis yAxisId="temp" unit=" C" stroke="#94a3b8" fontSize={11} />
              <YAxis yAxisId="humidity" orientation="right" unit="%" stroke="#94a3b8" fontSize={11} />
              <Tooltip contentStyle={{
                background: "#101827",
                border: "1px solid #334155"
              }} />
              <Area yAxisId="temp" dataKey="temperature"
                stroke="#f59e0b" fill="#f59e0b"
                fillOpacity={0.08} isAnimationActive={false} />
              <Area yAxisId="humidity" dataKey="humidity"
                stroke="#22d3ee" fill="#22d3ee"
                fillOpacity={0.08} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="advanced-actions">
          <button
            className="secondary-button"
            onClick={exportCSV}
            disabled={!records.length}
          >
            <Download size={16} /> Export telemetry CSV
          </button>
          <span className="muted">
            {records.length} recent samples loaded
          </span>
        </div>
      </section>

      <section id="intelligence" className="panel section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">DECISION SUPPORT</span>
            <h2>Intelligent Recommendations</h2>
            <p>Explainable rule-based analysis</p>
          </div>
          <BrainCircuit color="#a78bfa" size={30} />
        </div>

        {insights.map((text, i) => (
          <div className="insight" key={i}>
            <BrainCircuit size={20} />
            <p>{text}</p>
          </div>
        ))}

        <p className="muted advanced-note">
          Recommendations use live sensor values and appliance
          states. No trained machine learning model is used.
        </p>
      </section>

      <section id="activity" className="panel section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">SYSTEM AUDIT</span>
            <h2>Live Activity Timeline</h2>
            <p>Persistent security, device and automation events</p>
          </div>
          <History color="#22d3ee" size={28} />
        </div>

        <div className="event-filters">
          {["all", "security", "device", "automation"].map(item => (
            <button
              key={item}
              className={filter === item ? "active" : ""}
              onClick={() => setFilter(item)}
            >
              {item}
            </button>
          ))}
        </div>

        <div className="event-list">
          {visibleEvents.length === 0 && (
            <p className="muted">No matching activity recorded.</p>
          )}

          {visibleEvents.map(event => (
            <div className="event-row"
              key={`${event.category}-${event.id}`}>
              <div className={`event-icon ${event.category}`}>
                {event.category === "security"
                  ? <ShieldCheck size={19} />
                  : event.category === "device"
                    ? <Zap size={19} />
                    : <Thermometer size={19} />}
              </div>

              <div className="event-content">
                <strong>{event.title}</strong>
                <p>{event.detail}</p>
              </div>

              <time>{dateLabel(event.timestamp)}</time>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

