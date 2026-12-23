import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { api } from "../api";
import type { UserView } from "../types";
import { matchText } from "../util";
import Avatar from "./Avatar";
import styles from "./Contacts.module.css";

interface Props {
  title: string;
  /** nhãn nút xác nhận, vd "Gửi", "Thêm" */
  okLabel: string;
  /** chọn 1 người → xác nhận ngay khi click */
  single?: boolean;
  /** loại khỏi danh sách (vd thành viên đã trong nhóm) */
  exclude?: string[];
  onOk: (ids: string[]) => Promise<void> | void;
  onClose: () => void;
}

/** Chọn bạn bè từ danh bạ (dialog chung: gửi danh thiếp, thêm thành viên nhóm). */
export default function PickUsersDialog({ title, okLabel, single, exclude = [], onOk, onClose }: Props) {
  const [friends, setFriends] = useState<UserView[]>([]);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.friends().then(setFriends).catch(() => setFriends([])); }, []);
  const ex = new Set(exclude);
  const list = friends.filter((u) => !ex.has(u.id) && (!q || matchText(u.name, q) || matchText(u.zaloName ?? "", q)));
  const toggle = (id: string) => { const s = new Set(sel); s.has(id) ? s.delete(id) : s.add(id); setSel(s); };
  const ok = async (ids: string[]) => {
    setBusy(true);
    try { await onOk(ids); onClose(); } finally { setBusy(false); }
  };
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">{title} <button className="icon-btn" onClick={onClose}><X size={18} /></button></div>
        <div className="modal-body">
          <div className="search-input"><Search size={14} color="var(--muted)" /><input autoFocus placeholder="Tìm bạn bè" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className={styles.pickList}>
            {list.length === 0 && <div style={{ color: "var(--muted)", fontSize: 13, padding: 8 }}>Không có ai phù hợp</div>}
            {list.map((u) => (
              <label key={u.id} className={styles.pickItem} onClick={single ? (e) => { e.preventDefault(); void ok([u.id]); } : undefined}>
                {!single && <input type="checkbox" checked={sel.has(u.id)} onChange={() => toggle(u.id)} />}
                <Avatar src={u.avatar} name={u.name} size={32} /><span className="ellipsis">{u.name}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={onClose}>Huỷ</button>
          {!single && <button className="btn primary" disabled={!sel.size || busy} onClick={() => void ok([...sel])}>{okLabel} ({sel.size})</button>}
        </div>
      </div>
    </div>
  );
}
