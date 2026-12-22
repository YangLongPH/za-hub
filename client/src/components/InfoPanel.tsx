import { useEffect, useState } from "react";
import { Bell, BellOff, Pin, PinOff, EyeOff, Eye, LogOut, Trash2, ChevronDown, ChevronRight, Users, Image as ImageIcon, FileText, Link as LinkIcon, Pencil, UserPlus } from "lucide-react";
import { api, mediaUrl } from "../api";
import { useCurrent, useStore } from "../store";
import type { MessageView } from "../types";
import { fmtDate, fmtSize } from "../util";
import Avatar from "./Avatar";
import FileIcon from "./FileIcon";
import styles from "./InfoPanel.module.css";

export default function InfoPanel() {
  const c = useCurrent();
  const me = useStore((s) => s.me);
  const showToast = useStore((s) => s.showToast);
  const setLightbox = useStore((s) => s.setLightbox);
  const [photos, setPhotos] = useState<MessageView[]>([]);
  const [files, setFiles] = useState<MessageView[]>([]);
  const [links, setLinks] = useState<MessageView[]>([]);
  const [open, setOpen] = useState({ members: true, photos: true, files: true, links: false });

  useEffect(() => {
    if (!c) return;
    api.media(c.key, "photo").then(setPhotos).catch(() => setPhotos([]));
    api.media(c.key, "file").then(setFiles).catch(() => setFiles([]));
    api.media(c.key, "link").then(setLinks).catch(() => setLinks([]));
  }, [c?.key]);

  if (!c) return null;
  const isGroup = c.type === 1;
  const g = c.group;
  const err = (e: Error) => showToast(e.message);
  const toggle = (k: keyof typeof open) => setOpen({ ...open, [k]: !open[k] });

  return (
    <aside className={styles.panel}>
      <div className={styles.title}>{isGroup ? "Thông tin nhóm" : "Thông tin hội thoại"}</div>
      <div className={styles.body}>
        <div className={styles.profile}>
          <Avatar src={c.avatar} mosaic={c.avatarMosaic} name={c.name} size={64} group={isGroup} />
          <div className={styles.name}>{c.name} {isGroup && <button className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => { const n = prompt("Tên nhóm mới", c.name); if (n && n !== c.name) api.groupName(c.id, n).catch(err); }}><Pencil size={14} /></button>}</div>
          {!isGroup && c.user?.phone && <div className={styles.sub}>{c.user.phone}</div>}
          {!isGroup && c.user && !c.user.isFriend && (
            <button className="btn primary" style={{ marginTop: 8 }} onClick={() => api.friendRequest(c.id, `Xin chào, mình là ${me?.name ?? ""}`).then(() => showToast("Đã gửi lời mời kết bạn")).catch(err)}>
              <UserPlus size={14} /> Kết bạn
            </button>
          )}
        </div>
        <div className={styles.quick}>
          <button className={styles.quickBtn} onClick={() => api.mute(c.key, !c.muted).catch(err)}>
            {c.muted ? <Bell size={20} /> : <BellOff size={20} />}<span>{c.muted ? "Bật thông báo" : "Tắt thông báo"}</span>
          </button>
          <button className={styles.quickBtn} onClick={() => api.pin(c.key, !c.pinned).catch(err)}>
            {c.pinned ? <PinOff size={20} /> : <Pin size={20} />}<span>{c.pinned ? "Bỏ ghim" : "Ghim hội thoại"}</span>
          </button>
          {isGroup && (
            <button className={styles.quickBtn} onClick={() => showToast("Thêm thành viên: chọn từ Danh bạ (chưa hỗ trợ)")}>
              <UserPlus size={20} /><span>Thêm thành viên</span>
            </button>
          )}
        </div>

        {isGroup && g && (
          <Section title={`Thành viên (${g.totalMember ?? g.members.length})`} icon={<Users size={16} />} open={open.members} onToggle={() => toggle("members")}>
            <div className={styles.members}>
              {g.members.map((m) => (
                <div key={m.id} className={styles.member}>
                  <Avatar src={m.avatar} name={m.name} size={36} />
                  <span className="ellipsis">{m.name}{m.id === me?.id ? " (Bạn)" : ""}</span>
                  {g.creatorId === m.id ? <span className={styles.role}>Trưởng nhóm</span> : g.adminIds?.includes(m.id) ? <span className={styles.role}>Phó nhóm</span> : null}
                </div>
              ))}
              {g.members.length < (g.totalMember ?? 0) && <div className={styles.more}>và {(g.totalMember ?? 0) - g.members.length} thành viên khác</div>}
            </div>
          </Section>
        )}

        <Section title="Ảnh/Video" icon={<ImageIcon size={16} />} open={open.photos} onToggle={() => toggle("photos")}>
          {photos.length === 0 ? <div className={styles.none}>Chưa có ảnh/video</div> : (
            <div className={styles.grid}>
              {photos.slice(0, 12).map((m) => (
                <img key={m.msgId} src={mediaUrl(m.media?.thumb ?? m.media?.url)} alt="" onClick={() => setLightbox({ url: m.media?.hdUrl ?? m.media?.url ?? "", list: photos.map((p) => p.media?.hdUrl ?? p.media?.url ?? ""), index: photos.indexOf(m) })} />
              ))}
            </div>
          )}
        </Section>

        <Section title="File" icon={<FileText size={16} />} open={open.files} onToggle={() => toggle("files")}>
          {files.length === 0 ? <div className={styles.none}>Chưa có file</div> : files.slice(0, 10).map((m) => (
            <a key={m.msgId} className={styles.file} href={mediaUrl(m.media?.url)} target="_blank" rel="noreferrer">
              <FileIcon name={m.media?.fileName} size={32} />
              <div className={styles.fileBody}>
                <div className="ellipsis">{m.media?.fileName}</div>
                <div className={styles.fileMeta}>{fmtSize(m.media?.fileSize)} · {fmtDate(m.ts)}</div>
              </div>
            </a>
          ))}
        </Section>

        <Section title="Link" icon={<LinkIcon size={16} />} open={open.links} onToggle={() => toggle("links")}>
          {links.length === 0 ? <div className={styles.none}>Chưa có link</div> : links.slice(0, 10).map((m) => (
            <a key={m.msgId} className={styles.link} href={m.link?.href} target="_blank" rel="noreferrer">
              <div className="ellipsis">{m.link?.title || m.link?.href}</div>
              <div className={`${styles.fileMeta} ellipsis`}>{m.link?.href}</div>
            </a>
          ))}
        </Section>

        <div className={styles.danger}>
          <button className={styles.dangerBtn} onClick={() => api.hide(c.key, !c.hidden).catch(err)}>
            {c.hidden ? <Eye size={16} /> : <EyeOff size={16} />} {c.hidden ? "Bỏ ẩn trò chuyện" : "Ẩn trò chuyện"}
          </button>
          <button className={`${styles.dangerBtn} ${styles.red}`} onClick={() => confirm("Xoá toàn bộ lịch sử trò chuyện?") && api.deleteChat(c.key).catch(err)}>
            <Trash2 size={16} /> Xoá lịch sử trò chuyện
          </button>
          {isGroup && (
            <button className={`${styles.dangerBtn} ${styles.red}`} onClick={() => confirm(`Rời nhóm ${c.name}?`) && api.leaveGroup(c.id).then(() => useStore.getState().select(null)).catch(err)}>
              <LogOut size={16} /> Rời nhóm
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}

function Section({ title, icon, open, onToggle, children }: { title: string; icon: React.ReactNode; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <div className={styles.section}>
      <button className={styles.sectionHead} onClick={onToggle}>
        <span className={styles.sectionTitle}>{icon} {title}</span>
        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
      </button>
      {open && <div className={styles.sectionBody}>{children}</div>}
    </div>
  );
}
