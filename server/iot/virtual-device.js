import mqtt from "mqtt";

const baseTopic = "smarthome/twin/84514c93";

const client = mqtt.connect("mqtt://127.0.0.1:1883", {
    clientId: "smarthome-virtual-esp32",
    reconnectPeriod: 2000,
    connectTimeout: 5000,
    clean: true
});

const state = {
    temperature: 28,
    humidity: 45,
    motion: 0,
    light: 0,
    fan: 0,
    bedroom: 0,
    door: 0,
    power: 0
};

let packets = 0;
let timer;

function publishTelemetry() {
    if (!client.connected) return;

    state.power =
        state.light * 15 +
        state.fan * 75 +
        state.bedroom * 12;

    client.publish(
        `${baseTopic}/telemetry`,
        JSON.stringify(state),
        { qos: 0, retain: false }
    );

    packets++;

    console.log(
        `[VIRTUAL TELEMETRY #${packets}]`,
        JSON.stringify(state)
    );
}

function updateEnvironment() {
    const target = state.fan ? 25 : 31;

    state.temperature +=
        (target - state.temperature) * 0.025;

    state.temperature = Number(
        state.temperature.toFixed(2)
    );

    state.humidity = Number(
        Math.max(
            35,
            Math.min(
                65,
                state.humidity + (Math.random() - 0.5) * 0.3
            )
        ).toFixed(2)
    );

    state.motion = Math.random() < 0.15 ? 1 : 0;
}

client.on("connect", () => {
    console.log("=====================================");
    console.log("VIRTUAL ESP32 ONLINE");
    console.log("Source: Simulated IoT Environment");
    console.log("MQTT Topic:", baseTopic);
    console.log("=====================================");

    client.subscribe(`${baseTopic}/cmd/+`, (error) => {
        if (error) {
            console.error("[SUBSCRIBE ERROR]", error.message);
            return;
        }

        publishTelemetry();
    });

    clearInterval(timer);

    timer = setInterval(() => {
        updateEnvironment();
        publishTelemetry();
    }, 3000);
});

client.on("message", (topic, payload) => {
    const device = topic.split("/").pop();
    const command = payload.toString().trim().toUpperCase();

    if (!["light", "fan", "bedroom", "door"].includes(device)) {
        return;
    }

    if (!["ON", "OFF"].includes(command)) {
        return;
    }

    state[device] = command === "ON" ? 1 : 0;

    console.log(`[COMMAND] ${device} -> ${command}`);

    publishTelemetry();
});

client.on("offline", () => {
    console.log("[VIRTUAL ESP32] Offline");
});

client.on("error", (error) => {
    console.error("[MQTT ERROR]", error.message);
});

process.on("SIGINT", () => {
    clearInterval(timer);
    client.end(true);
    process.exit(0);
});
