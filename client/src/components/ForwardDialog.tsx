import { useState } from "react";
import { Search, X } from "lucide-react";
import { api } from "../api";
import type { ThreadKey } from "../types";
import { useStore } from "../store";
import { matchText, previewText } from "../util";
import Avatar from "./Avatar";
import styles from "./Contacts.module.css";

export default function ForwardDialog() {
  const m = useStore((s) => s.forwardMsg)!;
  const order = useStore((s) => s.order);
  const conversations = useStore((s) => s.conversations);
  const showToast = useStore((s) => s.showToast);
  const close = () => useStore.getState().setForward(null);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<ThreadKey>>(new Set());
  const [busy, setBusy] = useState(false);
  const list = order.map((k) => conversations[k]).filter((c) => c && (!q || matchText(c.name, q)));
  const toggle = (k: ThreadKey) => { const s = new Set(sel); s.has(k) ? s.delete(k) : s.add(k); setSel(s); };
  const send = async () => {
    setBusy(true);
    try { await api.forward(m.msgId, [...sel]); showToast("Đã chuyển tiếp"); close(); } catch (e) { showToast((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">Chia sẻ <button className="icon-btn" onClick={close}><X size={18} /></button></div>
        <div className="modal-body">
          <div className="search-input"><Search size={14} color="var(--muted)" /><input autoFocus placeholder="Tìm kiếm" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className={styles.pickList}>
            {list.map((c) => (
              <label key={c.key} className={styles.pickItem}>
                <input type="checkbox" checked={sel.has(c.key)} onChange={() => toggle(c.key)} />
                <Avatar src={c.avatar} mosaic={c.avatarMosaic} name={c.name} size={32} group={c.type === 1} /><span className="ellipsis">{c.name}</span>
              </label>
            ))}
          </div>
          <div style={{ marginTop: 10, fontSize: 12, color: "var(--muted)" }}>Chia sẻ tin nhắn</div>
          <div style={{ fontSize: 13, background: "var(--hover)", padding: 8, borderRadius: 6, marginTop: 4 }} className="ellipsis">{previewText(m)}</div>
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={close}>Huỷ</button>
          <button className="btn primary" disabled={!sel.size || busy} onClick={() => void send()}>Chia sẻ ({sel.size})</button>
        </div>
      </div>
    </div>
  );
}
