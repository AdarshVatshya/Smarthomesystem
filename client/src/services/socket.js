import { DEMO_MODE, demoSocket } from "./browserDemo.js";
import { io } from "socket.io-client";

export const socket = DEMO_MODE ? demoSocket : io(
  import.meta.env.VITE_SOCKET_URL
    || "http://127.0.0.1:5000",
  {
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 10000
  }
);

export default socket;

