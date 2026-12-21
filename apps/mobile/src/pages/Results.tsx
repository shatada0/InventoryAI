import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, message, type Session } from "../api";
import type { AssignmentDTO, FindingDTO, SnapshotDTO } from "../offline";

interface HistoryEvent {
  id: string;
  event_type: string;
  created_at_server: string;
  payload: { asset?: { id: string }; match_status?: string; finding?: FindingDTO;
    finding_id?: string; asset_id?: string };
}

async function loadRoom(assignment: AssignmentDTO, token: string, findingsOnly: boolean) {
  const base = "/assignments/" + assignment.id;
  const [history, snapshot] = await Promise.all([
    api<{ events: HistoryEvent[] }>(base + "/history", token),
    findingsOnly ? null : api<SnapshotDTO>(base + "/snapshot", token),
  ]);
  const found = new Set<string>();
  const linked = new Map<string, string>();
  const extras = [];
  for (const { id, event_type, payload, created_at_server } of history.events) {
    if (event_type === "scan_recorded" && payload.match_status === "matched" && payload.asset)
      found.add(payload.asset.id);
    if (event_type === "finding_registered" && payload.finding_id && payload.asset_id)
      linked.set(payload.finding_id, payload.asset_id);
    if (event_type === "finding_recorded" && payload.finding)
      extras.push({ id, time: created_at_server, ...payload.finding });
  }
  return { assignment, found, linked, extras, assets: snapshot?.assets ?? [] };
}

export default function Results({ session, findingsOnly = false }: { session: Session; findingsOnly?: boolean }) {
  const [rooms, setRooms] = useState<Awaited<ReturnType<typeof loadRoom>>[]>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    void api<AssignmentDTO[]>("/assignments", session.token).then(async assignments => {
      const results = await Promise.all(assignments.map(a => loadRoom(a, session.token, findingsOnly)));
      if (active) setRooms(results.filter(r => !findingsOnly || r.extras.length));
    }).catch(e => { if (active) setError(message(e)); });
    return () => { active = false; };
  }, [session.token, revision, findingsOnly]);

  const content = <>
    <p className="hint">Показаны данные, полученные сервером. Добавление в реестр сохраняет исходный список задания.</p>
    {error && <p className="notice" role="alert">{error}</p>}
    {!rooms && !error && <p role="status">Загружаем результаты…</p>}
    {rooms?.length === 0 && <p>{findingsOnly ? "Находок вне списка пока нет." : "Заданий пока нет."}</p>}
    {rooms?.map(({ assignment, found, extras, linked, assets }) => (
      <section className="card list results-room" key={assignment.id}>
        <h2>{assignment.room_label}</h2>
        <p>Задание · {assignment.id.slice(0, 8)}</p>
        {!findingsOnly && <>
          <h3>Найдено по списку · {found.size} из {assets.length}</h3>
          {assets.filter(a => found.has(a.id)).map(a => <p key={a.id}>{a.name} · {a.inventory_number}</p>)}
          <details><summary>Осталось проверить · {assets.length - found.size}</summary>
            {assets.filter(a => !found.has(a.id)).map(a => <p key={a.id}>{a.name} · {a.inventory_number}</p>)}
          </details>
        </>}
        <h3>Найдено вне списка · {extras.length}</h3>
        {extras.map(f => <div className="toolbar" key={f.id}>
          <div><strong>{f.comment || "Без описания"}</strong><p>{new Date(f.time).toLocaleString("ru-RU")}</p></div>
          {linked.has(f.id)
            ? <Link className="btn btn-secondary" to="/registry" state={{ assetId: linked.get(f.id) }}>В реестре · Открыть карточку</Link>
            : f.kind === "extra" && <Link className="btn btn-primary" to="/registry"
                state={{ finding: { id: f.id, comment: f.comment, room_id: assignment.room_id } }}>Добавить в реестр</Link>}
        </div>)}
      </section>
    ))}
  </>;
  return findingsOnly ? content : <main className="admin-page list">
    <nav className="admin-links">
          <Link className="btn btn-primary" to="/admin/assignments">Задания</Link>
      <Link to="/admin" className="btn btn-back">← Журнал</Link>
      <Link to="/registry" className="btn btn-secondary">Реестр объектов</Link>
      <button className="btn btn-secondary" onClick={() => {
        setError(""); setRooms(undefined); setRevision(r => r + 1);
      }}>Обновить</button>
    </nav>
    <h1>Результаты инвентаризации</h1>
    {content}
  </main>;
}
