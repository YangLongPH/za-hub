import { memo, useState } from "react";
import { Reply, Forward, Copy, Undo2, Trash2, Download, Play, MapPin, ThumbsUp, Check, CheckCheck, CheckSquare } from "lucide-react";
import { api, mediaUrl } from "../api";
import { useStore } from "../store";
import type { Conversation, MessageView } from "../types";
import { copyText, fmtDuration, fmtSize, fmtTime, QUICK_REACTIONS, reactionEmoji } from "../util";
import Avatar from "./Avatar";
import RichText from "./RichText";
import FileIcon from "./FileIcon";
import { useContextMenu } from "./ContextMenu";
import styles from "./MessageItem.module.css";

interface Props { m: MessageView; conv: Conversation; first: boolean; last: boolean; showStatus: boolean; meId: string }

function MessageItem({ m, conv, first, last, showStatus, meId }: Props) {
  const menu = useContextMenu();
  const setQuote = useStore((s) => s.setQuote);
  const setForward = useStore((s) => s.setForward);
  const setLightbox = useStore((s) => s.setLightbox);
  const showToast = useStore((s) => s.showToast);
  const [reactOpen, setReactOpen] = useState(false);
  const selected = useStore((s) => s.selected);
  const toggleSelected = useStore((s) => s.toggleSelected);
  const setSelecting = useStore((s) => s.setSelecting);
  const isGroup = conv.type === 1;
  const selecting = selected != null;

  if (m.kind === "system") {
    return <div className={styles.system}><span>{m.text}</span></div>;
  }

  const myReaction = m.reactions?.find((r) => r.uids.includes(meId))?.icon;
  const react = (icon: string) => {
    setReactOpen(false);
    api.reaction(m.msgId, myReaction === icon ? "" : icon).catch((e) => showToast(e.message));
  };

  const onContext = (e: React.MouseEvent) => {
    const items = [
      { label: "Trả lời", icon: <Reply size={16} />, onClick: () => setQuote(m), disabled: m.undone },
      { label: "Chuyển tiếp", icon: <Forward size={16} />, onClick: () => setForward(m), disabled: m.undone },
      ...(m.text ? [{ label: "Copy tin nhắn", icon: <Copy size={16} />, onClick: () => void copyText(m.text ?? "").then((ok) => showToast(ok ? "Đã sao chép" : "Không sao chép được")) }] : []),
      ...(m.media?.url ? [{ label: "Tải xuống", icon: <Download size={16} />, onClick: () => window.open(mediaUrl(m.media!.url), "_blank") }] : []),
      { label: "Chọn nhiều tin nhắn", icon: <CheckSquare size={16} />, onClick: () => { setSelecting(true); toggleSelected(m.msgId); } },
      { sep: true, label: "" },
      ...(m.isSelf && !m.undone ? [{ label: "Thu hồi", icon: <Undo2 size={16} />, onClick: () => api.undo(m.msgId).catch((e) => showToast(e.message)) }] : []),
      { label: "Xoá chỉ ở phía tôi", icon: <Trash2 size={16} />, danger: true, onClick: () => api.deleteMessage(m.msgId).catch((e) => showToast(e.message)) },
    ];
    menu.open(e, items);
  };

  const bare = (m.kind === "sticker" || m.kind === "gif") && !m.undone; // không bubble
  const showName = isGroup && !m.isSelf && first;

  return (
    <div
      className={`${styles.row} ${m.isSelf ? styles.self : ""} ${first ? styles.first : ""} ${last ? styles.last : ""} ${selecting ? styles.selecting : ""} ${selected?.has(m.msgId) ? styles.selectedRow : ""}`}
      onClick={selecting ? () => toggleSelected(m.msgId) : undefined}
    >
      {selecting && <input type="checkbox" className={styles.selectBox} checked={!!selected?.has(m.msgId)} readOnly />}
      <div className={styles.avatarCol}>
        {!m.isSelf && first ? <Avatar src={senderAvatar(m, conv)} name={m.fromName} size={40} /> : null}
      </div>
      <div className={styles.bubbleCol}>
        {showName && <div className={styles.sender}>{m.fromName}</div>}
        <div className={styles.bubbleWrap}>
          <div
            className={`${styles.bubble} ${bare ? styles.bare : ""} ${m.undone ? styles.undone : ""} ${m.kind === "photo" || m.kind === "video" ? styles.mediaBubble : ""}`}
            onContextMenu={onContext}
          >
            {m.quote && !m.undone && (
              <div className={styles.quote}>
                {m.quote.thumb && <img src={mediaUrl(m.quote.thumb)} alt="" className={styles.quoteThumb} />}
                <div className={styles.quoteBody}>
                  <div className={styles.quoteName}>{m.quote.fromName}</div>
                  <div className={`${styles.quoteText} ellipsis`}>{m.quote.text || `[${quoteKindLabel(m.quote.kind)}]`}</div>
                </div>
              </div>
            )}
            <Body m={m} onImage={(url, hd) => setLightbox({ url: hd ?? url })} />
            {!bare && !m.undone && (
              <div className={styles.time}>{fmtTime(m.ts)}{m.kind !== "text" && m.text && m.kind !== "file" ? "" : ""}</div>
            )}
          </div>
          {!m.undone && (
            <div className={styles.hover} onMouseLeave={() => setReactOpen(false)}>
              <button className={styles.hoverBtn} title="Trả lời" onClick={() => setQuote(m)}><Reply size={14} /></button>
              <button className={styles.hoverBtn} title="Chuyển tiếp" onClick={() => setForward(m)}><Forward size={14} /></button>
              <div className={styles.reactWrap}>
                <button className={styles.hoverBtn} title="Bày tỏ cảm xúc" onMouseEnter={() => setReactOpen(true)} onClick={() => react("/-strong")}>
                  <ThumbsUp size={14} />
                </button>
                {reactOpen && (
                  <div className={styles.reactPicker}>
                    {QUICK_REACTIONS.map(([icon, emoji]) => (
                      <button key={icon} className={`${styles.reactOpt} ${myReaction === icon ? styles.reactMine : ""}`} onClick={() => react(icon)}>{emoji}</button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
          {m.reactions?.length > 0 && !m.undone && (
            <div className={styles.reactions} onClick={() => react(myReaction ?? "/-strong")}>
              {m.reactions.slice(0, 3).map((r) => <span key={r.icon}>{reactionEmoji(r.icon)}</span>)}
              {m.reactions.reduce((n, r) => n + r.count, 0) > 1 && <span className={styles.reactCount}>{m.reactions.reduce((n, r) => n + r.count, 0)}</span>}
            </div>
          )}
        </div>
        {showStatus && m.isSelf && <Status m={m} isGroup={isGroup} />}
      </div>
      {menu.el}
    </div>
  );
}

function senderAvatar(m: MessageView, conv: Conversation) {
  if (m.fromAvatar) return m.fromAvatar;
  if (conv.type === 0) return conv.avatar;
  return conv.group?.members?.find((x) => x.id === m.from)?.avatar;
}

function quoteKindLabel(k: string) {
  return ({ photo: "Hình ảnh", sticker: "Sticker", file: "File", video: "Video", voice: "Tin nhắn thoại", gif: "GIF", link: "Liên kết", card: "Danh thiếp", location: "Vị trí" } as Record<string, string>)[k] ?? "Tin nhắn";
}

function Status({ m, isGroup }: { m: MessageView; isGroup: boolean }) {
  const label = m.status === "sending" ? "Đang gửi" : m.status === "failed" ? "Gửi lỗi" : m.status === "seen"
    ? (isGroup && m.seenBy?.length ? `${m.seenBy.length} người đã xem` : "Đã xem") : m.status === "delivered" ? "Đã nhận" : "Đã gửi";
  return (
    <div className={`${styles.status} ${m.status === "failed" ? styles.failed : ""} ${m.status === "seen" ? styles.seen : ""}`}>
      {m.status === "seen" ? <CheckCheck size={12} /> : m.status === "sending" ? null : <Check size={12} />} {label}
    </div>
  );
}

function Body({ m, onImage }: { m: MessageView; onImage: (url: string, hd?: string) => void }) {
  if (m.undone || m.kind === "undo") return <span className={styles.undoneText}>Tin nhắn đã được thu hồi</span>;
  switch (m.kind) {
    case "text":
      return <RichText text={m.text ?? ""} styles={m.styles} mentions={m.mentions} />;
    case "photo": {
      const w = m.media?.width ?? 320, h = m.media?.height ?? 240;
      const maxW = 320, scale = Math.min(1, maxW / w, 360 / h);
      return (
        <div>
          <img
            src={mediaUrl(m.media?.thumb ?? m.media?.url)} alt="" className={styles.photo}
            style={{ width: Math.round(w * scale), height: Math.round(h * scale) }}
            onClick={() => onImage(m.media?.url ?? "", m.media?.hdUrl)} loading="lazy"
          />
          {m.text && <div className={styles.caption}><RichText text={m.text} mentions={m.mentions} /></div>}
        </div>
      );
    }
    case "sticker":
      return <img src={mediaUrl(m.sticker?.webp ?? m.sticker?.url ?? m.media?.url)} alt="sticker" className={styles.sticker} loading="lazy" />;
    case "gif":
      return <img src={mediaUrl(m.media?.url)} alt="gif" className={styles.gif} loading="lazy" style={{ maxWidth: 260 }} />;
    case "video":
      return (
        <div className={styles.video} onClick={() => window.open(mediaUrl(m.media?.url), "_blank")}>
          {m.media?.thumb ? <img src={mediaUrl(m.media.thumb)} alt="" /> : <div className={styles.videoPh} />}
          <span className={styles.playBtn}><Play size={22} fill="#fff" /></span>
          {m.media?.duration ? <span className={styles.videoDur}>{fmtDuration(m.media.duration)}</span> : null}
        </div>
      );
    case "voice":
      return (
        <div className={styles.voice}>
          <audio controls src={mediaUrl(m.media?.url)} preload="none" />
          {m.media?.duration ? <span>{fmtDuration(m.media.duration)}</span> : null}
        </div>
      );
    case "file":
      return (
        <a className={styles.file} href={mediaUrl(m.media?.url)} target="_blank" rel="noreferrer" download={m.media?.fileName}>
          <FileIcon name={m.media?.fileName ?? m.text} size={42} />
          <div className={styles.fileBody}>
            <div className={`${styles.fileName} ellipsis`}>{m.media?.fileName ?? m.text}</div>
            <div className={styles.fileMeta}>{fmtSize(m.media?.fileSize)}</div>
          </div>
          <Download size={18} className={styles.fileDl} />
        </a>
      );
    case "link":
      return (
        <div>
          {m.text && m.text !== m.link?.href && <div className={styles.linkText}><RichText text={m.text} /></div>}
          <a className={styles.linkCard} href={m.link?.href} target="_blank" rel="noreferrer noopener">
            {m.link?.thumb && <img src={mediaUrl(m.link.thumb)} alt="" className={styles.linkThumb} />}
            <div className={styles.linkBody}>
              <div className={`${styles.linkTitle} ellipsis`}>{m.link?.title || m.link?.href}</div>
              {m.link?.description && <div className={styles.linkDesc}>{m.link.description}</div>}
              <div className={`${styles.linkHost} ellipsis`}>{host(m.link?.href)}</div>
            </div>
          </a>
        </div>
      );
    case "card":
      return (
        <div className={styles.card}>
          <Avatar src={m.card?.avatar} name={m.card?.name} size={48} />
          <div>
            <div className={styles.cardName}>{m.card?.name}</div>
            <div className={styles.cardSub}>{m.card?.phone ?? "Danh thiếp Zalo"}</div>
          </div>
        </div>
      );
    case "location":
      return (
        <a className={styles.location} href={`https://maps.google.com/?q=${m.location?.lat},${m.location?.lng}`} target="_blank" rel="noreferrer">
          <MapPin size={28} color="var(--red)" />
          <div><div className={styles.cardName}>{m.location?.title ?? m.text ?? "Vị trí"}</div><div className={styles.cardSub}>{`${m.location?.lat}, ${m.location?.lng}`}</div></div>
        </a>
      );
    default:
      return <span className={styles.unknown}>{m.text || "[Tin nhắn chưa hỗ trợ hiển thị]"}</span>;
  }
}

function host(u?: string) { try { return u ? new URL(u).host : ""; } catch { return u ?? ""; } }

export default memo(MessageItem);
