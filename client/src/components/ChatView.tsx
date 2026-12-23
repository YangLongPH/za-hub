import { useState } from "react";
import { Search, PanelRight, Users, Bell, BellOff, Pin, Forward, Trash2, X } from "lucide-react";
import { api } from "../api";
import { useCurrent, useStore } from "../store";
import MessageList from "./MessageList";
import Composer from "./Composer";
import Avatar from "./Avatar";
import Welcome from "./Welcome";
import { relTime } from "../util";
import styles from "./ChatView.module.css";

export default function ChatView() {
  const c = useCurrent();
  const infoOpen = useStore((s) => s.infoOpen);
  const toggleInfo = useStore((s) => s.toggleInfo);
  const typing = useStore((s) => (c ? s.typing[c.key] : undefined));
  const [searchOpen, setSearchOpen] = useState(false);
  const [q, setQ] = useState("");
  const selected = useStore((s) => s.selected);
  const thread = useStore((s) => (c ? s.messages[c.key] : undefined));
  const showToast = useStore((s) => s.showToast);

  if (!c) return <Welcome />;
  const isGroup = c.type === 1;
  const sub = isGroup
    ? `${c.group?.totalMember ?? c.group?.memberIds?.length ?? 0} thành viên`
    : c.user?.isActive === 1 ? "Vừa truy cập" : c.user?.lastOnline ? `Truy cập ${relTime(c.user.lastOnline)} trước` : c.user?.isFriend === false ? "Người lạ" : "";

  return (
    <section className={styles.chat}>
      <header className={styles.header}>
        <button className={styles.who} onClick={toggleInfo}>
          <Avatar src={c.avatar} mosaic={c.avatarMosaic} name={c.name} size={48} group={isGroup} online={c.user?.isActive === 1} />
          <div className={styles.whoText}>
            <div className={`${styles.name} ellipsis`}>{c.name}</div>
            <div className={styles.sub}>
              {typing?.length ? <span className={styles.typing}>{typing.map((t) => t.name).join(", ")} đang soạn tin...</span> : (
                <>
                  {isGroup && <Users size={13} />} {sub}
                  {c.pinned && <Pin size={12} />}
                  {c.muted && <BellOff size={12} />}
                </>
              )}
            </div>
          </div>
        </button>
        <div className={styles.actions}>
          <button className={`icon-btn ${searchOpen ? "active" : ""}`} title="Tìm tin nhắn" onClick={() => setSearchOpen(!searchOpen)}><Search size={20} /></button>
          <button className="icon-btn" title={c.muted ? "Bật thông báo" : "Tắt thông báo"} onClick={() => api.mute(c.key, !c.muted).catch((e) => showToast(e.message))}>{c.muted ? <BellOff size={20} /> : <Bell size={20} />}</button>
          <button className={`icon-btn ${infoOpen ? "active" : ""}`} title="Thông tin hội thoại" onClick={toggleInfo}><PanelRight size={20} /></button>
        </div>
      </header>
      {searchOpen && (
        <div className={styles.searchBar}>
          <div className="search-input" style={{ flex: 1 }}>
            <Search size={16} color="var(--muted)" />
            <input autoFocus placeholder="Tìm tin nhắn trong hội thoại" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <button className={styles.closeSearch} onClick={() => { setSearchOpen(false); setQ(""); }}>Đóng</button>
        </div>
      )}
      <MessageList conv={c} highlight={q} />
      {selected ? <SelectBar count={selected.size} onForward={() => {
        const list = (thread?.list ?? []).filter((m) => selected.has(m.msgId) && !m.undone);
        if (list.length) useStore.getState().setForward(list);
      }} onDelete={async () => {
        if (!confirm(`Xoá ${selected.size} tin nhắn chỉ ở phía bạn?`)) return;
        try { for (const id of selected) await api.deleteMessage(id); showToast(`Đã xoá ${selected.size} tin`); } catch (e) { showToast((e as Error).message); }
        useStore.getState().setSelecting(false);
      }} onCancel={() => useStore.getState().setSelecting(false)} /> : <Composer conv={c} />}
    </section>
  );
}

/** Thanh thao tác khi đang chọn nhiều tin (thay chỗ composer, như Zalo Web). */
function SelectBar({ count, onForward, onDelete, onCancel }: { count: number; onForward: () => void; onDelete: () => void; onCancel: () => void }) {
  return (
    <div className={styles.selectBar}>
      <span className={styles.selectCount}>Đã chọn {count} tin nhắn</span>
      <button className="btn" disabled={!count} onClick={onForward}><Forward size={16} /> Chuyển tiếp</button>
      <button className="btn" disabled={!count} onClick={onDelete} style={{ color: "var(--red)" }}><Trash2 size={16} /> Xoá ở phía tôi</button>
      <button className="icon-btn" title="Huỷ chọn" onClick={onCancel}><X size={18} /></button>
    </div>
  );
}
