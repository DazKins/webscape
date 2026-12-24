import { mergeConfig } from "vite";
import game from "../config.vite.json";
import base from "./vite.config.js";

const origin = new URL(game.auth.publicUrl);
const target = `http://${game.server.address}`;

export default mergeConfig(base, {
  server: {
    host: origin.hostname,
    port: Number(origin.port),
    strictPort: true,
    proxy: {
      "/auth/": target,
      // A prefix match would also intercept the client's /ws.ts module.
      "^/ws(?:[?]|$)": { target, ws: true },
    },
  },
});
