/*
 * Regras do controle de férias, sem React nem banco: setores, dias, quem está
 * fora em cada dia e os conflitos dentro de um setor.
 *
 * Conflito: duas ou mais pessoas de um mesmo setor fora no mesmo dia, ou, se o
 * setor tem um mínimo, menos gente presente que o mínimo. Fim de semana, feriado
 * e dia com a empresa fechada não contam. Uma
 * pessoa conta no setor principal e no secundário. Férias negadas ou
 * canceladas não contam; pendentes e com outra data sugerida contam (é aí que
 * o aviso ajuda a decidir). Viagens de trabalho e reuniões externas também
 * deixam a pessoa fora.
 */

/** Chave do setor (tabela sectors, editável no menu Ferie › Settori). */
export type Sector = string;

export interface SectorInfo {
  id: Sector;
  name: string;
  sort_order: number;
  active: boolean;
  /** mínimo de pessoas presentes; vazio = conflito com duas fora */
  min_present?: number | null;
}

/** Setores na ordem do cadastro, mais os que só aparecem nos funcionários. */
export function orderedSectors(sectors: SectorInfo[], employees: Pick<Employee, "primary_sector" | "secondary_sector">[] = []): Sector[] {
  const ids = [...sectors].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)).map((s) => s.id);
  for (const e of employees) for (const s of sectorsOf(e)) if (!ids.includes(s)) ids.push(s);
  return ids;
}

/** Chave → nome para mostrar (e a própria chave, se o setor sumiu). */
export const sectorNamer = (sectors: SectorInfo[]) => (id: Sector | null | undefined) =>
  id ? sectors.find((s) => s.id === id)?.name ?? id : "";

/** Chave nova a partir do nome: "Abbigliamento / E-commerce" → "abbigliamento_e_commerce". */
export function sectorId(name: string, taken: Sector[]): Sector {
  const base = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32) || "settore";
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}_${n}`;
  return id;
}

export type LeaveStatus = "pending" | "approved" | "rejected" | "proposed" | "cancelled";
export type DayPart = "full" | "am" | "pm";
export type EventKind = "block" | "meeting" | "travel" | "external" | "van" | "closure";
export const EVENT_KINDS: EventKind[] = ["block", "closure", "meeting", "travel", "external", "van"];

export interface Employee {
  id: string;
  name: string;
  first_name?: string | null;
  last_name?: string | null;
  primary_sector: Sector;
  secondary_sector: Sector | null;
}

export interface Leave {
  id: string;
  employee_id: string;
  start_date: string;
  end_date: string;
  part: DayPart;
  /** ore di permesso: só com manhã ou tarde */
  hours?: number | null;
  status: LeaveStatus;
  proposed_start?: string | null;
  proposed_end?: string | null;
}

export interface AgendaEvent {
  id: string;
  kind: EventKind;
  title: string;
  start_date: string;
  end_date: string;
  start_time?: string | null;
  end_time?: string | null;
  sector: Sector | null;
  employee_ids: string[];
  van_id?: string | null;
  /** quem registrou pelo link pessoal */
  booked_by?: string | null;
  /** reserva de furgão criada junto com uma trasferta */
  parent_id?: string | null;
  /** empresa fechada: o dia desconta das férias de todos */
  deducts_leave?: boolean | null;
}

/** Como os nomes aparecem: "Mario Rossi" ou "Rossi Mario" (mais comum na Itália). */
export type NameOrder = "first_last" | "last_first";

/** Nome para mostrar; quem ainda não tem os dois campos separados fica com o nome cadastrado. */
export function displayName(e: Pick<Employee, "name" | "first_name" | "last_name">, order: NameOrder): string {
  const first = e.first_name?.trim() ?? "", last = e.last_name?.trim() ?? "";
  if (!first && !last) return e.name;
  return (order === "last_first" ? [last, first] : [first, last]).filter(Boolean).join(" ");
}

/** Sugestão para separar um nome antigo: a primeira palavra é o nome, o resto o sobrenome. */
export function splitName(name: string): { first_name: string; last_name: string } {
  const parts = name.trim().split(/\s+/);
  return { first_name: parts[0] ?? "", last_name: parts.slice(1).join(" ") };
}

/** Situações que ocupam o dia no mapa e contam para conflito. */
export const ACTIVE_STATUSES: LeaveStatus[] = ["pending", "approved", "proposed"];
export const isActive = (l: Pick<Leave, "status">) => ACTIVE_STATUSES.includes(l.status);
/** Eventos que tiram a pessoa do escritório. */
export const AWAY_KINDS: EventKind[] = ["travel", "external"];

// --- Datas (sempre "AAAA-MM-DD", sem fuso) ---------------------------------

const DAY = 86_400_000;
const toUtc = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
export const isoFromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => isoFromUtc(toUtc(iso) + n * DAY);
export const daysBetween = (a: string, b: string) => Math.round((toUtc(b) - toUtc(a)) / DAY);
export const overlaps = (aStart: string, aEnd: string, bStart: string, bEnd: string) => aStart <= bEnd && aEnd >= bStart;
/** 0 = domingo, 6 = sábado */
export const weekday = (iso: string) => new Date(toUtc(iso)).getUTCDay();
export const isWeekend = (iso: string) => [0, 6].includes(weekday(iso));

/** Domingo de Páscoa (calendário gregoriano). */
function easter(year: number): string {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return isoFromUtc(Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1));
}

const FIXED_HOLIDAYS: Record<string, string> = {
  "01-01": "newYear", "01-06": "epiphany", "04-25": "liberation", "05-01": "labour", "06-02": "republic", "08-15": "assumption",
  "10-04": "sanFrancesco", "11-01": "allSaints", "12-08": "immacolata", "12-25": "christmas", "12-26": "santoStefano",
};

/** Feriado nacional italiano: chave do nome (fe.holiday.*) ou null. */
export function holidayKey(iso: string): string | null {
  const year = +iso.slice(0, 4), key = FIXED_HOLIDAYS[iso.slice(5)];
  // San Francesco voltou a ser feriado em 2026
  if (key && !(key === "sanFrancesco" && year < 2026)) return key;
  const e = easter(year);
  return iso === e ? "easter" : iso === addDays(e, 1) ? "easterMonday" : null;
}

type ClosureEvent = Pick<AgendaEvent, "kind" | "start_date" | "end_date" | "deducts_leave">;
export const closureOn = <E extends ClosureEvent>(iso: string, events: E[]) =>
  events.find((ev) => ev.kind === "closure" && iso >= ev.start_date && iso <= ev.end_date);

/** Dia em que ninguém trabalha: fim de semana, feriado ou empresa fechada. */
export const isDayOff = (iso: string, events: ClosureEvent[] = []) => isWeekend(iso) || !!holidayKey(iso) || !!closureOn(iso, events);

/** Dias de fechamento do ano que descontam das férias de todos. */
export function closureDays(events: ClosureEvent[], year: string): number {
  const days = new Set<string>();
  for (const ev of events) if (ev.kind === "closure" && ev.deducts_leave) for (const d of dayRange(ev.start_date, ev.end_date)) if (d.startsWith(year) && !isDayOff(d)) days.add(d);
  return days.size;
}

export function dayRange(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Dias úteis de um pedido (sem fim de semana, feriado nem empresa fechada); meio dia vale 0,5; permesso por horas não conta dia. */
export function workingDays(l: Pick<Leave, "start_date" | "end_date" | "part"> & { hours?: number | string | null }, events: ClosureEvent[] = []): number {
  if (leaveHours(l)) return 0;
  const n = dayRange(l.start_date, l.end_date).filter((d) => !isDayOff(d, events)).length;
  return l.part === "full" ? n : n * 0.5;
}

/** Horas de permesso do pedido (0 se for dia ou meio dia). */
export const leaveHours = (l: { part: DayPart; hours?: number | string | null }) =>
  l.part !== "full" && l.hours ? Number(l.hours) || 0 : 0;

/** Horas digitadas: de 0,5 em 0,5, até 8 ("2,5" vale). null = sem horas; NaN = inválido. */
export function parseHours(v: string): number | null {
  const s = v.trim().replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return n > 0 && n <= 8 && Number.isInteger(n * 2) ? n : NaN;
}

export const sectorsOf = (e: Pick<Employee, "primary_sector" | "secondary_sector">): Sector[] =>
  e.secondary_sector ? [e.primary_sector, e.secondary_sector] : [e.primary_sector];

/** Pessoas de um setor: primeiro as do setor principal, depois as do secundário. */
export function sectorMembers(sector: Sector, employees: Employee[]) {
  return {
    primary: employees.filter((e) => e.primary_sector === sector),
    secondary: employees.filter((e) => e.secondary_sector === sector),
  };
}

// --- Ausências --------------------------------------------------------------

export interface Absence {
  employee_id: string;
  start_date: string;
  end_date: string;
  source: "leave" | "event";
  ref: string;
  label?: string;
}

/** Quem está fora e quando: férias ativas + viagens e reuniões externas. */
export function absences(leaves: Leave[], events: AgendaEvent[]): Absence[] {
  const out: Absence[] = leaves.filter(isActive).map((l) => ({
    employee_id: l.employee_id, start_date: l.start_date, end_date: l.end_date, source: "leave" as const, ref: l.id,
  }));
  for (const ev of events) {
    if (!AWAY_KINDS.includes(ev.kind)) continue;
    for (const id of ev.employee_ids) {
      out.push({ employee_id: id, start_date: ev.start_date, end_date: ev.end_date, source: "event", ref: ev.id, label: ev.title });
    }
  }
  return out;
}

export interface ConflictPeer {
  employee: Employee;
  sector: Sector;
  /** o setor em comum é o secundário de alguém */
  viaSecondary: boolean;
  start_date: string;
  end_date: string;
  source: Absence["source"];
}

/** O que muda o conflito: mínimo de cada setor e dias com a empresa fechada. */
export interface DayRules { sectors?: SectorInfo[]; events?: AgendaEvent[] }

const PROBE = "__pedido__";
/** As ausências como ficam se este período for aprovado. */
const withPeriod = (person: Employee, start: string, end: string, all: Absence[], ignoreRef?: string): Absence[] => [
  ...all.filter((a) => !ignoreRef || a.ref !== ignoreRef),
  { employee_id: person.id, start_date: start, end_date: end, source: "leave", ref: PROBE },
];

/**
 * Com quem um período de uma pessoa bate: outras pessoas que dividem algum
 * setor com ela e estão fora em algum dia de conflito.
 */
export function conflictsFor(
  person: Employee, start: string, end: string, employees: Employee[], all: Absence[], ignoreRef?: string, rules: DayRules = {},
): ConflictPeer[] {
  const mine = sectorsOf(person);
  const team = employees.some((e) => e.id === person.id) ? employees : [...employees, person];
  const conflicts = sectorConflictDays(team, withPeriod(person, start, end, all, ignoreRef), start, end, rules);
  const out: ConflictPeer[] = [];
  const seen = new Set<string>();
  for (const a of all) {
    if (a.employee_id === person.id || a.ref === ignoreRef || !overlaps(start, end, a.start_date, a.end_date)) continue;
    const other = employees.find((e) => e.id === a.employee_id);
    if (!other) continue;
    const shared = mine.find((s) => sectorsOf(other).includes(s)
      && [...(conflicts.get(s) ?? [])].some((d) => d >= a.start_date && d <= a.end_date));
    if (!shared) continue;
    const key = `${other.id}:${a.ref}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      employee: other, sector: shared,
      viaSecondary: person.secondary_sector === shared || other.secondary_sector === shared,
      start_date: a.start_date, end_date: a.end_date, source: a.source,
    });
  }
  return out.sort((x, y) => x.start_date.localeCompare(y.start_date) || x.employee.name.localeCompare(y.employee.name));
}

export interface Shortage { sector: Sector; min: number; present: number }

/** Setores da pessoa que ficam abaixo do mínimo no período (o pior dia de cada um). */
export function shortages(
  person: Employee, start: string, end: string, employees: Employee[], all: Absence[], ignoreRef?: string, rules: DayRules = {},
): Shortage[] {
  const team = employees.some((e) => e.id === person.id) ? employees : [...employees, person];
  const out: Shortage[] = [];
  for (const sector of sectorsOf(person)) {
    const min = minOf(sector, rules);
    if (!min) continue;
    const members = sectorMemberIds(sector, team);
    const worst = Math.max(0, ...awayPerDay(members, withPeriod(person, start, end, all, ignoreRef), start, end, rules).values());
    const present = members.size - worst;
    if (worst > 0 && present < min) out.push({ sector, min, present });
  }
  return out;
}

const minOf = (sector: Sector, rules: DayRules) => rules.sectors?.find((s) => s.id === sector)?.min_present || null;
const sectorMemberIds = (sector: Sector, employees: Employee[]) =>
  new Set(employees.filter((e) => sectorsOf(e).includes(sector)).map((e) => e.id));

/** Quantas pessoas do grupo estão fora em cada dia útil. */
function awayPerDay(members: Set<string>, all: Absence[], from: string, to: string, rules: DayRules): Map<string, number> {
  const perDay = new Map<string, Set<string>>();
  for (const a of all) {
    if (!members.has(a.employee_id) || !overlaps(a.start_date, a.end_date, from, to)) continue;
    for (const d of dayRange(a.start_date < from ? from : a.start_date, a.end_date > to ? to : a.end_date)) {
      if (isDayOff(d, rules.events)) continue;
      if (!perDay.has(d)) perDay.set(d, new Set());
      perDay.get(d)!.add(a.employee_id);
    }
  }
  return new Map([...perDay].map(([d, ids]) => [d, ids.size]));
}

/** Para cada setor, os dias (dentro da janela) com conflito. */
export function sectorConflictDays(
  employees: Employee[], all: Absence[], from: string, to: string, rules: DayRules = {},
): Map<Sector, Set<string>> {
  const result = new Map<Sector, Set<string>>();
  for (const sector of new Set(employees.flatMap(sectorsOf))) {
    const members = sectorMemberIds(sector, employees);
    const min = minOf(sector, rules);
    const days = new Set([...awayPerDay(members, all, from, to, rules)]
      .filter(([, away]) => (min ? members.size - away < min : away >= 2)).map(([d]) => d));
    if (days.size) result.set(sector, days);
  }
  return result;
}

/** Quem está fora num dia, com o pedido ou o evento de cada um (na ordem dos funcionários). */
export function awayOn(day: string, employees: Employee[], leaves: Leave[], events: AgendaEvent[]) {
  const on = absences(leaves, events).filter((a) => a.start_date <= day && day <= a.end_date);
  return employees.flatMap((employee) => on.filter((a) => a.employee_id === employee.id).map((a) => ({
    employee,
    leave: a.source === "leave" ? leaves.find((l) => l.id === a.ref) : undefined,
    event: a.source === "event" ? events.find((ev) => ev.id === a.ref) : undefined,
  })));
}

export interface AwaySegment {
  start: string;
  end: string;
  /** quem está fora em todos os dias do trecho */
  employee_ids: string[];
  /** pedidos e eventos que formam o trecho */
  refs: string[];
  /** alguma férias ainda sem decisão; só viagens e reuniões externas; ou férias aprovadas */
  tone: "pending" | "away" | "approved";
}

/**
 * Resumo de um setor fechado no mapa: trechos seguidos com as mesmas pessoas
 * fora, e a soma dos dias úteis de cada uma dentro da janela (meio dia vale
 * 0,5; permesso por horas aparece no mapa mas não soma dia).
 */
export function awaySummary(
  memberIds: string[], leaves: Leave[], events: AgendaEvent[], from: string, to: string,
): { segments: AwaySegment[]; days: number; people: number } {
  const members = new Set(memberIds);
  const byLeave = new Map(leaves.map((l) => [l.id, l]));
  const mine = absences(leaves, events).filter((a) => members.has(a.employee_id) && overlaps(a.start_date, a.end_date, from, to));
  const segments: (AwaySegment & { key: string })[] = [];
  let days = 0;
  if (mine.length) for (const d of dayRange(from, to)) {
    const on = mine.filter((a) => a.start_date <= d && d <= a.end_date);
    if (!on.length) continue;
    const worth = new Map<string, number>();
    for (const a of on) {
      const l = a.source === "leave" ? byLeave.get(a.ref) : undefined;
      const value = !l || l.part === "full" ? 1 : leaveHours(l) ? 0 : 0.5;
      worth.set(a.employee_id, Math.min(1, (worth.get(a.employee_id) ?? 0) + value));
    }
    if (!isDayOff(d, events)) for (const v of worth.values()) days += v;
    const refs = [...new Set(on.map((a) => a.ref))].sort();
    const last = segments.at(-1);
    if (last && last.key === refs.join() && addDays(last.end, 1) === d) { last.end = d; continue; }
    const statuses = on.flatMap((a) => (a.source === "leave" ? [byLeave.get(a.ref)!.status] : []));
    segments.push({
      key: refs.join(), start: d, end: d, employee_ids: [...worth.keys()], refs,
      tone: statuses.some((s) => s !== "approved") ? "pending" : statuses.length ? "approved" : "away",
    });
  }
  return {
    segments: segments.map(({ key: _key, ...s }) => s), days,
    people: new Set(mine.map((a) => a.employee_id)).size,
  };
}

/** Bloqueio que pega o período para essa pessoa (empresa toda ou um setor dela). */
export function blockingEvent(person: Employee, start: string, end: string, events: AgendaEvent[]): AgendaEvent | undefined {
  const mine = sectorsOf(person);
  return events.find((ev) => ev.kind === "block" && overlaps(start, end, ev.start_date, ev.end_date)
    && (!ev.sector || mine.includes(ev.sector)));
}

/** Reservas de um mesmo furgão que se cruzam. */
export function vanClashes(events: AgendaEvent[]): Set<string> {
  const vans = events.filter((e) => e.kind === "van" && e.van_id);
  const out = new Set<string>();
  for (let i = 0; i < vans.length; i++) {
    for (let j = i + 1; j < vans.length; j++) {
      const a = vans[i], b = vans[j];
      if (a.van_id === b.van_id && overlaps(a.start_date, a.end_date, b.start_date, b.end_date)) { out.add(a.id); out.add(b.id); }
    }
  }
  return out;
}

/** Problema no pedido do formulário (chave de tradução) ou null. */
export function validateLeave(d: { start_date: string; end_date: string; part: DayPart; hours?: string }, today: string, events: ClosureEvent[] = []): string | null {
  if (!d.start_date || !d.end_date) return "fe.err.dates";
  if (d.end_date < d.start_date) return "fe.err.order";
  if (d.start_date < today) return "fe.err.past";
  if (daysBetween(d.start_date, d.end_date) > 60) return "fe.err.long";
  if (d.part !== "full" && d.start_date !== d.end_date) return "fe.err.half";
  if (d.part !== "full" && Number.isNaN(parseHours(d.hours ?? ""))) return "fe.err.hours";
  if (dayRange(d.start_date, d.end_date).every((x) => isDayOff(x, events))) return "fe.err.dayOff";
  return null;
}

/** Link pessoal: 32 caracteres aleatórios, seguros para URL. */
export function newLinkToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** O que a pessoa pode mudar ou cancelar sozinha pelo link (o banco confere de novo). */
export const canSelfCancel = (l: Pick<Leave, "status" | "start_date">, today: string) =>
  l.status === "pending" || l.status === "proposed" || (l.status === "approved" && l.start_date >= today);

/** Hoje em Roma, "AAAA-MM-DD". */
export const todayRome = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
