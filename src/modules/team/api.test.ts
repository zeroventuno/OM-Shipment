import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/supabase", () => ({ requireSupabase: () => { throw new Error("no db"); } }));
import { athletesForClient, bikesOfYear, byYear, laborTotal, parseMoney, partsTotal, socialRows, socialSummary, summarize, type Athlete, type Race, type SocialReading, type TeamBike, type TeamCost } from "./api";

const ath = (id: string, name: string, extra: Partial<Athlete> = {}): Athlete => ({
  id, name, customer_id: null, discipline: null, active: true, joined_on: null, notes: null, social_profile: null, created_at: "", ...extra,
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

  it("provas entram no custo e contam vitórias, pódios e ritiri", () => {
    const race = (r: Partial<Race>): Race => ({
      id: Math.random().toString(), athlete_id: "a", race_date: "2026-06-01", name: "g", location: null, category: null,
      position: null, participants: null, dnf: false, entry_cost: 0, travel_cost: 0, lodging_cost: 0, food_cost: 0, other_cost: 0,
      other_note: null, total: 0, notes: null, created_at: "", ...r,
    });
    const [s] = summarize([ath("a", "Anna")], [cost("a", { total: 50 })], [
      race({ position: 1, total: 100 }), race({ position: 3, total: 40 }), race({ dnf: true, position: 2, total: 10 }), race({ total: 25 }),
    ]);
    expect([s.races, s.wins, s.podiums, s.raceCost, s.workshop, s.total]).toEqual([3, 1, 2, 175, 50, 225]);
    const [p] = summarize([ath("a", "Anna")], [], [race({ position: 1, total: 100, status: "requested" }), race({ total: 30, status: "rejected" }), race({ total: 20, status: "approved" })]);
    expect([p.races, p.wins, p.raceCost]).toEqual([0, 0, 20]);
  });
  it("social: crescimento no ano a partir da última leitura do ano anterior", () => {
    const rd = (taken_on: string, followers: number, posts: number | null): SocialReading => ({
      id: taken_on, athlete_id: "a", taken_on, followers, posts, last_post_on: null, notes: null, created_at: "",
    });
    const list = [rd("2026-12-01", 1000, 200), rd("2027-01-01", 1100, 210), rd("2027-02-01", 1090, null)];
    expect(socialSummary(list, 2027)).toEqual({ followers: 1090, growth: 90, posts: null, lastPost: null });
    expect(socialRows(list, 2027).map((r) => [r.taken_on, r.dFollowers, r.dPosts])).toEqual([["2027-01-01", 100, 10], ["2027-02-01", -10, null]]);
    expect(socialSummary([rd("2027-01-01", 500, 10)], 2027)).toEqual({ followers: 500, growth: null, posts: null, lastPost: null });
  });
  it("bici em prestito: só o custo entra, no ano da entrega", () => {
    const bike = (b: Partial<TeamBike>): TeamBike => ({
      id: "b", athlete_id: "a", model: "Lemma", serial: null, size: null, delivered_on: "2026-02-01", returned_on: null, bike_value: 8000, team_cost: 0, notes: null, created_at: "", ...b,
    });
    const list = [bike({ team_cost: 1500 }), bike({}), bike({ delivered_on: "2025-12-31", team_cost: 900 })];
    const [s] = summarize([ath("a", "Anna")], [cost("a", { total: 50 })], [], bikesOfYear(list, 2026));
    expect([s.bikeCost, s.workshop, s.total]).toEqual([1500, 50, 1550]);
  });
  it("valores em euro como se escreve na Itália", () => {
    expect(["4.500", "4.500,50", "4500.5", "4500,5", "€ 12.345", ""].map(parseMoney)).toEqual([4500, 4500.5, 4500.5, 4500.5, 12345, null]);
    expect(["abc", "-5", "1,2,3"].map(parseMoney)).toEqual([NaN, NaN, NaN]);
  });
  it("agrupa as provas por ano, o mais recente primeiro", () => {
    const g = byYear([{ d: "2025-03-01" }, { d: "2026-05-02" }, { d: "2026-01-10" }], (x) => x.d);
    expect(g.map((x) => [x.year, x.items.map((i) => i.d)])).toEqual([[2026, ["2026-01-10", "2026-05-02"]], [2025, ["2025-03-01"]]]);
  });
});
