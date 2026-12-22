// za-hub: giữ 1 WebSocket duy nhất tới Zalo (slot Zalo Web) và fan-out cho nhiều client.
// Zalo chỉ cho 1 listener web mỗi tài khoản (mở WS thứ 2 → cmd 3000 DuplicateConnection),
// nên mọi máy phải đi qua hub thay vì tự mở chat.zalo.me.
import { Zalo, ThreadType } from "zca-js";
import { WebSocketServer } from "ws";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const DATA = process.env.ZA_HUB_DATA ?? path.resolve("data");
const HOST = process.env.ZA_HUB_HOST ?? "127.0.0.1"; // public qua `tailscale serve`, không bind 0.0.0.0
const PORT = Number(process.env.ZA_HUB_PORT ?? 8787);
const CREDS = path.join(DATA, "credentials.json");
const LOG = path.join(DATA, "events.jsonl");
const HISTORY = 500;

fs.mkdirSync(DATA, { recursive: true, mode: 0o700 });

const zalo = new Zalo({ selfListen: true }); // tin tự gửi cũng về hub → hiện trên mọi máy
let api;
if (fs.existsSync(CREDS)) {
  api = await zalo.login(JSON.parse(fs.readFileSync(CREDS, "utf8")));
} else {
  const qrPath = path.join(DATA, "qr.png");
  console.log(`Chưa có phiên → quét QR tại ${qrPath} bằng app Zalo trên điện thoại`);
  api = await zalo.loginQR({ qrPath });
  const ctx = api.getContext();
  fs.writeFileSync(
    CREDS,
    JSON.stringify({ imei: ctx.imei, userAgent: ctx.userAgent, cookie: ctx.cookie.toJSON().cookies }),
    { mode: 0o600 },
  );
}
console.log("Đã login, uid", api.getOwnId());

const history = [];
const clients = new Set();
function publish(kind, data) {
  const ev = { kind, ts: Date.now(), data };
  history.push(ev);
  if (history.length > HISTORY) history.shift();
  fs.appendFileSync(LOG, JSON.stringify(ev) + "\n");
  const frame = JSON.stringify(ev);
  for (const c of clients) if (c.readyState === 1) c.send(frame);
}

const l = api.listener;
for (const kind of ["message", "undo", "reaction", "seen_messages", "delivered_messages", "typing", "group_event"]) {
  l.on(kind, (data) => publish(kind, data));
}
l.on("connected", () => console.log("WS Zalo connected"));
l.on("closed", (code, reason) => {
  // 3000 = có phiên Zalo Web khác vừa mở (vd tab chat.zalo.me) → hub bị đá
  console.error("WS Zalo closed", code, reason);
  publish("hub_closed", { code, reason });
  setTimeout(() => l.start({ retryOnClose: true }), 10_000); // vd bị tab lạ đá → giành lại kết nối
});
// Relay nguyên frame (kể cả frame cấp cipher key cmd 1) cho các tab Zalo Web đã cài extension,
// để mọi tab dùng chung 1 kết nối upstream mà không ai đá ai.
let keyFrame = null;
const relays = new Set();
l.on("connected", () => {
  keyFrame = null;
  l.ws.on("message", (data, isBinary) => {
    if (!isBinary) return;
    const [version, cmd, subCmd] = [data.readUInt8(0), data.readUInt16LE(1), data.readUInt8(3)];
    if (version == 1 && cmd == 1 && subCmd == 1) keyFrame = data;
    for (const c of relays) if (c.readyState === 1) c.send(data, { binary: true });
  });
});
l.start({ retryOnClose: true });

async function readBody(req) {
  let s = "";
  for await (const chunk of req) s += chunk;
  return s ? JSON.parse(s) : {};
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://hub");
    if (req.method === "POST" && url.pathname === "/send") {
      const { threadId, type, msg } = await readBody(req);
      const r = await api.sendMessage({ msg }, threadId, type === "group" ? ThreadType.Group : ThreadType.User);
      return json(res, 200, r);
    }
    if (req.method === "POST" && url.pathname === "/seen") {
      // đọc ở 1 máy → báo Zalo + broadcast để máy kia xoá unread
      const { messages, type } = await readBody(req);
      await api.sendSeenEvent(messages, type === "group" ? ThreadType.Group : ThreadType.User);
      publish("local_seen", { messages });
      return json(res, 200, { ok: true });
    }
    if (url.pathname === "/history") return json(res, 200, history);
    if (url.pathname === "/session") {
      // extension lấy phiên để trình duyệt dùng chung cookie/imei/UA với hub (chỉ mở trong tailnet)
      const ctx = api.getContext();
      res.setHeader("access-control-allow-origin", "*");
      return json(res, 200, { imei: ctx.imei, userAgent: ctx.userAgent, cookies: ctx.cookie.toJSON().cookies });
    }
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    const p = path.join(path.resolve("public"), path.normalize(file));
    if (p.startsWith(path.resolve("public")) && fs.existsSync(p)) {
      res.writeHead(200, { "content-type": p.endsWith(".html") ? "text/html; charset=utf-8" : "text/plain" });
      return fs.createReadStream(p).pipe(res);
    }
    json(res, 404, { error: "not found" });
  } catch (e) {
    json(res, 500, { error: String(e?.message ?? e) });
  }
});
function json(res, code, body) {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

const wss = new WebSocketServer({ noServer: true });
const zws = new WebSocketServer({ noServer: true });
server.on("upgrade", (req, socket, head) => {
  const p = new URL(req.url, "http://hub").pathname;
  const target = p === "/ws" ? wss : p === "/zws" ? zws : null;
  if (!target) return socket.destroy();
  target.handleUpgrade(req, socket, head, (ws) => target.emit("connection", ws, req));
});
zws.on("connection", (ws) => {
  relays.add(ws);
  if (keyFrame) ws.send(keyFrame, { binary: true });
  ws.on("message", (data, isBinary) => {
    // frame client gửi lên (ping, yêu cầu tin cũ...) đi chung kết nối của hub
    if (l.ws?.readyState === 1) l.ws.send(data, { binary: isBinary });
  });
  ws.on("close", () => relays.delete(ws));
});
wss.on("connection", (ws) => {
  clients.add(ws);
  ws.send(JSON.stringify({ kind: "history", data: history }));
  ws.on("close", () => clients.delete(ws));
});

server.listen(PORT, HOST, () => console.log(`Hub http://${HOST}:${PORT}`));
