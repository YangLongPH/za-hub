import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown } from "lucide-react";
import { useStore } from "../store";
import type { Conversation, MessageView } from "../types";
import { dayLabel, sameDay } from "../util";
import MessageItem from "./MessageItem";
import styles from "./MessageList.module.css";

interface Props { conv: Conversation; highlight?: string }

type Row =
  | { kind: "day"; ts: number; key: string }
  | { kind: "msg"; m: MessageView; first: boolean; last: boolean; showStatus: boolean; key: string };

export default function MessageList({ conv, highlight }: Props) {
  const thread = useStore((s) => s.messages[conv.key]);
  const loadMessages = useStore((s) => s.loadMessages);
  const typing = useStore((s) => s.typing[conv.key]);
  const me = useStore((s) => s.me);
  const runSync = useStore((s) => s.runSync);
  const syncing = useStore((s) => s.syncing);
  const ref = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [newCount, setNewCount] = useState(0);
  const prevLen = useRef(0);
  const prevHeight = useRef(0);
  const prevFirst = useRef<string | undefined>(undefined);
  const loadingOlder = useRef(false);

  const list = thread?.list ?? [];
  const filtered = useMemo(() => {
    if (!highlight?.trim()) return list;
    const q = highlight.toLowerCase();
    return list.filter((m) => (m.text ?? "").toLowerCase().includes(q) || m.media?.fileName?.toLowerCase().includes(q));
  }, [list, highlight]);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    let lastSelfIdx = -1;
    filtered.forEach((m, i) => { if (m.isSelf && m.kind !== "system") lastSelfIdx = i; });
    filtered.forEach((m, i) => {
      const prev = filtered[i - 1], next = filtered[i + 1];
      if (!prev || !sameDay(prev.ts, m.ts)) out.push({ kind: "day", ts: m.ts, key: `d${m.ts}` });
      const sameGroup = (a?: MessageView, b?: MessageView) =>
        !!a && !!b && a.from === b.from && a.kind !== "system" && b.kind !== "system" && sameDay(a.ts, b.ts) && Math.abs(a.ts - b.ts) < 5 * 60_000;
      out.push({ kind: "msg", m, first: !sameGroup(prev, m), last: !sameGroup(m, next), showStatus: i === lastSelfIdx, key: m.msgId || m.cliMsgId });
    });
    return out;
  }, [filtered]);

  // giữ vị trí khi load thêm tin cũ ở trên; cuộn xuống đáy khi tin mới và đang ở đáy
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (list.length !== prevLen.current) {
      const prepended = prevLen.current > 0 && list.length > prevLen.current && list[0]?.msgId !== prevFirst.current;
      if (prepended) {
        // tin cũ chèn lên đầu → giữ nguyên vị trí đang xem
        el.scrollTop += el.scrollHeight - prevHeight.current;
      } else {
        const added = list.length - prevLen.current;
        const lastIsSelf = list[list.length - 1]?.isSelf;
        if (atBottom || lastIsSelf || prevLen.current === 0) el.scrollTop = el.scrollHeight;
        else if (added > 0) setNewCount((n) => n + added);
      }
    }
    loadingOlder.current = false;
    prevLen.current = list.length;
    prevFirst.current = list[0]?.msgId;
    prevHeight.current = el.scrollHeight;
  }, [list, atBottom]);

  useEffect(() => { if (atBottom) setNewCount(0); }, [atBottom]);
  useEffect(() => {
    const el = ref.current;
    if (el && typing?.length && atBottom) el.scrollTop = el.scrollHeight;
  }, [typing, atBottom]);

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    setAtBottom(bottom);
    if (el.scrollTop < 120 && thread?.hasMore && !thread.loading && list.length) {
      loadingOlder.current = true;
      prevHeight.current = el.scrollHeight;
      void loadMessages(conv.key, true);
    }
  };

  const scrollBottom = () => { const el = ref.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" }); };

  return (
    <div className={styles.wrap}>
      <div ref={ref} className={styles.list} onScroll={onScroll}>
        {thread?.loading && <div className="spinner" />}
        {!thread?.loading && thread?.loaded && !thread.hasMore && list.length > 0 && (
          <div className={styles.start}>Bắt đầu cuộc trò chuyện</div>
        )}
        {thread?.loaded && list.length === 0 && (
          <div className={styles.emptyThread}>
            <div className={styles.emptyTitle}>Chưa có tin nhắn</div>
            <div>Hãy gửi lời chào tới {conv.name}</div>
            <div className={styles.emptyHint}>Tin nhắn cũ nằm trên điện thoại. <button className={styles.emptyBtn} disabled={syncing} onClick={() => void runSync()}>{syncing ? "Đang đồng bộ..." : "Đồng bộ tin nhắn"}</button></div>
          </div>
        )}
        {rows.map((r) =>
          r.kind === "day" ? (
            <div key={r.key} className={styles.day}><span>{dayLabel(r.ts)}</span></div>
          ) : (
            <MessageItem key={r.key} m={r.m} conv={conv} first={r.first} last={r.last} showStatus={r.showStatus} meId={me?.id ?? ""} />
          ),
        )}
        {!!typing?.length && (
          <div className={styles.typingRow}>
            <span className={styles.typingBubble}><i /><i /><i /></span>
            <span>{typing.map((t) => t.name).join(", ")} đang soạn tin</span>
          </div>
        )}
      </div>
      {!atBottom && (
        <button className={styles.jump} onClick={scrollBottom}>
          {newCount > 0 ? `${newCount} tin nhắn mới` : null} <ArrowDown size={16} />
        </button>
      )}
    </div>
  );
}
