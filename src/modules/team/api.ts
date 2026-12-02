import { requireSupabase } from "@/lib/supabase";

/*
 * Team atleti (migration 20261130100000_team_athletes): os atletas do time e
 * o que custam sem pagar. Primeira parte: gastos de oficina (peças + mão de
 * obra), material e outros. Segunda (20261130110000_team_races_social):
 * calendário de provas com os custos e a colocação, e o social (uma leitura
 * por mês: seguidores, posts, último post).
 */

export const TEAM_KEY = ["team"];
export const athleteKey = (id: string) => ["team", "athlete", id];

export type CostKind = "workshop" | "material" | "other";
export interface Part { name: string; qty: number; unit_cost: number }

export interface Athlete {
  id: string; name: string; customer_id: string | null; discipline: string | null; active: boolean;
  joined_on: string | null; notes: string | null; social_profile: string | null; link_token?: string | null; created_at: string;
  customer?: { id: string; name: string } | null;
}
export interface TeamCost {
  id: string; athlete_id: string; cost_date: string; kind: CostKind; description: string;
  parts: Part[]; parts_cost: number; labor_hours: number; labor_rate: number; other_cost: number; total: number;
  ticket_id: string | null; created_at: string;
  ticket?: { id: string; code: string | null } | null;
}
export type AthleteInput = Pick<Athlete, "name" | "customer_id" | "discipline" | "active" | "joined_on" | "notes" | "social_profile">;
export type CostInput = Omit<TeamCost, "id" | "total" | "created_at" | "ticket" | "parts_cost">;

const db = () => requireSupabase();
const num = (v: unknown) => Number(v) || 0;
const normCost = (r: TeamCost): TeamCost => ({
  ...r, parts: r.parts ?? [], parts_cost: num(r.parts_cost), labor_hours: num(r.labor_hours), labor_rate: num(r.labor_rate),
  other_cost: num(r.other_cost), total: num(r.total),
});

export const partsTotal = (parts: Part[]) => Math.round(parts.reduce((s, p) => s + (num(p.qty) || 0) * num(p.unit_cost), 0) * 100) / 100;
export const laborTotal = (hours: number, rate: number) => Math.round(num(hours) * num(rate) * 100) / 100;

export async function listAthletes(): Promise<Athlete[]> {
  const { data, error } = await db().from("team_athletes").select("*, customer:customers(id, name)").order("active", { ascending: false }).order("name");
  if (error) throw new Error(error.message);
  return (data ?? []) as Athlete[];
}

export async function getAthlete(id: string): Promise<Athlete> {
  const { data, error } = await db().from("team_athletes").select("*, customer:customers(id, name)").eq("id", id).single();
  if (error) throw new Error(error.message);
  return data as Athlete;
}

export async function saveAthlete(input: AthleteInput, id?: string): Promise<Athlete> {
  const q = id ? db().from("team_athletes").update(input).eq("id", id) : db().from("team_athletes").insert(input);
  const { data, error } = await q.select().single();
  if (error) throw new Error(error.message);
  return data as Athlete;
}

export async function deleteAthlete(id: string) {
  const { error } = await db().from("team_athletes").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/** Gastos de um ano (todos os atletas ou um só). */
export async function listCosts(year: number, athleteId?: string): Promise<TeamCost[]> {
  let q = db().from("team_costs").select("*, ticket:tickets(id, code)")
    .gte("cost_date", `${year}-01-01`).lte("cost_date", `${year}-12-31`).order("cost_date", { ascending: false });
  if (athleteId) q = q.eq("athlete_id", athleteId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return ((data ?? []) as TeamCost[]).map(normCost);
}

export async function listTicketCosts(ticketId: string): Promise<TeamCost[]> {
  const { data, error } = await db().from("team_costs").select("*").eq("ticket_id", ticketId).order("cost_date", { ascending: false });
  if (error) throw new Error(error.message);
  return ((data ?? []) as TeamCost[]).map(normCost);
}

export async function saveCost(input: CostInput, id?: string): Promise<void> {
  const parts = input.parts.filter((p) => p.name.trim() || num(p.unit_cost));
  const row = { ...input, parts, parts_cost: partsTotal(parts) };
  const { error } = id ? await db().from("team_costs").update(row).eq("id", id) : await db().from("team_costs").insert(row);
  if (error) throw new Error(error.message);
}

export async function deleteCost(id: string) {
  const { error } = await db().from("team_costs").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/** Último custo/hora usado, para já vir preenchido. */
export async function lastLaborRate(): Promise<number | null> {
  const { data } = await db().from("team_costs").select("labor_rate").gt("labor_rate", 0).order("created_at", { ascending: false }).limit(1);
  return data?.[0] ? num(data[0].labor_rate) : null;
}

/** Pratiche di assistenza recenti de um atleta (pelo nome dele ou do cliente ligado). */
export async function athleteTickets(names: string[]): Promise<{ id: string; code: string | null; component: string; created_at: string }[]> {
  const clean = [...new Set(names.map((n) => n.trim()).filter((n) => n.length > 1))];
  if (!clean.length) return [];
  const or = clean.map((n) => `client_name.ilike.%${n.replace(/[%_,()\\]/g, " ").trim()}%`).join(",");
  const { data, error } = await db().from("tickets").select("id, code, component, created_at").or(or).order("created_at", { ascending: false }).limit(30);
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Atletas cujo nome (ou cliente ligado) aparece no nome do cliente de uma pratica. */
export function athletesForClient(athletes: Athlete[], clientName: string): Athlete[] {
  const c = clientName.trim().toLowerCase();
  if (!c) return [];
  return athletes.filter((a) => [a.name, a.customer?.name].some((n) => n && n.trim().length > 1 && (c.includes(n.trim().toLowerCase()) || n.trim().toLowerCase().includes(c))));
}

/* ------------------------------------------------------------------ provas */

export const RACE_COSTS = ["entry_cost", "travel_cost", "lodging_cost", "food_cost", "other_cost"] as const;
export type RaceCostKey = (typeof RACE_COSTS)[number];

export interface Race extends Record<RaceCostKey, number> {
  id: string; athlete_id: string; race_date: string; name: string; location: string | null; category: string | null;
  position: number | null; participants: number | null; dnf: boolean; other_note: string | null; total: number;
  notes: string | null; created_at: string;
  /** requested = proposta pelo atleta no link pessoal, à espera do responsável. */
  status?: RaceStatus; requested_at?: string | null;
}
export type RaceStatus = "requested" | "approved" | "rejected";
export type RaceInput = Omit<Race, "id" | "total" | "created_at" | "status" | "requested_at">;
export const raceStatus = (r: Pick<Race, "status">): RaceStatus => r.status ?? "approved";

const normRace = (r: Race): Race => ({ ...r, ...Object.fromEntries(RACE_COSTS.map((k) => [k, num(r[k])])), total: num(r.total) } as Race);

/** Provas de um ano (todos os atletas ou um só), na ordem do calendário. */
export async function listRaces(year: number, athleteId?: string): Promise<Race[]> {
  let q = db().from("team_races").select("*").gte("race_date", `${year}-01-01`).lte("race_date", `${year}-12-31`).order("race_date");
  if (athleteId) q = q.eq("athlete_id", athleteId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return ((data ?? []) as Race[]).map(normRace);
}

/** Todas as provas de um atleta, de todos os anos. */
export async function listAthleteRaces(athleteId: string): Promise<Race[]> {
  const { data, error } = await db().from("team_races").select("*").eq("athlete_id", athleteId).order("race_date");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Race[]).map(normRace);
}

/** Agrupa por ano (o mais recente primeiro), cada ano na ordem do calendário. */
export function byYear<T>(items: T[], date: (x: T) => string): { year: number; items: T[] }[] {
  const map = new Map<number, T[]>();
  for (const x of items) {
    const y = Number(date(x).slice(0, 4));
    map.set(y, [...(map.get(y) ?? []), x]);
  }
  return [...map.entries()].sort((a, b) => b[0] - a[0])
    .map(([year, list]) => ({ year, items: [...list].sort((a, b) => date(a).localeCompare(date(b))) }));
}

export async function saveRace(input: RaceInput, id?: string): Promise<void> {
  const { error } = id ? await db().from("team_races").update(input).eq("id", id) : await db().from("team_races").insert(input);
  if (error) throw new Error(error.message);
}

/** O responsável aprova ou recusa uma prova proposta pelo atleta. */
export async function decideRace(id: string, status: "approved" | "rejected") {
  const { error } = await db().from("team_races").update({ status, decided_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
}

/** Provas propostas pelos atletas que esperam decisão (todos os anos). */
export async function listRequestedRaces(): Promise<(Race & { athlete: { id: string; name: string } | null })[]> {
  const { data, error } = await db().from("team_races").select("*, athlete:team_athletes(id, name)").eq("status", "requested").order("race_date");
  if (error) throw new Error(error.message);
  return ((data ?? []) as (Race & { athlete: { id: string; name: string } | null })[]).map((r) => ({ ...normRace(r), athlete: r.athlete }));
}

export async function deleteRace(id: string) {
  const { error } = await db().from("team_races").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/** Já corrida = tem colocação ou ritiro. */
export const raceDone = (r: Pick<Race, "position" | "dnf">) => r.dnf || r.position != null;

/* ------------------------------------------------------------------ social */

export interface SocialReading {
  id: string; athlete_id: string; taken_on: string; followers: number; posts: number | null; last_post_on: string | null;
  notes: string | null; created_at: string;
}
export type SocialInput = Omit<SocialReading, "id" | "created_at">;

/** Leituras do ano e a última do ano anterior (base para a primeira diferença). */
export async function listSocial(year: number, athleteId?: string): Promise<SocialReading[]> {
  let q = db().from("team_social").select("*").lte("taken_on", `${year}-12-31`).gte("taken_on", `${year - 1}-01-01`).order("taken_on");
  if (athleteId) q = q.eq("athlete_id", athleteId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as SocialReading[];
}

export async function saveSocial(input: SocialInput, id?: string): Promise<void> {
  const { error } = id ? await db().from("team_social").update(input).eq("id", id) : await db().from("team_social").insert(input);
  if (error) throw new Error(error.message.includes("duplicate") ? "duplicate" : error.message);
}

export async function deleteSocial(id: string) {
  const { error } = await db().from("team_social").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export interface SocialRow extends SocialReading { dFollowers: number | null; dPosts: number | null }

/** Leituras do ano, cada uma com a diferença para a anterior (a do ano passado conta como base). */
export function socialRows(readings: SocialReading[], year: number): SocialRow[] {
  const sorted = [...readings].sort((a, b) => a.taken_on.localeCompare(b.taken_on));
  return sorted.map((r, i) => {
    const prev = sorted[i - 1];
    return {
      ...r,
      dFollowers: prev ? r.followers - prev.followers : null,
      dPosts: prev && r.posts != null && prev.posts != null ? r.posts - prev.posts : null,
    };
  }).filter((r) => r.taken_on >= `${year}-01-01`);
}

export interface SocialSummary { followers: number | null; growth: number | null; posts: number | null; lastPost: string | null }

/** Seguidores na última leitura, crescimento no ano e posts feitos no ano. */
export function socialSummary(readings: SocialReading[], year: number): SocialSummary {
  const sorted = [...readings].sort((a, b) => a.taken_on.localeCompare(b.taken_on));
  const inYear = sorted.filter((r) => r.taken_on >= `${year}-01-01` && r.taken_on <= `${year}-12-31`);
  if (!inYear.length) return { followers: null, growth: null, posts: null, lastPost: null };
  const last = inYear[inYear.length - 1];
  const before = sorted.filter((r) => r.taken_on < `${year}-01-01`);
  const base = before.length ? before[before.length - 1] : inYear[0];
  return {
    followers: last.followers,
    growth: base === last ? null : last.followers - base.followers,
    posts: base === last || last.posts == null || base.posts == null ? null : last.posts - base.posts,
    lastPost: last.last_post_on,
  };
}

/* -------------------------------------------------------------- biciclette */

/** Bici em prestito (migration 20261202150000_team_bikes). Só team_cost entra nos custos, no ano da entrega. */
export interface TeamBike {
  id: string; athlete_id: string; model: string; serial: string | null; size: string | null; delivered_on: string; returned_on: string | null;
  bike_value: number | null; team_cost: number; notes: string | null; created_at: string;
}
export type BikeInput = Omit<TeamBike, "id" | "created_at">;

/** Todas as bicis (ou as de um atleta): um prestito atravessa os anos. */
export async function listBikes(athleteId?: string): Promise<TeamBike[]> {
  let q = db().from("team_bikes").select("*").order("delivered_on", { ascending: false });
  if (athleteId) q = q.eq("athlete_id", athleteId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return ((data ?? []) as TeamBike[]).map((b) => ({ ...b, bike_value: b.bike_value == null ? null : num(b.bike_value), team_cost: num(b.team_cost) }));
}

export async function saveBike(input: BikeInput, id?: string): Promise<void> {
  const { error } = id ? await db().from("team_bikes").update(input).eq("id", id) : await db().from("team_bikes").insert(input);
  if (error) throw new Error(error.message);
}

export async function deleteBike(id: string) {
  const { error } = await db().from("team_bikes").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export const bikesOfYear = (bikes: TeamBike[], year: number) => bikes.filter((b) => b.delivered_on.startsWith(String(year)));

/** Valor digitado: 4.500 e 4.500,50 (italiano), 4500.50 e 4500,5. null = vazio, NaN = não é número. */
export function parseMoney(v: string): number | null {
  const s = v.replace(/[€\s]/g, "");
  if (!s) return null;
  const clean = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) ? s.replace(/\./g, "") : s;
  return /^\d+([.,]\d{1,2})?$/.test(clean) ? Number(clean.replace(",", ".")) : NaN;
}

/* ------------------------------------------------------------------ resumo */

export interface AthleteSummary {
  athlete: Athlete; n: number; parts: number; labor: number; other: number; workshop: number;
  bikeCost: number; races: number; raceCost: number; wins: number; podiums: number; total: number; last: string | null;
}

export function summarize(athletes: Athlete[], costs: TeamCost[], races: Race[] = [], bikes: TeamBike[] = []): AthleteSummary[] {
  const by = new Map(athletes.map((a) => [a.id, {
    athlete: a, n: 0, parts: 0, labor: 0, other: 0, workshop: 0, bikeCost: 0, races: 0, raceCost: 0, wins: 0, podiums: 0, total: 0, last: null as string | null,
  }]));
  for (const c of costs) {
    const s = by.get(c.athlete_id);
    if (!s) continue;
    if (c.kind === "workshop") s.n += 1;
    s.parts += c.parts_cost;
    s.labor += laborTotal(c.labor_hours, c.labor_rate);
    s.other += c.other_cost;
    s.workshop += c.total;
    s.total += c.total;
    if (!s.last || c.cost_date > s.last) s.last = c.cost_date;
  }
  for (const r of races) {
    const s = by.get(r.athlete_id);
    if (!s || raceStatus(r) !== "approved") continue;
    if (raceDone(r)) s.races += 1;
    if (!r.dnf && r.position === 1) s.wins += 1;
    if (!r.dnf && r.position != null && r.position <= 3) s.podiums += 1;
    s.raceCost += r.total;
    s.total += r.total;
  }
  for (const b of bikes) {
    const s = by.get(b.athlete_id);
    if (!s) continue;
    s.bikeCost += b.team_cost;
    s.total += b.team_cost;
  }
  return [...by.values()].map((s) => ({
    ...s, parts: round2(s.parts), labor: round2(s.labor), other: round2(s.other), workshop: round2(s.workshop),
    bikeCost: round2(s.bikeCost), raceCost: round2(s.raceCost), total: round2(s.total),
  }))
    .sort((a, b) => b.total - a.total || a.athlete.name.localeCompare(b.athlete.name));
}
const round2 = (x: number) => Math.round(x * 100) / 100;

/* ------------------------------------------------------------ link pessoal */

export const omccLink = (token: string) => `${window.location.origin}/omcc/${token}`;

export async function setAthleteToken(id: string, link_token: string | null) {
  const { error } = await db().from("team_athletes").update({ link_token }).eq("id", id);
  if (error) throw new Error(error.message);
}

export interface FormRace {
  id: string; race_date: string; name: string; location: string | null; category: string | null; status: RaceStatus;
  position: number | null; participants: number | null; dnf: boolean; entry_cost: number; notes: string | null;
}
export interface FormData { athlete: { name: string; discipline: string | null }; races: FormRace[] }

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().rpc(fn, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}
export const omccFormData = (token: string) => rpc<FormData>("omcc_form_data", { token });
export const omccFormSubmit = (token: string, race: { race_date: string; name: string; location: string; category: string; entry_cost: number; notes: string }) =>
  rpc<{ id: string }>("omcc_form_submit", { token, race });
export const omccFormCancel = (token: string, id: string) => rpc("omcc_form_cancel", { token, race_id: id });
export const omccFormResult = (token: string, id: string, r: { position: number | null; participants: number | null; dnf: boolean }) =>
  rpc("omcc_form_result", { token, race_id: id, p_position: r.position, p_participants: r.participants, p_dnf: r.dnf });
