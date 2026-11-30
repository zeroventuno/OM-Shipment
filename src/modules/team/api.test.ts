import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/supabase", () => ({ requireSupabase: () => { throw new Error("no db"); } }));
import { athletesForClient, laborTotal, partsTotal, summarize, type Athlete, type TeamCost } from "./api";

const ath = (id: string, name: string, extra: Partial<Athlete> = {}): Athlete => ({
  id, name, customer_id: null, discipline: null, active: true, joined_on: null, notes: null, created_at: "", ...extra,
});
const cost = (athlete_id: string, c: Partial<TeamCost>): TeamCost => ({
  id: Math.random().toString(), athlete_id, cost_date: "2026-05-01", kind: "workshop", description: "x", parts: [],
  parts_cost: 0, labor_hours: 0, labor_rate: 0, other_cost: 0, total: 0, ticket_id: null, created_at: "", ...c,
});

describe("team: contas", () => {
  it("peças e mão de obra", () => {
    expect(partsTotal([{ name: "catena", qty: 1, unit_cost: 24.9 }, { name: "pastiglie", qty: 2, unit_cost: 7.35 }])).toBe(39.6);
    expect(laborTotal(1.5, 30)).toBe(45);
  });
  it("resumo por atleta: quem custou mais primeiro, só oficina conta como intervenção", () => {
    const rows = summarize([ath("a", "Anna"), ath("b", "Bruno")], [
      cost("a", { parts_cost: 20, labor_hours: 1, labor_rate: 30, total: 50, cost_date: "2026-03-02" }),
      cost("a", { kind: "material", other_cost: 120, total: 120, cost_date: "2026-04-10" }),
      cost("b", { parts_cost: 10, total: 10 }),
    ]);
    expect(rows.map((r) => [r.athlete.name, r.n, r.parts, r.labor, r.other, r.total, r.last])).toEqual([
      ["Anna", 1, 20, 30, 120, 170, "2026-04-10"],
      ["Bruno", 1, 10, 0, 0, 10, "2026-05-01"],
    ]);
  });
  it("atleta pelo nome do cliente da pratica", () => {
    const list = [ath("a", "Marco Rossi"), ath("b", "Luca", { customer: { id: "c", name: "Bianchi Luca" } })];
    expect(athletesForClient(list, "MARCO ROSSI").map((a) => a.id)).toEqual(["a"]);
    expect(athletesForClient(list, "Bianchi Luca Srl").map((a) => a.id)).toEqual(["b"]);
    expect(athletesForClient(list, "Altro")).toEqual([]);
  });
});
