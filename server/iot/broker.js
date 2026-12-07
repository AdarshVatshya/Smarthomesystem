import { Aedes } from "aedes";
import { createServer } from "node:net";

async function startBroker() {

    console.log("[BOOT] Initializing Aedes broker...");

    const broker = new Aedes();

    await broker.listen();

    console.log("[BOOT] Aedes initialized");

    const server = createServer((socket) => {
        broker.handle(socket);
    });

    broker.on("client", (client) => {
        console.log("[CLIENT CONNECTED]", client.id);
    });

    broker.on("clientDisconnect", (client) => {
        console.log("[CLIENT DISCONNECTED]", client.id);
    });

    broker.on("clientError", (client, error) => {
        console.error("[CLIENT ERROR]", error.message);
    });

    server.on("error", (error) => {
        console.error("[SERVER ERROR]", error);
        process.exit(1);
    });

    server.listen(1883, "127.0.0.1", () => {
        console.log("=====================================");
        console.log("LOCAL MQTT BROKER ONLINE");
        console.log("Host: 127.0.0.1");
        console.log("Port: 1883");
        console.log("Protocol: MQTT");
        console.log("=====================================");
    });
}

startBroker().catch((error) => {
    console.error("[FATAL BROKER ERROR]", error);
    process.exit(1);
});
