import { useStore } from "./store";
import type { SyncProgress, ThreadKey, WsEvent } from "./types";
import { mediaUrl } from "./api";

let ws: WebSocket | null = null;
let retry = 1000;
let stopped = false;

export function connectWs() {
  stopped = false;
  open();
}

function open() {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => {
    retry = 1000;
    useStore.getState().setWs(true);
    sendActive();
  };
  ws.onclose = () => {
    useStore.getState().setWs(false);
    ws = null;
    if (!stopped) setTimeout(open, retry), (retry = Math.min(retry * 2, 15000));
  };
  ws.onerror = () => ws?.close();
  ws.onmessage = (e) => {
    let ev: WsEvent;
    try { ev = JSON.parse(e.data); } catch { return; }
    handle(ev);
  };
}

function handle(ev: WsEvent) {
  const s = useStore.getState();
  switch (ev.kind) {
    case "hello":
      s.setMe(ev.data.me);
      s.setHub(ev.data.hubConnected);
      // reload sau khi reconnect để không mất tin
      void s.loadConversations();
      if (s.current) void s.loadMessages(s.current);
      break;
    case "message": s.addMessage(ev.data); break;
    case "message_update": s.updateMessage(ev.data); break;
    case "conversation_update": s.upsertConversation(ev.data); break;
    case "conversations_reset": void s.loadConversations(); break;
    case "typing":
      if (ev.data.uid !== s.me?.id) s.setTyping(ev.data.threadKey, { ...ev.data, ts: Date.now() });
      break;
    case "seen": s.setSeen(ev.data.threadKey, ev.data.msgId, ev.data.uids); break;
    case "presence": s.setHub(ev.data.hubConnected); break;
    case "sync_progress": {
      const p = ev.data as SyncProgress;
      s.setSync(p.type === "device_status" ? `Đồng bộ: ${p.status}` : p.type === "conversations"
        ? `Đồng bộ ${p.total} hội thoại...` : `Đồng bộ ${p.conversations}/${p.totalConversations} hội thoại, ${p.messages} tin`);
      break;
    }
    case "notify": notify(ev.data); break;
    case "friend_event": void s.loadContacts(); break;
    case "group_event": void s.loadContacts(); void s.loadConversations(); break;
  }
}

export function sendActive() {
  const s = useStore.getState();
  ws?.readyState === 1 && ws.send(JSON.stringify({ kind: "active", data: { threadKey: s.current, focused: document.hasFocus() } }));
}

function notify(d: { threadKey: ThreadKey; title: string; body: string; icon: string; msgId: string }) {
  if (!("Notification" in window)) return;
  if (Notification.permission === "default") void Notification.requestPermission();
  if (Notification.permission !== "granted") return;
  const n = new Notification(d.title, { body: d.body, icon: mediaUrl(d.icon) || "/favicon.svg", tag: d.threadKey });
  n.onclick = () => { window.focus(); useStore.getState().select(d.threadKey); n.close(); };
}

setInterval(() => ws?.readyState === 1 && ws.send(JSON.stringify({ kind: "ping" })), 25000);
window.addEventListener("focus", () => { sendActive(); const s = useStore.getState(); if (s.current) s.markSeen(s.current); });
window.addEventListener("blur", sendActive);
useStore.subscribe((s, prev) => { if (s.current !== prev.current) sendActive(); });
