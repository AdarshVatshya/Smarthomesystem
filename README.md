# SmartHome Digital Twin

An interactive IoT-based smart home automation system using Digital Twin technology.

## Live Demo

https://adarshvatshya.github.io/Smarthomesystem/

## Features

- Interactive 3D smart home
- Virtual appliance controls
- Temperature and humidity monitoring
- Motion detection and smart door lock
- Temperature-based automation
- Energy consumption analytics
- Security and activity timeline
- CSV telemetry export
- Live outdoor weather
- Rule-based intelligent recommendations

## Technology Stack

React, Vite, Three.js, Node.js, Express, MQTT, Aedes,
Socket.IO, SQLite, Recharts and Open-Meteo.

## Operating Modes

### Local MQTT Mode

Uses a local MQTT broker, virtual ESP32 device,
Node.js backend and persistent SQLite database.

Run START-SMARTHOME.bat after installing dependencies.

### Public Browser Demo

Runs independently inside the visitor's browser.
No physical hardware, MQTT server or SQLite server
is connected in this mode.

Browser storage preserves recent simulation data
when available.

## Limitations

Sensor readings and appliance power consumption are simulated.
Energy costs are illustrative estimates.
Recommendations are rule-based, not trained machine learning.
