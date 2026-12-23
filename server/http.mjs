// REST /api/*, WS /ws, proxy media, static client/dist.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { WebSocketServer } from "ws";
import busboy from "busboy";
import { ThreadType } from "zca-js";
import { parseKey, userToView } from "./mapper.mjs";

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".mp3": "audio/mpeg", ".mp4": "video/mp4", ".webm": "video/webm", ".map": "application/json" };

export function createServer(hub, { dataDir, staticDir, log = console }) {
  const mediaDir = path.join(dataDir, "media");
  fs.mkdirSync(mediaDir, { recursive: true });

  const routes = [];
  const on = (method, pattern, fn) => routes.push({ method, re: new RegExp("^" + pattern.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "/?$"), fn });
  const json = (res, code, body) => { res.writeHead(code, { "content-type": "application/json; charset=utf-8" }); res.end(JSON.stringify(body)); };
  const body = async (req) => { let s = ""; for await (const c of req) s += c; return s ? JSON.parse(s) : {}; };
  const tt = (key) => (parseKey(key).type === 1 ? ThreadType.Group : ThreadType.User);

  // ---- đọc
  on("GET", "/api/me", () => ({ ...hub.me, hubConnected: hub.connected, hubUptime: Date.now() - hub.startedAt }));
  on("GET", "/api/conversations", (_, q) => hub.listConversations({ hidden: q.get("hidden") === "1" }));
  on("GET", "/api/conversations/:key", (p) => hub.fullConversation(p.key) ?? err(404, "Không có hội thoại"));
  on("GET", "/api/conversations/:key/messages", (p, q) => hub.messages(p.key, { before: q.get("before") ? Number(q.get("before")) : undefined, limit: Math.min(200, Number(q.get("limit")) || 50) }));
  on("GET", "/api/conversations/:key/media", (p, q) => {
    const kind = q.get("kind") ?? "photo";
    const kinds = kind === "photo" ? ["photo", "video", "gif"] : kind === "file" ? ["file"] : kind === "link" ? ["link"] : [kind];
    return hub.db.listMessagesByKind(p.key, kinds, q.get("before") ? Number(q.get("before")) : undefined, Number(q.get("limit")) || 60).filter((m) => !m.undone);
  });
  on("GET", "/api/search", (_, q) => hub.search(q.get("q") ?? ""));
  on("GET", "/api/friends", () => hub.db.listUsers().filter((u) => u.isFriend).sort((a, b) => a.name.localeCompare(b.name, "vi")));
  on("GET", "/api/friends/requests", async () => {
    const sent = await hub.api.getSentFriendRequest().catch(() => ({}));
    let received = [];
    try { const r = await hub.api.getFriendRecommendations(); received = (r.recommItems ?? r.recomm ?? []).map((x) => ({ ...userToView(x.dataInfo ?? x, false), message: x.dataInfo?.message ?? x.message, src: x.src })); } catch {}
    return { received, sent: Object.values(sent).map((s) => ({ ...userToView(s, false), message: s.fReqInfo?.message, time: s.fReqInfo?.time })) };
  });
  on("GET", "/api/groups", () => hub.db.listGroups().map(({ _updatedAt, ...g }) => g));
  on("GET", "/api/groups/:id", (p) => hub.getGroup(p.id));
  // avatar nhóm: url ảnh đặt riêng, hoặc mosaic ≤4 avatar thành viên khi nhóm không đặt ảnh
  on("GET", "/api/groups/:id/avatar", async (p) => { const g = await hub.getGroup(p.id); return { url: g?.avatar || null, mosaic: g?.avatar ? [] : (g?.avatarMosaic ?? []) }; });
  on("GET", "/api/users/:id", (p) => hub.getUser(p.id));
  on("GET", "/api/stickers/categories", () => hub.stickerCategories());
  on("GET", "/api/stickers/category/:id", (p) => hub.stickersOfCategory(p.id));
  on("GET", "/api/stickers/search", (_, q) => hub.searchStickers(q.get("q") ?? ""));
  on("GET", "/api/labels", () => hub.db.kvGet("labels") ?? []);

  // ---- ghi
  on("POST", "/api/conversations/:key/send", async (p, _, b) => hub.sendText(p.key, b));
  on("POST", "/api/conversations/:key/sticker", async (p, _, b) => hub.sendSticker(p.key, b));
  on("POST", "/api/conversations/:key/card", async (p, _, b) => hub.sendCard(p.key, b.userId));
  // tin nhắn nhanh (quickmessage): đồng bộ với Zalo, dùng chung mọi thiết bị
  on("GET", "/api/quick", async () => (await hub.api.getQuickMessageList()).items ?? []);
  on("POST", "/api/quick", async (_, __, b) => (await hub.api.addQuickMessage({ keyword: b.keyword, title: b.title })).item);
  on("POST", "/api/quick/:id/delete", async (p) => { await hub.api.removeQuickMessage(Number(p.id)); return { ok: true }; });
  on("POST", "/api/conversations/:key/seen", async (p, _, b) => hub.markSeen(p.key, b.msgIds));
  on("POST", "/api/conversations/:key/typing", async (p) => { await hub.typingTo(p.key); return { ok: true }; });
  on("POST", "/api/conversations/:key/draft", async (p, _, b) => hub.setDraft(p.key, b.text));
  on("POST", "/api/conversations/:key/pin", async (p, _, b) => hub.setPinned(p.key, b.pinned));
  on("POST", "/api/conversations/:key/mute", async (p, _, b) => hub.setMuted(p.key, b.muted, b.until ?? -1));
  on("POST", "/api/conversations/:key/hide", async (p, _, b) => hub.setHidden(p.key, b.hidden));
  on("POST", "/api/conversations/:key/labels", async (p, _, b) => hub.setLabels(p.key, b.labels ?? []));
  on("POST", "/api/conversations/:key/unread", async (p, _, b) => hub.setUnread(p.key, b.unread));
  on("POST", "/api/conversations/:key/delete", async (p) => hub.deleteChat(p.key));
  on("POST", "/api/messages/:id/reaction", async (p, _, b) => hub.react(p.id, b.icon ?? ""));
  on("POST", "/api/messages/:id/undo", async (p) => hub.undo(p.id));
  on("POST", "/api/messages/:id/delete", async (p, _, b) => hub.deleteMessage(p.id, b.onlyMe ?? true));
  on("POST", "/api/messages/:id/forward", async (p, _, b) => hub.forward(p.id, b.to ?? []));
  on("POST", "/api/friends/request", async (_, __, b) => { await hub.api.sendFriendRequest(b.msg ?? "", b.userId); return { ok: true }; });
  on("POST", "/api/friends/accept", async (_, __, b) => { await hub.api.acceptFriendRequest(b.userId); await hub.refreshFriends(); return { ok: true }; });
  on("POST", "/api/friends/reject", async (_, __, b) => { await hub.api.rejectFriendRequest(b.userId); return { ok: true }; });
  on("POST", "/api/friends/remove", async (_, __, b) => { await hub.api.removeFriend(b.userId); await hub.refreshFriends(); return { ok: true }; });
  on("POST", "/api/friends/alias", async (_, __, b) => { b.alias ? await hub.api.changeFriendAlias(b.alias, b.userId) : await hub.api.removeFriendAlias(b.userId); await hub.refreshFriends(); return hub.emitConversation(`0:${b.userId}`) ?? { ok: true }; });
  on("POST", "/api/friends/block", async (_, __, b) => { b.block === false ? await hub.api.unblockUser(b.userId) : await hub.api.blockUser(b.userId); return { ok: true }; });
  on("POST", "/api/users/find", async (_, __, b) => { const u = await hub.api.findUser(b.phone); return userToView(u, hub.friendIds?.has(String(u.uid)) ?? false); });
  on("POST", "/api/groups", async (_, __, b) => { const r = await hub.api.createGroup({ name: b.name, members: b.memberIds ?? [] }); await hub.getGroup(r.groupId, { force: true }); hub.emitConversation(`1:${r.groupId}`); return { groupId: r.groupId, ...r }; });
  on("POST", "/api/groups/:id/members", async (p, _, b) => { if (b.add?.length) await hub.api.addUserToGroup(b.add, p.id); if (b.remove?.length) await hub.api.removeUserFromGroup(b.remove, p.id); await hub.getGroup(p.id, { force: true }); return hub.emitConversation(`1:${p.id}`); });
  on("POST", "/api/groups/:id/name", async (p, _, b) => { await hub.api.changeGroupName(b.name, p.id); await hub.getGroup(p.id, { force: true }); return hub.emitConversation(`1:${p.id}`); });
  on("POST", "/api/groups/:id/leave", async (p) => { await hub.api.leaveGroup(p.id); hub.db.deleteGroup(p.id); hub.db.deleteConversation(`1:${p.id}`); hub.emit("event", { kind: "conversations_reset", data: null }); return { ok: true }; });
  on("POST", "/api/groups/:id/disperse", async (p) => { await hub.api.disperseGroup(p.id); hub.db.deleteGroup(p.id); hub.db.deleteConversation(`1:${p.id}`); hub.emit("event", { kind: "conversations_reset", data: null }); return { ok: true }; });
  on("POST", "/api/groups/:id/admins", async (p, _, b) => { if (b.add?.length) await hub.api.addGroupDeputy(b.add, p.id); if (b.remove?.length) await hub.api.removeGroupDeputy(b.remove, p.id); await hub.getGroup(p.id, { force: true }); return hub.emitConversation(`1:${p.id}`); });
  on("GET", "/api/groups/:id/link", async (p) => hub.api.getGroupLinkDetail(p.id));
  on("POST", "/api/groups/:id/link", async (p, _, b) => (b.enabled ? hub.api.enableGroupLink(p.id) : hub.api.disableGroupLink(p.id).then(() => ({ enabled: 0 }))));
  on("POST", "/api/groups/:id/owner", async (p, _, b) => { await hub.api.changeGroupOwner(b.userId, p.id); await hub.getGroup(p.id, { force: true }); return hub.emitConversation(`1:${p.id}`); });
  on("POST", "/api/groups/:id/settings", async (p, _, b) => { await hub.api.updateGroupSettings(b, p.id); await hub.getGroup(p.id, { force: true }); return hub.emitConversation(`1:${p.id}`); });
  on("POST", "/api/sync", async (_, __, b) => hub.syncFromPhone(b));

  // multipart: upload file/ảnh, avatar nhóm
  async function readMultipart(req) {
    return new Promise((resolve, reject) => {
      const bb = busboy({ headers: req.headers, limits: { fileSize: 1024 * 1024 * 1024 } });
      const files = [], fields = {};
      bb.on("file", (name, stream, info) => {
        const chunks = [];
        stream.on("data", (c) => chunks.push(c));
        stream.on("end", () => files.push({ field: name, filename: info.filename || "file", mimeType: info.mimeType, data: Buffer.concat(chunks) }));
      });
      bb.on("field", (k, v) => (fields[k] = v));
      bb.on("close", () => resolve({ files, fields }));
      bb.on("error", reject);
      req.pipe(bb);
    });
  }
  async function withImageSize(f) {
    // kích thước ảnh: zca-js cần width/height; đọc header PNG/JPEG/WebP/GIF đơn giản
    const d = f.data;
    try {
      if (d[0] === 0x89 && d[1] === 0x50) { f.width = d.readUInt32BE(16); f.height = d.readUInt32BE(20); }
      else if (d[0] === 0x47 && d[1] === 0x49) { f.width = d.readUInt16LE(6); f.height = d.readUInt16LE(8); }
      else if (d[0] === 0xff && d[1] === 0xd8) {
        let i = 2;
        while (i < d.length) { if (d[i] !== 0xff) { i++; continue; } const m = d[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { f.height = d.readUInt16BE(i + 5); f.width = d.readUInt16BE(i + 7); break; } i += 2 + d.readUInt16BE(i + 2); }
      } else if (d.toString("ascii", 0, 4) === "RIFF" && d.toString("ascii", 8, 12) === "WEBP") {
        const c = d.toString("ascii", 12, 16);
        if (c === "VP8 ") { f.width = d.readUInt16LE(26) & 0x3fff; f.height = d.readUInt16LE(28) & 0x3fff; }
        else if (c === "VP8L") { const b = d.readUInt32LE(21); f.width = (b & 0x3fff) + 1; f.height = ((b >> 14) & 0x3fff) + 1; }
        else if (c === "VP8X") { f.width = (d.readUIntLE(24, 3)) + 1; f.height = (d.readUIntLE(27, 3)) + 1; }
      }
    } catch {}
    return f;
  }

  // proxy media Zalo CDN kèm cookie/UA phiên, cache đĩa
  /** Ảnh JXL của Zalo (tin đồng bộ từ điện thoại) → bản JPG cùng đường dẫn, như Zalo Web (toJPGUrl); Chromium không hiện JXL. */
function toJpgUrl(u) {
  if (!/\.jxl(\?|$)/.test(u)) return u;
  return u.replace("/jxl/", "/jpg/").replace(/\.jxl(\?|$)/, ".jpg$1");
}

async function proxyMedia(url, req, res) {
    const hash = crypto.createHash("sha1").update(url).digest("hex");
    const cached = path.join(mediaDir, hash);
    const metaPath = cached + ".json";
    if (fs.existsSync(cached) && fs.existsSync(metaPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
      res.writeHead(200, { "content-type": meta.type, "content-length": fs.statSync(cached).size, "cache-control": "private, max-age=31536000, immutable" });
      return fs.createReadStream(cached).pipe(res);
    }
    const ctx = hub.api.getContext();
    const headers = { "user-agent": ctx.userAgent, referer: "https://chat.zalo.me/", origin: "https://chat.zalo.me" };
    try { headers.cookie = await ctx.cookie.getCookieString(new URL(url).origin); } catch {}
    const r = await fetch(url, { headers });
    if (!r.ok) { res.writeHead(r.status); return res.end(); }
    const type = r.headers.get("content-type") || "application/octet-stream";
    const buf = Buffer.from(await r.arrayBuffer());
    fs.writeFileSync(cached, buf); fs.writeFileSync(metaPath, JSON.stringify({ type, url }));
    res.writeHead(200, { "content-type": type, "content-length": buf.length, "cache-control": "private, max-age=31536000, immutable" });
    res.end(buf);
  }

  function serveStatic(reqPath, res) {
    if (!staticDir || !fs.existsSync(staticDir)) { res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }); return res.end("client/dist chưa build. Chạy: npm run build"); }
    let p = path.join(staticDir, path.normalize(decodeURIComponent(reqPath)));
    if (!p.startsWith(staticDir) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(staticDir, "index.html"); // SPA fallback
    const ext = path.extname(p);
    res.writeHead(200, { "content-type": MIME[ext] ?? "application/octet-stream", "cache-control": ext === ".html" ? "no-cache" : "public, max-age=31536000, immutable" });
    fs.createReadStream(p).pipe(res);
  }

  const err = (code, message) => { const e = new Error(message); e.status = code; throw e; };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://hub");
    const pathname = url.pathname;
    try {
      if (pathname === "/api/media") { const u = url.searchParams.get("url"); if (!u) return json(res, 400, { error: "url?" }); return await proxyMedia(toJpgUrl(u), req, res); }
      if (req.method === "POST" && /^\/api\/conversations\/[^/]+\/upload\/?$/.test(pathname)) {
        const key = decodeURIComponent(pathname.split("/")[3]);
        const { files, fields } = await readMultipart(req);
        for (const f of files) await withImageSize(f);
        let mentions;
        try { mentions = fields.mentions ? JSON.parse(fields.mentions) : undefined; } catch { mentions = undefined; }
        return json(res, 200, await hub.sendFiles(key, files, fields.caption ?? "", mentions));
      }
      if (req.method === "POST" && /^\/api\/groups\/[^/]+\/avatar\/?$/.test(pathname)) {
        const id = pathname.split("/")[3];
        const { files } = await readMultipart(req);
        if (!files[0]) return json(res, 400, { error: "file?" });
        const f = await withImageSize(files[0]);
        await hub.api.changeGroupAvatar({ data: f.data, filename: f.filename, metadata: { totalSize: f.data.length, width: f.width, height: f.height } }, id);
        await hub.getGroup(id, { force: true });
        return json(res, 200, hub.emitConversation(`1:${id}`));
      }
      if (pathname.startsWith("/api/")) {
        for (const r of routes) {
          if (r.method !== req.method) continue;
          const m = r.re.exec(pathname);
          if (!m) continue;
          const params = Object.fromEntries(Object.entries(m.groups ?? {}).map(([k, v]) => [k, decodeURIComponent(v)]));
          const b = req.method === "POST" ? await body(req) : {};
          const out = await r.fn(params, url.searchParams, b);
          return json(res, 200, out ?? { ok: true });
        }
        return json(res, 404, { error: "not found" });
      }
      return serveStatic(pathname, res);
    } catch (e) {
      if (!e.status) log.error(req.method, pathname, e);
      json(res, e.status ?? 500, { error: String(e?.message ?? e) });
    }
  });

  // ---- WebSocket /ws
  const wss = new WebSocketServer({ noServer: true });
  let clientSeq = 0;
  server.on("upgrade", (req, socket, head) => {
    if (new URL(req.url, "http://hub").pathname !== "/ws") return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  });
  wss.on("connection", (ws) => {
    const id = ++clientSeq;
    ws.clientId = id;
    hub.setActive(id, { threadKey: null, focused: false });
    ws.send(JSON.stringify({ kind: "hello", data: { me: { ...hub.me, hubConnected: hub.connected, hubUptime: Date.now() - hub.startedAt }, hubConnected: hub.connected } }));
    ws.on("message", (raw) => {
      try {
        const ev = JSON.parse(raw);
        if (ev.kind === "active") hub.setActive(id, ev.data ?? {});
        else if (ev.kind === "ping") ws.send(JSON.stringify({ kind: "pong", data: null }));
      } catch {}
    });
    ws.on("close", () => hub.removeClient(id));
  });
  hub.on("event", (ev) => {
    const frame = JSON.stringify(ev);
    for (const c of wss.clients) {
      if (c.readyState !== 1) continue;
      // notify: chỉ gửi cho client đang focus; không có client nào focus → gửi tất cả
      if (ev.kind === "notify") {
        const anyFocused = hub.activeClients().some(([, a]) => a.focused);
        const a = hub.actives?.get(c.clientId);
        if (anyFocused && !a?.focused) continue;
        if (a?.focused && a.threadKey === ev.data.threadKey) continue; // đang mở thread đó
      }
      c.send(frame);
    }
  });

  return server;
}
