import { MessageCircle, Contact, Settings, Cloud, CheckSquare } from "lucide-react";
import { totalUnread, useStore } from "../store";
import Avatar from "./Avatar";
import styles from "./Rail.module.css";

export default function Rail() {
  const me = useStore((s) => s.me);
  const page = useStore((s) => s.page);
  const setPage = useStore((s) => s.setPage);
  const unread = useStore(totalUnread);
  const pending = useStore((s) => s.requests.received.length);

  return (
    <nav className={styles.rail}>
      <button className={styles.avatar} title={me?.name ?? ""}>
        <Avatar src={me?.avatar} name={me?.name} size={48} />
      </button>
      <button className={`${styles.item} ${page === "chat" ? styles.active : ""}`} onClick={() => setPage("chat")} title="Tin nhắn">
        <MessageCircle size={28} strokeWidth={1.8} />
        {unread > 0 && <span className={styles.badge}>{unread > 99 ? "99+" : unread}</span>}
      </button>
      <button className={`${styles.item} ${page === "contacts" ? styles.active : ""}`} onClick={() => setPage("contacts")} title="Danh bạ">
        <Contact size={28} strokeWidth={1.8} />
        {pending > 0 && <span className={styles.badge}>{pending}</span>}
      </button>
      <button className={styles.item} title="Việc cần làm (chưa hỗ trợ)">
        <CheckSquare size={26} strokeWidth={1.8} />
      </button>
      <div className={styles.spacer} />
      <button className={styles.item} title="Cloud của tôi" onClick={() => me && useStore.getState().openThread(0, me.id, { name: "Cloud của tôi" })}>
        <Cloud size={26} strokeWidth={1.8} />
      </button>
      <button className={styles.item} title="Cài đặt">
        <Settings size={26} strokeWidth={1.8} />
      </button>
    </nav>
  );
}
