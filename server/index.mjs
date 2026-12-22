// za-hub server: node server/index.mjs
import path from "node:path";
import { fileURLToPath } from "node:url";
import { login } from "./session.mjs";
import { openDb } from "./db.mjs";
import { Hub } from "./hub.mjs";
import { createServer } from "./http.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.resolve(process.env.ZA_HUB_DATA ?? path.join(ROOT, "data"));
const HOST = process.env.ZA_HUB_HOST ?? "127.0.0.1"; // IP Tailscale để máy khác vào
const PORT = Number(process.env.ZA_HUB_PORT ?? 8787);
const STATIC = path.join(ROOT, "client", "dist");

const log = {
  info: (...a) => console.log(new Date().toISOString().slice(11, 19), ...a),
  warn: (...a) => console.warn(new Date().toISOString().slice(11, 19), "WARN", ...a),
  error: (...a) => console.error(new Date().toISOString().slice(11, 19), "ERR", ...a),
};

const { api } = await login(DATA);
log.info("Đã login, uid", api.getOwnId());

const db = openDb(DATA);
const hub = new Hub({ api, db, log });
await hub.bootstrap();
log.info(`Danh bạ: ${db.listUsers().filter((u) => u.isFriend).length} bạn, ${db.listGroups().length} nhóm, ${db.listConversations().length} hội thoại`);

const server = createServer(hub, { dataDir: DATA, staticDir: STATIC, log });
server.listen(PORT, HOST, () => log.info(`Hub http://${HOST}:${PORT}`));

for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { log.info("Dừng"); try { api.listener.stop(); } catch {} server.close(); process.exit(0); });
