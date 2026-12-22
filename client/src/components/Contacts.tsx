import { useMemo, useState } from "react";
import { Search, Users, UserPlus, Contact, ChevronDown, Check, X } from "lucide-react";
import { api } from "../api";
import { useStore, type ContactsTab } from "../store";
import type { GroupView, UserView } from "../types";
import { matchText, removeDiacritics } from "../util";
import Avatar from "./Avatar";
import styles from "./Contacts.module.css";

export default function Contacts() {
  const tab = useStore((s) => s.contactsTab);
  const setTab = useStore((s) => s.setContactsTab);
  const friends = useStore((s) => s.friends);
  const groups = useStore((s) => s.groups);
  const requests = useStore((s) => s.requests);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);

  const nav: { id: ContactsTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: "friends", label: "Danh sách bạn bè", icon: <Contact size={20} /> },
    { id: "groups", label: "Danh sách nhóm và cộng đồng", icon: <Users size={20} /> },
    { id: "requests", label: "Lời mời kết bạn", icon: <UserPlus size={20} />, count: requests.received.length },
  ];

  return (
    <>
      <aside className={styles.side}>
        <div className={styles.top}>
          <div className="search-input" style={{ flex: 1 }}>
            <Search size={16} color="var(--muted)" />
            <input placeholder="Tìm kiếm" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <button className="icon-btn" title="Tạo nhóm" onClick={() => setCreating(true)}><Users size={18} /></button>
        </div>
        {nav.map((n) => (
          <button key={n.id} className={`${styles.nav} ${tab === n.id ? styles.navActive : ""}`} onClick={() => setTab(n.id)}>
            {n.icon}<span>{n.label}</span>{n.count ? <span className="badge">{n.count}</span> : null}
          </button>
        ))}
      </aside>
      <section className={styles.main}>
        {tab === "friends" && <FriendList friends={friends} q={q} />}
        {tab === "groups" && <GroupList groups={groups} q={q} />}
        {tab === "requests" && <Requests requests={requests} />}
      </section>
      {creating && <CreateGroup friends={friends} onClose={() => setCreating(false)} />}
    </>
  );
}

function FriendList({ friends, q }: { friends: UserView[]; q: string }) {
  const openThread = useStore((s) => s.openThread);
  const groupsByLetter = useMemo(() => {
    const list = friends.filter((f) => !q || matchText(f.name, q) || (f.phone ?? "").includes(q)).sort((a, b) => a.name.localeCompare(b.name, "vi"));
    const map = new Map<string, UserView[]>();
    for (const f of list) {
      const letter = removeDiacritics(f.name.trim()[0] ?? "#").toUpperCase();
      const k = /[A-Z]/.test(letter) ? letter : "#";
      map.set(k, [...(map.get(k) ?? []), f]);
    }
    return [...map.entries()];
  }, [friends, q]);

  return (
    <div className={styles.page}>
      <div className={styles.pageHead}><Contact size={20} /> Danh sách bạn bè</div>
      <div className={styles.pageBody}>
        <div className={styles.count}>Bạn bè ({friends.length})</div>
        {groupsByLetter.map(([letter, list]) => (
          <div key={letter}>
            <div className={styles.letter}>{letter}</div>
            {list.map((f) => (
              <button key={f.id} className={styles.item} onClick={() => openThread(0, f.id, { name: f.name, avatar: f.avatar, user: f })}>
                <Avatar src={f.avatar} name={f.name} size={44} online={f.isActive === 1} />
                <span className={styles.itemName}>{f.name}</span>
              </button>
            ))}
          </div>
        ))}
        {groupsByLetter.length === 0 && <div className="empty">Không có bạn bè nào</div>}
      </div>
    </div>
  );
}

function GroupList({ groups, q }: { groups: GroupView[]; q: string }) {
  const openThread = useStore((s) => s.openThread);
  const list = groups.filter((g) => !q || matchText(g.name, q)).sort((a, b) => a.name.localeCompare(b.name, "vi"));
  return (
    <div className={styles.page}>
      <div className={styles.pageHead}><Users size={20} /> Danh sách nhóm và cộng đồng</div>
      <div className={styles.pageBody}>
        <div className={styles.count}>Nhóm và cộng đồng ({groups.length}) <span className={styles.sort}>Sắp xếp theo tên <ChevronDown size={14} /></span></div>
        {list.map((g) => (
          <button key={g.id} className={styles.item} onClick={() => openThread(1, g.id, { name: g.name, avatar: g.avatar, group: g })}>
            <Avatar src={g.avatar} mosaic={g.avatarMosaic} name={g.name} size={44} group />
            <div>
              <div className={styles.itemName}>{g.name}</div>
              <div className={styles.itemSub}><Users size={12} /> {g.totalMember ?? g.memberIds?.length ?? 0} thành viên</div>
            </div>
          </button>
        ))}
        {list.length === 0 && <div className="empty">Không có nhóm nào</div>}
      </div>
    </div>
  );
}

function Requests({ requests }: { requests: { received: UserView[]; sent: UserView[] } }) {
  const showToast = useStore((s) => s.showToast);
  const loadContacts = useStore((s) => s.loadContacts);
  const act = (fn: Promise<unknown>) => fn.then(() => loadContacts()).catch((e) => showToast(e.message));
  return (
    <div className={styles.page}>
      <div className={styles.pageHead}><UserPlus size={20} /> Lời mời kết bạn</div>
      <div className={styles.pageBody}>
        <div className={styles.count}>Lời mời đã nhận ({requests.received.length})</div>
        <div className={styles.cards}>
          {requests.received.map((u) => (
            <div key={u.id} className={styles.card}>
              <Avatar src={u.avatar} name={u.name} size={44} />
              <div className={styles.cardBody}>
                <div className={styles.itemName}>{u.name}</div>
                <div className={styles.itemSub}>{u.status || "Muốn kết bạn"}</div>
                <div className={styles.cardActions}>
                  <button className="btn" onClick={() => act(api.rejectFriend(u.id))}><X size={14} /> Từ chối</button>
                  <button className="btn primary" onClick={() => act(api.acceptFriend(u.id))}><Check size={14} /> Đồng ý</button>
                </div>
              </div>
            </div>
          ))}
          {requests.received.length === 0 && <div className="empty">Không có lời mời nào</div>}
        </div>
        <div className={styles.count}>Lời mời đã gửi ({requests.sent.length})</div>
        <div className={styles.cards}>
          {requests.sent.map((u) => (
            <div key={u.id} className={styles.card}>
              <Avatar src={u.avatar} name={u.name} size={44} />
              <div className={styles.cardBody}>
                <div className={styles.itemName}>{u.name}</div>
                <div className={styles.itemSub}>Đang chờ phản hồi</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function CreateGroup({ friends, onClose }: { friends: UserView[]; onClose: () => void }) {
  const [name, setName] = useState("");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const showToast = useStore((s) => s.showToast);
  const list = friends.filter((f) => !q || matchText(f.name, q));
  const toggle = (id: string) => { const s = new Set(sel); s.has(id) ? s.delete(id) : s.add(id); setSel(s); };
  const create = async () => {
    setBusy(true);
    try {
      const g = await api.createGroup(name.trim(), [...sel]);
      await useStore.getState().loadContacts();
      await useStore.getState().loadConversations();
      useStore.getState().openThread(1, g.id, { name: g.name, avatar: g.avatar, group: g });
      onClose();
    } catch (e) { showToast((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">Tạo nhóm <button className="icon-btn" onClick={onClose}><X size={18} /></button></div>
        <div className="modal-body">
          <input className={styles.nameInput} placeholder="Nhập tên nhóm..." value={name} onChange={(e) => setName(e.target.value)} />
          <div className="search-input" style={{ marginTop: 10 }}>
            <Search size={14} color="var(--muted)" /><input placeholder="Nhập tên bạn bè" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className={styles.pickList}>
            {list.map((f) => (
              <label key={f.id} className={styles.pickItem}>
                <input type="checkbox" checked={sel.has(f.id)} onChange={() => toggle(f.id)} />
                <Avatar src={f.avatar} name={f.name} size={32} /><span className="ellipsis">{f.name}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={onClose}>Huỷ</button>
          <button className="btn primary" disabled={sel.size < 2 || busy} onClick={() => void create()}>Tạo nhóm ({sel.size})</button>
        </div>
      </div>
    </div>
  );
}
