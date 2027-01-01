import { mergeConfig } from "vite";
import game from "../config.vite.json";
import base from "./vite.config.js";

const origin = new URL(game.auth.publicUrl);
const target = `http://${game.server.address}`;

function configure(proxy) {
  // Go checks the configured origin for both guest POSTs and WebSocket upgrades.
  if (origin.hostname !== "127.0.0.1" || game.auth.mode !== "none") return;
  const localhost = new URL(origin);
  localhost.hostname = "localhost";
  const forwardLocalOrigin = (proxyReq, req) => {
    if (req.headers.host === localhost.host && req.headers.origin === localhost.origin) {
      proxyReq.setHeader("Origin", origin.origin);
    }
  };
  proxy.on("proxyReq", forwardLocalOrigin);
  proxy.on("proxyReqWs", forwardLocalOrigin);
}

export default mergeConfig(base, {
  server: {
    host: origin.hostname,
    port: Number(origin.port),
    strictPort: true,
    proxy: {
      "/auth/": { target, configure },
      // A prefix match would also intercept the client's /ws.ts module.
      "^/ws(?:[?]|$)": { target, ws: true, configure },
    },
  },
});
