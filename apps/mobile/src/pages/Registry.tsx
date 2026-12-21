import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { LogOut, RefreshCw } from "lucide-react";
import { api, message, type Session } from "../api";
import Results from "./Results";
import Brand from "../components/Brand";
import type { AssetCategory, AssetDTO } from "../offline";

type Item = Omit<AssetDTO, "photo_ids"> & { version: number };
interface RegistryData {
  assets: Item[];
  rooms: { id: string; label: string }[];
  movements: { asset_id: string; employee: string; created_at_server: string;
    from_room_id: string; to_room_id: string }[];
}

const categories: Record<AssetCategory, string> = {
  chair: "Стул", table: "Стол", monitor: "Монитор", computer: "Компьютер",
  projector: "Проектор", printer: "Принтер", other: "Другое",
};
const fields = {
  name: "Название", inventory_number: "Инвентарный номер",
  model: "Модель", serial_number: "Серийный номер",
} as const;

export default function Registry(props: { session: Session; signOut: () => void }) {
  const location = useLocation();
  return <RegistryContent key={location.key} {...props} />;
}

function RegistryContent({ session, signOut }: { session: Session; signOut: () => void }) {
  const [data, setData] = useState<RegistryData>();
  const { state } = useLocation();
  useEffect(() => {
    // Consume the navigation intent once. A reload must not reopen a processed finding.
    if (state?.finding || state?.assetId) {
      window.history.replaceState({ ...window.history.state, usr: null }, "");
    }
  }, [state]);
  const finding = session.role === "admin" ? state?.finding as
    { id: string; comment: string; room_id: string } | undefined : undefined;
  const [current, setCurrent] = useState<string>(finding ? "finding" : state?.assetId ?? "");
  const [showFindings, setShowFindings] = useState(false);
  const creating = current === "new" || current === "finding";
  const source = current === "finding" ? finding : undefined;
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const readOnly = session.role === "registry_reader";

  useEffect(() => {
    let active = true;
    void api<RegistryData>("/admin/registry", session.token).then(result => {
      if (active) setData(result);
    }).catch(e => { if (active) setError(message(e)); });
    return () => { active = false; };
  }, [revision, session.token]);

  function refresh() {
    setError("");
    setData(undefined);
    setRevision(v => v + 1);
  }

  async function save(event: FormEvent<HTMLFormElement>, item: Item) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const saved = creating
        ? await api<Item>("/admin/registry", session.token, { ...values, finding_id: source?.id })
        : await api<Item>("/admin/registry/" + item.id, session.token, { ...values, version: item.version });
      setCurrent(saved.id);
      if (creating) setQuery("");
      setNotice("Карточка сохранена. Выданные задания остались без изменений.");
      refresh();
    } catch (e) {
      setError(message(e));
    } finally { setBusy(false); }
  }

  const rooms = new Map(data?.rooms.map(r => [r.id, r.label]));
  const results = data?.assets.filter(a => [a.name, a.inventory_number, a.model, a.serial_number, rooms.get(a.room_id)]
    .join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const selected: Item | undefined = creating ? {
    id: current, version: 0, name: source?.comment.slice(0, 255) ?? "", inventory_number: "",
    model: null, serial_number: null, category: "other", room_id: source?.room_id ?? "",
  } : data?.assets.find(a => a.id === current);
  const history = data?.movements.filter(m => m.asset_id === current) ?? [];

  return <>
    <header className="topbar"><div className="topbar-inner admin-topbar">
      <Brand /><span className="account-name">{session.username}</span>
      <button className="btn btn-header" onClick={signOut}><LogOut size={17} /> Выйти</button>
    </div></header>
    <main className="admin-page list">
      {session.role === "admin" && <Link className="btn btn-back" to="/admin">← Журнал инвентаризации</Link>}
      {finding && <Link className="btn btn-back" to="/results">← К результатам инвентаризации</Link>}
      <div className="toolbar">
        <h1>Реестр объектов</h1>
        <button className="btn btn-secondary" aria-label="Обновить реестр" disabled={busy}
          onClick={() => { setNotice(""); refresh(); }}><RefreshCw size={18} /></button>
      </div>
      <p className="hint">{readOnly ? "Только чтение" : "Просмотр и редактирование"} · {data?.assets.length ?? "…"} объектов</p>
      {notice && <p role="status">{notice}</p>}
      {error && <p className="notice" role="alert">{error}</p>}
      {session.role === "admin" && !selected && <nav className="admin-links">
        <button className={showFindings ? "btn btn-secondary" : "btn btn-primary"}
          onClick={() => setShowFindings(false)}>Объекты</button>
        <button className={showFindings ? "btn btn-primary" : "btn btn-secondary"}
          onClick={() => setShowFindings(true)}>Находки</button>
      </nav>}
      {showFindings ? <Results session={session} findingsOnly key={revision} /> : data && selected ? <>
        <button className="btn btn-back" disabled={busy} onClick={() => { setCurrent(""); setNotice(""); setError(""); }}>← К списку объектов</button>
        <form className="card list registry-form" key={selected.id} onSubmit={e => void save(e, selected)}>
          <h2>{creating ? "Новый объект" : selected.name}</h2>
          {source && <p>Находка сотрудника · {source.comment}</p>}
          {Object.entries(fields).map(([field, label]) => <label key={field}>{label}
            <input name={field} maxLength={255} required={field === "name" || field === "inventory_number"}
              disabled={readOnly || busy} defaultValue={selected[field as keyof typeof fields] ?? ""} />
          </label>)}
          <label>Категория<select name="category" disabled={readOnly || busy} defaultValue={selected.category}>
            {Object.entries(categories).map(([v, text]) => <option key={v} value={v}>{text}</option>)}
          </select></label>
          <label>Помещение<select name="room_id" required disabled={readOnly || busy} defaultValue={selected.room_id}>
            <option value="" disabled>Выберите помещение</option>
            {data.rooms.filter(r => !source || r.id === source.room_id).map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select></label>
          {!readOnly && <button className="btn btn-primary" disabled={busy}>{busy ? "Сохраняем…" : creating ? "Добавить в реестр" : "Сохранить изменения"}</button>}
        </form>
        {!creating && <h2>История перемещений</h2>}
        {!creating && !history.length && <p className="hint">Перемещений пока нет.</p>}
        {history.map((m, i) => <article className="card" key={i}>
          <h3>{rooms.get(m.from_room_id)} → {rooms.get(m.to_room_id)}</h3>
          <p>{new Date(m.created_at_server).toLocaleString("ru-RU")} · {m.employee}</p>
        </article>)}
      </> : data && <>
        {!readOnly && <button className="btn btn-primary" onClick={() => {
          setCurrent("new"); setError(""); setNotice("");
        }}>+ Добавить объект</button>}
        <input type="search" aria-label="Поиск по реестру" placeholder="Название, номер, модель или помещение"
          value={query} onChange={e => setQuery(e.target.value)} />
        {!results?.length && <p className="hint">Объекты не найдены.</p>}
        {results?.map(a => <button key={a.id} className="card registry-row" onClick={() => setCurrent(a.id)}>
          <strong>{a.name}</strong> · <span className="mono">{a.inventory_number}</span>
          <span className="hint">{rooms.get(a.room_id)}</span>
        </button>)}
      </>}
    </main>
  </>;
}
