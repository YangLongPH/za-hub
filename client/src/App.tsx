import { useEffect } from "react";
import { api } from "./api";
import { connectWs } from "./ws";
import { totalUnread, useStore } from "./store";
import Rail from "./components/Rail";
import ConversationList from "./components/ConversationList";
import ChatView from "./components/ChatView";
import Contacts from "./components/Contacts";
import InfoPanel from "./components/InfoPanel";
import Lightbox from "./components/Lightbox";
import ForwardDialog from "./components/ForwardDialog";
import styles from "./App.module.css";

export default function App() {
  const page = useStore((s) => s.page);
  const current = useStore((s) => s.current);
  const infoOpen = useStore((s) => s.infoOpen);
  const wsConnected = useStore((s) => s.wsConnected);
  const hubConnected = useStore((s) => s.hubConnected);
  const unread = useStore(totalUnread);
  const toast = useStore((s) => s.toast);
  const syncStatus = useStore((s) => s.syncStatus);
  const lightbox = useStore((s) => s.lightbox);
  const forwardMsg = useStore((s) => s.forwardMsg);

  useEffect(() => {
    const s = useStore.getState();
    api.me().then(s.setMe).catch(() => {});
    void s.loadConversations();
    void s.loadContacts();
    connectWs();
    if ("Notification" in window && Notification.permission === "default") {
      const ask = () => { void Notification.requestPermission(); window.removeEventListener("click", ask); };
      window.addEventListener("click", ask);
    }
  }, []);

  useEffect(() => {
    document.title = unread > 0 ? `(${unread}) Zalo` : "Zalo";
  }, [unread]);

  const banner = !wsConnected
    ? "Mất kết nối tới hub. Đang kết nối lại..."
    : !hubConnected ? "Hub mất kết nối với Zalo. Tin nhắn mới có thể chưa cập nhật." : null;

  return (
    <div className={styles.app}>
      <Rail />
      <div className={styles.main}>
        {banner && <div className={styles.banner}>{banner}</div>}
        {syncStatus && <div className={styles.sync}>{syncStatus}</div>}
        <div className={styles.body}>
          {page === "chat" ? (
            <>
              <ConversationList />
              <ChatView key={current ?? "none"} />
              {current && infoOpen && <InfoPanel />}
            </>
          ) : (
            <Contacts />
          )}
        </div>
      </div>
      {lightbox && <Lightbox />}
      {forwardMsg && <ForwardDialog />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
