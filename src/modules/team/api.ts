import { requireSupabase } from "@/lib/supabase";

/*
 * Team atleti (migration 20261130100000_team_athletes): os atletas do time e
 * o que custam sem pagar. Primeira parte: gastos de oficina (peças + mão de
 * obra), material e outros. Resultados e mídia vêm depois.
 */

export const TEAM_KEY = ["team"];
export const athleteKey = (id: string) => ["team", "athlete", id];

export type CostKind = "workshop" | "material" | "other";
export interface Part { name: string; qty: number; unit_cost: number }

export interface Athlete {
  id: string; name: string; customer_id: string | null; discipline: string | null; active: boolean;
  joined_on: string | null; notes: string | null; created_at: string;
  customer?: { id: string; name: string } | null;
}
export interface TeamCost {
  id: string; athlete_id: string; cost_date: string; kind: CostKind; description: string;
  parts: Part[]; parts_cost: number; labor_hours: number; labor_rate: number; other_cost: number; total: number;
  ticket_id: string | null; created_at: string;
  ticket?: { id: string; code: string | null } | null;
}
export type AthleteInput = Pick<Athlete, "name" | "customer_id" | "discipline" | "active" | "joined_on" | "notes">;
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

export interface AthleteSummary { athlete: Athlete; n: number; parts: number; labor: number; other: number; total: number; last: string | null }

export function summarize(athletes: Athlete[], costs: TeamCost[]): AthleteSummary[] {
  const by = new Map(athletes.map((a) => [a.id, { athlete: a, n: 0, parts: 0, labor: 0, other: 0, total: 0, last: null as string | null }]));
  for (const c of costs) {
    const s = by.get(c.athlete_id);
    if (!s) continue;
    if (c.kind === "workshop") s.n += 1;
    s.parts += c.parts_cost;
    s.labor += laborTotal(c.labor_hours, c.labor_rate);
    s.other += c.other_cost;
    s.total += c.total;
    if (!s.last || c.cost_date > s.last) s.last = c.cost_date;
  }
  return [...by.values()].map((s) => ({ ...s, parts: round2(s.parts), labor: round2(s.labor), other: round2(s.other), total: round2(s.total) }))
    .sort((a, b) => b.total - a.total || a.athlete.name.localeCompare(b.athlete.name));
}
const round2 = (x: number) => Math.round(x * 100) / 100;
