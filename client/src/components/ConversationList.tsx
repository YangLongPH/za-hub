import { useMemo, useState } from "react";
import { Search, UserPlus, Users, ChevronDown, MoreHorizontal, Pin, BellOff, X, RefreshCw } from "lucide-react";
import { api } from "../api";
import { useStore } from "../store";
import type { Conversation, UserView } from "../types";
import { listTime, matchText, previewText } from "../util";
import Avatar from "./Avatar";
import { useContextMenu } from "./ContextMenu";
import styles from "./ConversationList.module.css";

export default function ConversationList() {
  const order = useStore((s) => s.order);
  const conversations = useStore((s) => s.conversations);
  const current = useStore((s) => s.current);
  const typing = useStore((s) => s.typing);
  const friends = useStore((s) => s.friends);
  const labels = useStore((s) => s.labels);
  const select = useStore((s) => s.select);
  const openThread = useStore((s) => s.openThread);
  const showToast = useStore((s) => s.showToast);
  const [tab, setTab] = useState<"all" | "unread">("all");
  const [label, setLabel] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const menu = useContextMenu();

  const list = useMemo(() => {
    let l = order.map((k) => conversations[k]).filter(Boolean);
    if (tab === "unread") l = l.filter((c) => c.unread > 0);
    if (label != null) l = l.filter((c) => c.labels?.includes(label));
    return l;
  }, [order, conversations, tab, label]);

  const results = useMemo(() => {
    if (!q.trim()) return null;
    const convs = Object.values(conversations).filter((c) => matchText(c.name, q));
    const seen = new Set(convs.map((c) => c.id));
    const users = friends.filter((u) => !seen.has(u.id) && (matchText(u.name, q) || matchText(u.zaloName ?? "", q) || (u.phone ?? "").includes(q)));
    return { convs: convs.slice(0, 30), users: users.slice(0, 30) };
  }, [q, conversations, friends]);

  const onContext = (e: React.MouseEvent, c: Conversation) => {
    menu.open(e, [
      { label: c.pinned ? "Bỏ ghim hội thoại" : "Ghim hội thoại", onClick: () => api.pin(c.key, !c.pinned).catch((err) => showToast(err.message)) },
      { label: c.unread ? "Đánh dấu đã đọc" : "Đánh dấu chưa đọc", onClick: () => (c.unread ? api.seen(c.key) : api.markUnread(c.key, true)).catch((err) => showToast(err.message)) },
      { label: c.muted ? "Bật thông báo" : "Tắt thông báo", onClick: () => api.mute(c.key, !c.muted).catch((err) => showToast(err.message)) },
      { label: c.hidden ? "Bỏ ẩn trò chuyện" : "Ẩn trò chuyện", onClick: () => api.hide(c.key, !c.hidden).catch((err) => showToast(err.message)) },
      { sep: true, label: "" },
      { label: "Xoá lịch sử trò chuyện", danger: true, onClick: () => confirm(`Xoá toàn bộ lịch sử với ${c.name}?`) && api.deleteChat(c.key).catch((err) => showToast(err.message)) },
    ]);
  };

  return (
    <aside className={styles.side}>
      <div className={styles.top}>
        <div className="search-input" style={{ flex: 1 }}>
          <Search size={16} color="var(--muted)" />
          <input placeholder="Tìm kiếm" value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setSearching(true)} />
          {q && <button className="icon-btn" style={{ width: 20, height: 20 }} onClick={() => setQ("")}><X size={14} /></button>}
        </div>
        {searching ? (
          <button className={styles.cancel} onClick={() => { setSearching(false); setQ(""); }}>Đóng</button>
        ) : (
          <>
            <button className="icon-btn" title="Thêm bạn" onClick={() => useStore.getState().setPage("contacts")}><UserPlus size={18} /></button>
            <button className="icon-btn" title="Tạo nhóm chat" onClick={() => showToast("Tạo nhóm: vào Danh bạ → Nhóm")}><Users size={18} /></button>
          </>
        )}
      </div>

      {searching && results ? (
        <div className={styles.list}>
          {results.convs.length === 0 && results.users.length === 0 && <div className="empty">Không tìm thấy kết quả</div>}
          {results.convs.length > 0 && <div className={styles.section}>Trò chuyện</div>}
          {results.convs.map((c) => (
            <Row key={c.key} c={c} active={c.key === current} typing={!!typing[c.key]?.length} onClick={() => select(c.key)} onContext={(e) => onContext(e, c)} />
          ))}
          {results.users.length > 0 && <div className={styles.section}>Bạn bè</div>}
          {results.users.map((u: UserView) => (
            <button key={u.id} className={styles.row} onClick={() => openThread(0, u.id, { name: u.name, avatar: u.avatar, user: u })}>
              <Avatar src={u.avatar} name={u.name} size={48} />
              <div className={styles.rowBody}><div className={`${styles.name} ellipsis`}>{u.name}</div><div className={`${styles.preview} ellipsis`}>{u.phone ?? u.zaloName}</div></div>
            </button>
          ))}
        </div>
      ) : searching ? (
        <div className="empty">Nhập tên, số điện thoại hoặc tên nhóm</div>
      ) : (
        <>
          <div className={styles.tabs}>
            <button className={`${styles.tab} ${tab === "all" ? styles.tabActive : ""}`} onClick={() => setTab("all")}>Tất cả</button>
            <button className={`${styles.tab} ${tab === "unread" ? styles.tabActive : ""}`} onClick={() => setTab("unread")}>Chưa đọc</button>
            <div style={{ flex: 1 }} />
            <LabelFilter labels={labels} value={label} onChange={setLabel} />
            <button className="icon-btn" style={{ width: 28, height: 28 }}><MoreHorizontal size={16} /></button>
          </div>
          <SyncBanner />
          <div className={styles.list}>
            {list.length === 0 && <div className="empty">{tab === "unread" ? "Không có tin nhắn chưa đọc" : "Chưa có cuộc trò chuyện nào"}</div>}
            {list.map((c) => (
              <Row key={c.key} c={c} active={c.key === current} typing={!!typing[c.key]?.length} onClick={() => select(c.key)} onContext={(e) => onContext(e, c)} />
            ))}
          </div>
        </>
      )}
      {menu.el}
    </aside>
  );
}

/** Banner "Đồng bộ tin nhắn gần đây?" như Zalo Web — ẩn sau khi đồng bộ hoặc bấm đóng. */
function SyncBanner() {
  const runSync = useStore((s) => s.runSync);
  const syncing = useStore((s) => s.syncing);
  const [hidden, setHidden] = useState(() => { try { return !!localStorage.getItem("zahub_sync_dismissed") || !!localStorage.getItem("zahub_synced"); } catch { return false; } });
  if (hidden) return null;
  return (
    <div className={styles.syncBanner}>
      <RefreshCw size={14} className={syncing ? styles.spin : ""} />
      <span>Đồng bộ tin nhắn gần đây?</span>
      <button className={styles.syncLink} disabled={syncing} onClick={() => void runSync()}>{syncing ? "Đang đồng bộ..." : "Đồng bộ"}</button>
      <div style={{ flex: 1 }} />
      <button className="icon-btn" style={{ width: 22, height: 22 }} onClick={() => { setHidden(true); try { localStorage.setItem("zahub_sync_dismissed", "1"); } catch {} }}><X size={14} /></button>
    </div>
  );
}

function LabelFilter({ labels, value, onChange }: { labels: { id: number; text: string; color: string }[]; value: number | null; onChange: (v: number | null) => void }) {
  const [open, setOpen] = useState(false);
  const cur = labels.find((l) => l.id === value);
  return (
    <div style={{ position: "relative" }}>
      <button className={styles.filter} onClick={() => setOpen(!open)}>
        {cur ? <><span className={styles.dot} style={{ background: cur.color }} />{cur.text}</> : "Phân loại"} <ChevronDown size={14} />
      </button>
      {open && (
        <div className="popover" style={{ right: 0, top: 28, minWidth: 180, padding: 6 }} onMouseLeave={() => setOpen(false)}>
          <button className="menu-item" onClick={() => { onChange(null); setOpen(false); }}>Tất cả</button>
          {labels.map((l) => (
            <button key={l.id} className="menu-item" onClick={() => { onChange(l.id); setOpen(false); }}>
              <span className={styles.dot} style={{ background: l.color }} />{l.text}
            </button>
          ))}
          {labels.length === 0 && <div className="empty" style={{ padding: 10 }}>Chưa có thẻ phân loại</div>}
        </div>
      )}
    </div>
  );
}

function Row({ c, active, typing, onClick, onContext }: { c: Conversation; active: boolean; typing: boolean; onClick: () => void; onContext: (e: React.MouseEvent) => void }) {
  const isGroup = c.type === 1;
  const preview = c.draft ? <><span className={styles.draft}>Nháp: </span>{c.draft}</> : typing ? <span className={styles.typing}>đang soạn tin...</span> : previewText(c.lastMsg, isGroup);
  return (
    <button className={`${styles.row} ${active ? styles.active : ""}`} onClick={onClick} onContextMenu={onContext}>
      <Avatar src={c.avatar} mosaic={c.avatarMosaic} name={c.name} size={48} group={isGroup} online={c.user?.isActive === 1} />
      <div className={styles.rowBody}>
        <div className={styles.line1}>
          <span className={`${styles.name} ellipsis`}>{c.name}</span>
          <span className={styles.time}>{listTime(c.lastTs)}</span>
        </div>
        <div className={styles.line2}>
          <span className={`${styles.preview} ellipsis ${c.unread ? styles.unreadText : ""}`}>{preview}</span>
          <span className={styles.meta}>
            {c.muted && <BellOff size={13} color="var(--muted)" />}
            {c.pinned && <Pin size={13} color="var(--muted)" />}
            {c.unread > 0 && <span className="badge">{c.unread > 5 ? "5+" : c.unread}</span>}
          </span>
        </div>
      </div>
    </button>
  );
}
