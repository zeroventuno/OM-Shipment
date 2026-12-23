import { useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { StatusChip, useDuration, useSectorName } from "./parts";
import { addDays, awayOn, type AgendaEvent, type Employee, type Leave } from "./logic";

/*
 * Card flutuante do mapa: com o mouse num dia de ausência, lista quem está
 * fora naquele dia. Primeiro as pessoas da linha apontada, depois as outras.
 * No toque, abre ao tocar no número do dia ou numa barra que não abre nada.
 *
 * O estado fica aqui, separado do mapa: mexer o mouse não redesenha as linhas.
 * As linhas dizem de quem são com data-away ("id,id", ou "*" no cabeçalho).
 */

const WIDTH = 340;
/** altura aproximada de uma pessoa e do resto do card */
const ITEM_H = 68, FRAME_H = 100;
type Spot = { day: string; row: string; x: number; y: number };

export function DayCardLayer({ from, days, dayWidth, employees, leaves, events, children }: {
  from: string; days: number; dayWidth: number; employees: Employee[]; leaves: Leave[]; events: AgendaEvent[]; children: ReactNode;
}) {
  const [spot, setSpot] = useState<Spot | null>(null);

  const find = (e: MouseEvent): Spot | null => {
    const el = (e.target as Element).closest<HTMLElement>("[data-away]");
    if (!el) return null;
    const i = Math.floor((e.clientX - el.getBoundingClientRect().left) / dayWidth);
    return i < 0 || i >= days ? null : { day: addDays(from, i), row: el.dataset.away!, x: e.clientX, y: e.clientY };
  };
  const onMove = (e: PointerEvent) => { if (e.pointerType === "mouse") setSpot(find(e)); };
  // clicar numa barra abre o pedido (ou o setor): o card sai da frente
  const onClick = (e: MouseEvent) => setSpot((e.target as Element).closest("button") ? null : find(e));

  return (
    <div onPointerMove={onMove} onPointerLeave={(e) => e.pointerType === "mouse" && setSpot(null)} onClick={onClick} onScrollCapture={() => setSpot(null)}>
      {children}
      {spot && <DayCard spot={spot} employees={employees} leaves={leaves} events={events} />}
    </div>
  );
}

function DayCard({ spot, employees, leaves, events }: { spot: Spot; employees: Employee[]; leaves: Leave[]; events: AgendaEvent[] }) {
  const { t, i18n } = useTranslation();
  const sn = useSectorName();
  const duration = useDuration(events);
  const row = spot.row === "*" ? null : new Set(spot.row.split(","));
  const all = awayOn(spot.day, employees, leaves, events);
  const mine = row ? all.filter((a) => row.has(a.employee.id)) : all;
  // só aparece onde há alguém fora na linha apontada
  if (!mine.length) return null;
  const others = row ? all.filter((a) => !row.has(a.employee.id)) : [];
  // para baixo ou para cima do cursor, onde há mais espaço, e só quantos cabem
  const below = spot.y < window.innerHeight / 2;
  const space = below ? window.innerHeight - spot.y - 18 : spot.y - 14;
  const max = Math.max(2, Math.floor((space - FRAME_H) / ITEM_H));
  const shownMine = mine.slice(0, max), shownOthers = others.slice(0, Math.max(0, max - shownMine.length));
  const hidden = all.length - shownMine.length - shownOthers.length;

  const date = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00`).toLocaleDateString(i18n.language, o);
  const short = (d: string) => date(d, { day: "2-digit", month: "2-digit" });
  const item = ({ employee, leave, event }: (typeof all)[number]) => {
    const p = (leave ?? event)!;
    return (
      <li key={p.id + employee.id} className="flex items-start justify-between gap-3 py-1.5">
        <div className="min-w-0">
          <div className="text-sm font-semibold">{employee.name}</div>
          <div className="text-xs text-muted-foreground">
            {p.start_date === p.end_date ? short(p.start_date) : `${short(p.start_date)} – ${short(p.end_date)}`}
            {leave && ` · ${duration(leave)}`}
          </div>
          <div className="text-xs text-muted-foreground">{event ? event.title : sn(employee.primary_sector)}</div>
        </div>
        <div className="shrink-0">
          {leave ? <StatusChip status={leave.status} />
            : <span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em]">{t(`fe.kind.${event!.kind}`)}</span>}
        </div>
      </li>
    );
  };

  const left = Math.max(8, Math.min(spot.x + 14, window.innerWidth - WIDTH - 8));
  return createPortal(
    <div role="tooltip" className="pointer-events-none fixed z-50 max-w-[calc(100vw-16px)] rounded-lg border border-border bg-card p-3 text-foreground shadow-lg"
      style={{ width: WIDTH, left, ...(below ? { top: spot.y + 18 } : { bottom: window.innerHeight - spot.y + 14 }) }}>
      <div className="flex items-baseline justify-between gap-3 border-b border-border pb-1.5">
        <span className="text-xs font-bold first-letter:uppercase">{date(spot.day, { weekday: "long", day: "numeric", month: "long" })}</span>
        <span className="shrink-0 text-xs text-muted-foreground">{t("fe.map.out", { count: new Set(all.map((a) => a.employee.id)).size })}</span>
      </div>
      <ul className="divide-y divide-border/60">{shownMine.map(item)}</ul>
      {shownOthers.length > 0 && (
        <>
          <p className="border-t border-border pt-2 text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">{t("fe.map.alsoOut")}</p>
          <ul className="divide-y divide-border/60">{shownOthers.map(item)}</ul>
        </>
      )}
      {hidden > 0 && <p className="pt-1 text-xs text-muted-foreground">{t("fe.map.moreOut", { count: hidden })}</p>}
    </div>,
    document.body,
  );
}
