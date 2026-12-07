import { DEMO_MODE } from "./services/browserDemo.js";
import AdvancedDashboard from "./components/advanced/AdvancedDashboard.jsx";
import SmartHouse from "./components/digital-twin/SmartHouse.jsx";
import { useEffect, useState } from "react";
import {
  House, LayoutDashboard, Box, Lightbulb, Fan,
  Lock, Unlock, Zap, Thermometer, Droplets,
  Wifi, WifiOff, Activity, CloudSun, Settings,
  Workflow, ShieldCheck, Menu, X, Cpu, Leaf,
  ArrowUpRight, RefreshCw
} from "lucide-react";

import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer
} from "recharts";

import {
  getHealth, getEnergy, getWeather,
  controlDevice, configureAutomation
} from "./services/api.js";

import socket from "./services/socket.js";
import "./App.css";

const devices = [
  { id: "light", name: "Living Room Light", room: "Living Room", watts: 15, icon: Lightbulb },
  { id: "fan", name: "Ceiling Fan", room: "Living Room", watts: 75, icon: Fan },
  { id: "bedroom", name: "Bedroom Light", room: "Bedroom", watts: 12, icon: Lightbulb },
  { id: "door", name: "Smart Door Lock", room: "Entrance", watts: 0, icon: Lock }
];

const navigation = [
  { name: "Overview", icon: LayoutDashboard, target: "overview" },
  { name: "Digital Twin", icon: Box, target: "digital-twin" },
  { name: "Devices", icon: Lightbulb, target: "devices" },
  { name: "Energy Analytics", icon: Zap, target: "energy" },
  { name: "Automation", icon: Workflow, target: "automation" },
  { name: "Weather", icon: CloudSun, target: "weather" },
  { name: "System Settings", icon: Settings, target: "settings" }
];

function Metric({ icon: Icon, label, value, detail, color }) {
  return (
    <div className="panel metric">
      <div className="metric-icon" style={{ color }}>
        <Icon size={22} />
      </div>
      <span className="muted">{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}

function App() {
  const [status, setStatus] = useState({});
  const [telemetry, setTelemetry] = useState(null);
  const [history, setHistory] = useState([]);
  const [weather, setWeather] = useState(null);
  const [weatherError, setWeatherError] = useState("");
  const [city, setCity] = useState("Dadri");
  const [socketOnline, setSocketOnline] = useState(false);
  const [active, setActive] = useState("Overview");
  const [pending, setPending] = useState({});
  const [message, setMessage] = useState("");
  const [threshold, setThreshold] = useState(30);
  const [automationBusy, setAutomationBusy] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [clock, setClock] = useState(new Date());

  const online = Boolean(
    status.deviceOnline && socketOnline
  );

  const t = telemetry || {};

  const activeDevices = devices.filter(
    device => t[device.id]
  ).length;

  const power = t.power ?? 0;
  const energy = status.energyKwh ?? 0;

  const format = (value, digits = 1) =>
    value == null ? "--" : Number(value).toFixed(digits);

  async function loadWeather(location = city) {
    setWeatherError("");
    try {
      const result = await getWeather(location);
      setWeather(result);
    } catch {
      setWeatherError("Weather service unavailable.");
    }
  }

  useEffect(() => {
    let mounted = true;

    const onStatus = data => {
      if (!mounted) return;
      setStatus(data);
      if (data.telemetry) {
        setTelemetry(data.telemetry);
      }
    };

    const onTelemetry = data => {
      if (mounted) setTelemetry(data);
    };

    const onHistory = data => {
      if (mounted) {
        setHistory(Array.isArray(data) ? data : []);
      }
    };

    const onConnect = () => {
      if (mounted) setSocketOnline(true);
    };

    const onDisconnect = () => {
      if (mounted) setSocketOnline(false);
    };

    socket.on("status", onStatus);
    socket.on("telemetry", onTelemetry);
    socket.on("energy-history", onHistory);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);

    socket.connect();
    setSocketOnline(socket.connected);

    getHealth().then(data => {
      if (mounted) {
        onStatus(data);
        setThreshold(data.temperatureThreshold ?? 30);
      }
    }).catch(() => {});

    getEnergy().then(data => {
      if (mounted) onHistory(data.history);
    }).catch(() => {});

    loadWeather("Dadri");

    const clockTimer = setInterval(
      () => setClock(new Date()), 1000
    );

    return () => {
      mounted = false;
      clearInterval(clockTimer);
      socket.off("status", onStatus);
      socket.off("telemetry", onTelemetry);
      socket.off("energy-history", onHistory);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.disconnect();
    };
  }, []);

  function navigate(item) {
    setActive(item.name);
    setMobileMenu(false);

    document.getElementById(item.target)
      ?.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
  }

  async function toggleDevice(id) {
    if (!online || pending[id]) return;

    const expected = !Boolean(t[id]);

    setPending(previous => ({
      ...previous, [id]: true
    }));

    try {
      await controlDevice(
        id, expected ? "ON" : "OFF"
      );

      let confirmed = false;

      for (let attempt = 0; attempt < 12; attempt++) {
        await new Promise(
          resolve => setTimeout(resolve, 500)
        );

        const result = await getHealth();

        setStatus(result);

        if (result.telemetry) {
          setTelemetry(result.telemetry);
        }

        if (
          result.deviceOnline &&
          result.telemetry?.[id] === expected
        ) {
          confirmed = true;
          break;
        }
      }

      setMessage(
        confirmed
          ? `${id}: state confirmed by IoT engine`
          : `${id}: command confirmation timed out`
      );

    } catch (error) {
      setMessage(
        error.response?.data?.message ||
        "Device command failed"
      );
    } finally {
      setPending(previous => ({
        ...previous, [id]: false
      }));
    }
  }

  async function saveAutomation(enabled) {
    setAutomationBusy(true);

    try {
      await configureAutomation(
        enabled, Number(threshold)
      );

      const result = await getHealth();
      setStatus(result);

      setMessage("Automation configuration saved");
    } catch {
      setMessage("Automation update failed");
    } finally {
      setAutomationBusy(false);
    }
  }

  return (
    <div className="app-shell">

      {mobileMenu && (
        <div className="overlay"
          onClick={() => setMobileMenu(false)} />
      )}

      <aside className={`sidebar ${mobileMenu ? "open" : ""}`}>

        <div className="brand">
          <div className="brand-icon">
            <House size={26} />
          </div>
          <div>
            <h2>SmartHome</h2>
            <span>DIGITAL TWIN</span>
          </div>
        </div>

        <div className="nav-label">WORKSPACE</div>

        <nav>
          {navigation.map(item => (
            <button
              key={item.name}
              className={`nav-item ${active === item.name ? "selected" : ""}`}
              onClick={() => navigate(item)}
            >
              <item.icon size={19} />
              {item.name}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="system-mini">
            <Cpu size={20} />
            <div>
              <b>Virtual IoT Engine</b>
              <small>{DEMO_MODE ? "Public browser demo" : "Local MQTT mode"}</small>
            </div>
          </div>
          <small>SmartHome Digital Twin v1.0</small>
        </div>

      </aside>

      <main className="main">{DEMO_MODE && <div className="notice">PUBLIC DEMO: Browser-based IoT simulation. No physical devices or MQTT server connected.</div>}

        <header className="topbar">
          <button className="mobile-toggle"
            onClick={() => setMobileMenu(!mobileMenu)}>
            {mobileMenu ? <X /> : <Menu />}
          </button>

          <div>
            <span className="muted">Smart living / Workspace</span>
            <h2>Home Command Center</h2>
          </div>

          <div className="topbar-right">
            <span className="clock">
              {clock.toLocaleTimeString()}
            </span>

            <span className={`status-pill ${online ? "online" : "offline"}`}>
              {online ? <Wifi size={15} /> : <WifiOff size={15} />}
              {online ? "System Online" : "System Offline"}
            </span>
          </div>
        </header>

        <section id="overview" className="section">

          <div className="hero">
            <div>
              <span className="eyebrow">
                INTELLIGENT HOME MANAGEMENT
              </span>
              <h1>Your home. Digitally connected.</h1>
              <p>
                Monitor, control and optimize your smart
                environment in real time.
              </p>
            </div>
            <div className="hero-icon">
              <House size={85} strokeWidth={1} />
            </div>
          </div>

          <div className="metrics-grid">
            <Metric icon={Thermometer}
              label="Indoor Temperature"
              value={`${format(t.temperature)} °C`}
              detail="Simulated DHT22 sensor"
              color="#fb923c" />

            <Metric icon={Droplets}
              label="Indoor Humidity"
              value={`${format(t.humidity)}%`}
              detail="Simulated environment"
              color="#38bdf8" />

            <Metric icon={Zap}
              label="Current Power"
              value={telemetry ? `${power} W` : "--"}
              detail="Estimated device load"
              color="#facc15" />

            <Metric icon={Activity}
              label="Active Devices"
              value={`${activeDevices} / 4`}
              detail={online ? "Live synchronization" : "Connection unavailable"}
              color="#34d399" />
          </div>

        </section>

        <section id="digital-twin" className="panel section">
          <div className="section-heading">
            <div>
              <h2>Digital Twin Environment</h2>
              <p>Live virtual representation of your home</p>
            </div>
            <span className="tag">LIVE MODEL</span>
          </div>

          <SmartHouse
  telemetry={telemetry}
  enabled={online}
  onToggle={toggleDevice}
/>

<div className="twin-legend">
  <span>Living Light: {t.light ? "ON" : "OFF"}</span>
  <span>Fan: {t.fan ? "ON" : "OFF"}</span>
  <span>Bedroom: {t.bedroom ? "ON" : "OFF"}</span>
  <span>Door: {t.door ? "Unlocked" : "Locked"}</span>
</div>
<p className="muted preview-note">
            {DEMO_MODE ? "Interactive 3D environment synchronized with the browser simulation." : "Interactive 3D environment synchronized with the virtual IoT engine through MQTT."}
          </p>
        </section>

        <section id="devices" className="section">
          <div className="section-heading">
            <div>
              <h2>Smart Devices</h2>
              <p>Control your connected virtual appliances</p>
            </div>
          </div>

          <div className="devices-grid">
            {devices.map(device => {
              const Icon = device.icon;
              const on = Boolean(t[device.id]);

              return (
                <div className={`panel device-card ${on ? "device-active" : ""}`}
                  key={device.id}>

                  <div className="device-top">
                    <div className={`device-icon ${on ? "lit" : ""}`}>
                      <Icon size={25} />
                    </div>

                    <button
                      role="switch"
                      aria-label={device.name}
                      aria-checked={on}
                      disabled={!online || pending[device.id]}
                      className={`switch ${on ? "on" : ""}`}
                      onClick={() => toggleDevice(device.id)}>
                      <span />
                    </button>
                  </div>

                  <h3>{device.name}</h3>
                  <p>{device.room}</p>

                  <div className="device-footer">
                    <span>{on ? device.watts : 0} W</span>
                    <span className={on ? "green" : "muted"}>
                      {pending[device.id]
                        ? "Updating..."
                        : device.id === "door"
                          ? on ? "Unlocked" : "Locked"
                          : on ? "Active" : "Standby"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {message && (
            <div className="notice">
              {message}
              <button onClick={() => setMessage("")}>
                <X size={16} />
              </button>
            </div>
          )}
        </section>

        <div className="two-column">

          <section id="energy" className="panel section">

            <div className="section-heading">
              <div>
                <h2>Energy Analytics</h2>
                <p>Live estimated power consumption</p>
              </div>
              <Zap color="#facc15" />
            </div>

            <div className="energy-totals">
              <div>
                <span>Stored energy</span>
                <strong>{energy.toFixed(5)} kWh</strong>
              </div>
              <div>
                <span>Estimated cost</span>
                <strong>Rs. {(energy * 8).toFixed(3)}</strong>
              </div>
            </div>

            <div className="chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={history}>
                  <defs>
                    <linearGradient id="powerGradient"
                      x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#22d3ee" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#1e293b"
                    strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="time" hide />
                  <YAxis stroke="#64748b"
                    fontSize={11} unit=" W" />
                  <Tooltip
                    contentStyle={{
                      background: "#101827",
                      border: "1px solid #334155",
                      borderRadius: 10
                    }} />
                  <Area type="monotone" dataKey="power"
                    stroke="#22d3ee" strokeWidth={2}
                    fill="url(#powerGradient)"
                    isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <small className="muted">
              Estimated tariff: Rs. 8/kWh.
              {DEMO_MODE ? "History is stored in this browser when available." : "Energy history is preserved in SQLite."}
            </small>

          </section>

          <section id="weather" className="panel section">

            <div className="section-heading">
              <div>
                <h2>Outdoor Weather</h2>
                <p>Live data from Open-Meteo</p>
              </div>
              <CloudSun color="#38bdf8" />
            </div>

            <form className="weather-search"
              onSubmit={event => {
                event.preventDefault();
                loadWeather();
              }}>
              <input value={city}
                onChange={event => setCity(event.target.value)}
                placeholder="Enter city" required />
              <button className="primary-button" type="submit">
                <RefreshCw size={16} />
              </button>
            </form>

            {weatherError && (
              <p className="muted">{weatherError}</p>
            )}

            <div className="weather-main">
              <CloudSun size={72} color="#facc15"
                strokeWidth={1.3} />
              <div>
                <h1>
                  {format(weather?.current?.temperature_2m)}°C
                </h1>
                <p>{weather?.location || city}</p>
              </div>
            </div>

            <div className="weather-details">
              <div>
                <span>Humidity</span>
                <b>{format(weather?.current?.relative_humidity_2m, 0)}%</b>
              </div>
              <div>
                <span>Wind speed</span>
                <b>{format(weather?.current?.wind_speed_10m)} km/h</b>
              </div>
            </div>

          </section>

        </div>

        <div className="two-column">

          <section id="automation" className="panel section">

            <div className="section-heading">
              <div>
                <h2>Smart Automation</h2>
                <p>Temperature-based fan control</p>
              </div>
              <Workflow color="#22d3ee" />
            </div>

            <div className="automation-row">
              <div>
                <b>Automatic cooling</b>
                <p className="muted">
                  Fan activates at the selected threshold
                </p>
              </div>

              <button role="switch"
                aria-label="Automatic cooling"
                aria-checked={Boolean(status.automationEnabled)}
                disabled={!online || automationBusy}
                className={`switch ${status.automationEnabled ? "on" : ""}`}
                onClick={() => saveAutomation(!status.automationEnabled)}>
                <span />
              </button>
            </div>

            <div className="threshold">
              <span>Temperature threshold</span>
              <strong>{threshold}°C</strong>
            </div>

            <input className="range"
              type="range" min="15" max="45"
              value={threshold}
              onChange={event =>
                setThreshold(Number(event.target.value))
              } />

            <button className="primary-button"
              disabled={!online || automationBusy}
              onClick={() =>
                saveAutomation(Boolean(status.automationEnabled))
              }>
              Save configuration
            </button>

          </section>

          <section className="panel section">

            <div className="section-heading">
              <div>
                <h2>Smart Insights</h2>
                <p>Rule-based energy recommendations</p>
              </div>
              <Leaf color="#34d399" />
            </div>

            <div className="insight">
              <Leaf size={20} />
              <p>
                {power > 75
                  ? "Multiple appliances are active. Switch off unused lights to reduce energy consumption."
                  : "Current estimated energy demand is low."}
              </p>
            </div>

            <div className="insight">
              <Thermometer size={20} />
              <p>
                {t.temperature == null
                  ? "Waiting for indoor temperature data."
                  : t.temperature >= 30
                    ? "Indoor temperature is elevated. Consider enabling automatic cooling."
                    : "Indoor temperature is below 30 degrees Celsius."}
              </p>
            </div>

            <div className="insight">
              <ShieldCheck size={20} />
              <p>
                {t.motion
                  ? "Motion detected in the simulated environment."
                  : "No active motion detected in the latest reading."}
              </p>
            </div>

          </section>

        </div>

        <AdvancedDashboard />
        <section id="settings" className="panel section">

          <div className="section-heading">
            <div>
              <h2>System Diagnostics</h2>
              <p>Infrastructure and connectivity</p>
            </div>
            <Cpu color="#22d3ee" />
          </div>

          {[
            [DEMO_MODE ? "Browser event engine" : "WebSocket connection", socketOnline],
            ...(DEMO_MODE ? [] : [["MQTT broker", status.brokerConnected]]),
            [DEMO_MODE ? "Virtual device model" : "Virtual ESP32", online], [DEMO_MODE ? "Browser storage" : "SQLite database", DEMO_MODE ? status.browserStorageAvailable : status.databaseConnected]
          ].map(([label, value]) => (
            <div className="diagnostic-row" key={label}>
              <span>{label}</span>
              <span className={value ? "green" : "muted"}>
                {value ? "Connected" : "Disconnected"}
              </span>
            </div>
          ))}

          <div className="diagnostic-row">
            <span>{DEMO_MODE ? "Simulation engine" : "MQTT topic"}</span>
            <code>{status.baseTopic || "--"}</code>
          </div>

          <div className="diagnostic-row">
            <span>Last telemetry</span>
            <span>
              {status.lastSeen
                ? new Date(status.lastSeen).toLocaleTimeString()
                : "--"}
            </span>
          </div>

          <div className="diagnostic-row">
            <span>Operating mode</span>
            <span className="tag">{DEMO_MODE ? "BROWSER DEMO" : "LOCAL MQTT SIMULATION"}</span>
          </div>

        </section>

        <footer>
          SmartHome Digital Twin |
          IoT-based Smart Home Automation System
        </footer>

      </main>
    </div>
  );
}

export default App;




