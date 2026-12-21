import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, message, type Session } from "../api";
import type { AssignmentDTO } from "../offline";

type Choice = { id: string; label: string };
type Options = { campaigns: Choice[]; rooms: Choice[]; inspectors: Choice[] };
type Selection = Pick<AssignmentDTO, "campaign_id" | "room_id" | "user_id">;
const status = { assigned: "Назначено", in_progress: "В процессе", submitted: "Передано на сверку", reviewed: "Проверено" };

// The demo also runs over LAN HTTP where crypto.randomUUID is unavailable.
function eventId() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  return Array.from(b, (n, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + n.toString(16).padStart(2, "0")).join("");
}

export default function TaskManager({ session }: { session: Session }) {
  const [options, setOptions] = useState<Options>();
  const [items, setItems] = useState<AssignmentDTO[]>([]);
  const [form, setForm] = useState<Selection>({ campaign_id: "", room_id: "", user_id: "" });
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef("");

  useEffect(() => {
    let active = true;
    void Promise.all([
      api<Options>("/admin/assignment-options", session.token),
      api<AssignmentDTO[]>("/assignments", session.token),
    ]).then(([choices, assignments]) => {
      if (!active) return;
      setOptions(choices);
      setItems(assignments);
      setForm(f => ({ ...f, campaign_id: choices.campaigns.length === 1 ? choices.campaigns[0].id : f.campaign_id }));
    }).catch(e => { if (active) setError(message(e)); });
    return () => { active = false; };
  }, [session.token, revision]);

  const repeated = items.some(a => a.campaign_id === form.campaign_id && a.room_id === form.room_id &&
    a.user_id === form.user_id && (a.status === "assigned" || a.status === "in_progress"));
  function choice(key: keyof Selection, label: string, values: Choice[]) {
    return <label>{label}
      <select required disabled={busy} name={key} value={form[key]} onChange={e => {
        request.current = "";
        setNotice("");
        setError("");
        setForm({ ...form, [key]: e.target.value });
      }}>
        <option value="" disabled>{values.length ? "Выберите из списка" : "Нет доступных вариантов"}</option>
        {values.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
      </select>
    </label>;
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      request.current ||= eventId();
      const item = await api<AssignmentDTO>("/assignments", session.token, { ...form, client_event_id: request.current });
      setItems(old => [item, ...old.filter(a => a.id !== item.id)]);
      const employee = options?.inspectors.find(v => v.id === item.user_id)?.label;
      setNotice(`Задание ${item.id.slice(0, 8)} создано · ${item.room_label} · ${employee}`);
      setForm({ ...form, room_id: "" });
      request.current = "";
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  return <main className="admin-page list">
    <nav className="admin-links">
      <Link to="/admin" className="btn btn-back">← Журнал</Link>
      <Link to="/results" className="btn btn-secondary">Результаты инвентаризации</Link>
    </nav>
    <div className="toolbar">
      <h1>Задания</h1>
      <button className="btn btn-secondary" disabled={busy} onClick={() => {
        setError(""); setNotice(""); setOptions(undefined); setRevision(r => r + 1);
      }}>Обновить</button>
    </div>
    {!options && !error && <p role="status">Загружаем задания…</p>}
    {options && <form className="card list registry-form" onSubmit={submit}>
      <h2>Новое задание</h2>
      {choice("campaign_id", "Кампания", options.campaigns)}
      {choice("room_id", "Помещение", options.rooms)}
      {choice("user_id", "Сотрудник", options.inspectors)}
      <p>В задание попадёт имущество из реестра на момент создания.</p>
      {repeated && <div className="notice">У сотрудника уже есть открытое задание для этого помещения. Новый обход сохранится отдельно.</div>}
      <button className="btn btn-primary" disabled={busy || !form.room_id || !form.campaign_id || !form.user_id}>
        {busy ? "Создаём…" : repeated ? "Создать ещё одно задание" : "Создать задание"}
      </button>
    </form>}
    {error && <p role="alert" className="notice">{error}</p>}
    {notice && <p role="status" className="card">{notice}</p>}
    {options && <>
      <h2>Выданные задания · {items.length}</h2>
      {items.map(item => <article key={item.id} className="card">
        <h3>{item.room_label} · {options.inspectors.find(v => v.id === item.user_id)?.label ?? item.user_id}</h3>
        <p>{options.campaigns.find(v => v.id === item.campaign_id)?.label ?? item.campaign_id} · {item.id.slice(0, 8)}</p>
        <span className="status">{status[item.status]}</span>
      </article>)}
    </>}
  </main>;
}
