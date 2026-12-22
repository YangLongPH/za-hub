import { useState } from "react";
import { Search, PanelRight, Users, Bell, BellOff, Pin } from "lucide-react";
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
          <button className="icon-btn" title={c.muted ? "Bật thông báo" : "Tắt thông báo"}>{c.muted ? <BellOff size={20} /> : <Bell size={20} />}</button>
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
      <Composer conv={c} />
    </section>
  );
}
