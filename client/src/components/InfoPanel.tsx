import { useEffect, useState } from "react";
import { Bell, BellOff, Pin, PinOff, EyeOff, Eye, LogOut, Trash2, ChevronDown, ChevronRight, Users, Image as ImageIcon, FileText, Link as LinkIcon, Pencil, UserPlus, Camera, Copy, UserMinus, Shield, ShieldOff, Crown } from "lucide-react";
import { api, mediaUrl } from "../api";
import { useCurrent, useStore } from "../store";
import type { MessageView } from "../types";
import { copyText, fmtDate, fmtSize } from "../util";
import Avatar from "./Avatar";
import FileIcon from "./FileIcon";
import PickUsersDialog from "./PickUsersDialog";
import { useContextMenu } from "./ContextMenu";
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
  const [addDlg, setAddDlg] = useState(false);
  const [glink, setGlink] = useState<{ link?: string; enabled: number } | null>(null);
  const menu = useContextMenu();

  useEffect(() => {
    if (!c) return;
    api.media(c.key, "photo").then(setPhotos).catch(() => setPhotos([]));
    api.media(c.key, "file").then(setFiles).catch(() => setFiles([]));
    api.media(c.key, "link").then(setLinks).catch(() => setLinks([]));
  }, [c?.key]);

  useEffect(() => {
    setGlink(null);
    if (c?.type === 1) {
      api.groupLink(c.id).then(setGlink).catch(() => setGlink(null));
      // nhóm lớn lúc bootstrap chỉ có memberIds → nạp hồ sơ thành viên khi mở panel (hub sẽ emit conversation_update)
      if (!c.group?.members?.length) api.group(c.id).catch(() => {});
    }
  }, [c?.key]);

  if (!c) return null;
  const isGroup = c.type === 1;
  const g = c.group;
  const err = (e: Error) => showToast(e.message);
  const toggle = (k: keyof typeof open) => setOpen({ ...open, [k]: !open[k] });
  const isOwner = !!g && g.creatorId === me?.id;
  const isAdmin = isOwner || !!g?.adminIds?.includes(me?.id ?? "");
  const changeAvatar = (f?: File) => { if (f) api.groupAvatar(c.id, f).then(() => showToast("Đã đổi ảnh nhóm")).catch(err); };
  const memberMenu = (e: React.MouseEvent, m: { id: string; name: string }) => {
    if (!g || m.id === me?.id || !isAdmin) return;
    e.preventDefault();
    const deputy = g.adminIds?.includes(m.id);
    menu.open(e, [
      ...(isOwner ? [
        { label: deputy ? "Gỡ phó nhóm" : "Bổ nhiệm phó nhóm", icon: deputy ? <ShieldOff size={16} /> : <Shield size={16} />, onClick: () => api.groupAdmins(c.id, deputy ? { remove: [m.id] } : { add: [m.id] }).catch(err) },
        { label: "Chuyển quyền trưởng nhóm", icon: <Crown size={16} />, onClick: () => confirm(`Chuyển quyền trưởng nhóm cho ${m.name}? Bạn sẽ thành phó nhóm.`) && api.groupOwner(c.id, m.id).catch(err) },
        { sep: true, label: "" },
      ] : []),
      { label: "Mời ra khỏi nhóm", icon: <UserMinus size={16} />, danger: true, onClick: () => confirm(`Mời ${m.name} ra khỏi nhóm?`) && api.groupMembers(c.id, { remove: [m.id] }).catch(err) },
    ]);
  };

  return (
    <aside className={styles.panel}>
      <div className={styles.title}>{isGroup ? "Thông tin nhóm" : "Thông tin hội thoại"}</div>
      <div className={styles.body}>
        <div className={styles.profile}>
          <div className={styles.avatarWrap}>
            <Avatar src={c.avatar} mosaic={c.avatarMosaic} name={c.name} size={64} group={isGroup} />
            {isGroup && <label className={styles.avatarEdit} title="Đổi ảnh nhóm"><Camera size={14} /><input type="file" accept="image/*" hidden onChange={(e) => changeAvatar(e.target.files?.[0])} /></label>}
          </div>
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
            <button className={styles.quickBtn} onClick={() => setAddDlg(true)}>
              <UserPlus size={20} /><span>Thêm thành viên</span>
            </button>
          )}
        </div>

        {isGroup && g && (
          <Section title={`Thành viên (${g.totalMember ?? g.members.length})`} icon={<Users size={16} />} open={open.members} onToggle={() => toggle("members")}>
            <div className={styles.members}>
              {g.members.map((m) => (
                <div key={m.id} className={styles.member} onContextMenu={(e) => memberMenu(e, m)} title={isAdmin && m.id !== me?.id ? "Chuột phải: quản lý thành viên" : undefined}>
                  <Avatar src={m.avatar} name={m.name} size={36} />
                  <span className="ellipsis">{m.name}{m.id === me?.id ? " (Bạn)" : ""}</span>
                  {g.creatorId === m.id ? <span className={styles.role}>Trưởng nhóm</span> : g.adminIds?.includes(m.id) ? <span className={styles.role}>Phó nhóm</span> : null}
                </div>
              ))}
              {g.members.length < (g.totalMember ?? 0) && <div className={styles.more}>và {(g.totalMember ?? 0) - g.members.length} thành viên khác</div>}
            </div>
          </Section>
        )}

        {isGroup && (
          <Section title="Link tham gia nhóm" icon={<LinkIcon size={16} />} open={true} onToggle={() => {}}>
            {glink?.enabled && glink.link ? (
              <div className={styles.glink}>
                <a className="ellipsis" href={glink.link} target="_blank" rel="noreferrer">{glink.link}</a>
                <button className="icon-btn" title="Sao chép link" onClick={() => void copyText(glink.link!).then((ok) => showToast(ok ? "Đã sao chép link" : "Không sao chép được"))}><Copy size={16} /></button>
                {isAdmin && <button className="btn" onClick={() => api.setGroupLink(c.id, false).then(setGlink).catch(err)}>Tắt</button>}
              </div>
            ) : (
              <div className={styles.glink}>
                <span className={styles.none}>{glink ? "Link tham gia đang tắt" : "Đang tải..."}</span>
                {isAdmin && glink && <button className="btn" onClick={() => api.setGroupLink(c.id, true).then(setGlink).catch(err)}>Bật</button>}
              </div>
            )}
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
      {menu.el}
      {addDlg && g && (
        <PickUsersDialog title="Thêm thành viên" okLabel="Thêm" exclude={g.memberIds ?? g.members.map((m) => m.id)}
          onOk={(ids) => api.groupMembers(c.id, { add: ids }).then(() => showToast(`Đã thêm ${ids.length} thành viên`)).catch(err)} onClose={() => setAddDlg(false)} />
      )}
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
