import { describe, expect, it } from "vitest";
import { absences, closureDays, conflictsFor, holidayKey, sectorConflictDays, shortages, validateLeave, workingDays, type AgendaEvent, type Employee, type Leave } from "./logic";

const p = (id: string): Employee => ({ id, name: id, primary_sector: "off", secondary_sector: null });
const team = ["a", "b", "c", "d"].map(p);
const lv = (id: string, s: string, e = s): Leave => ({ id: `l${id}`, employee_id: id, start_date: s, end_date: e, part: "full", status: "approved" });
const closed = (s: string, e: string, deducts_leave = false): AgendaEvent => ({ id: "x", kind: "closure", title: "Ponte", start_date: s, end_date: e, sector: null, employee_ids: [], deducts_leave });
const sec = (min_present: number | null) => [{ id: "off", name: "Off", sort_order: 1, active: true, min_present }];

describe("feriados e fechamento", () => {
  it("feriados italianos, com Páscoa", () => {
    expect(holidayKey("2026-04-06")).toBe("easterMonday");
    expect(holidayKey("2027-03-29")).toBe("easterMonday");
    expect(holidayKey("2025-04-20")).toBe("easter");
    expect(holidayKey("2025-10-04")).toBeNull();
    expect(holidayKey("2026-10-04")).toBe("sanFrancesco");
    expect(holidayKey("2026-12-07")).toBeNull();
  });
  it("segunda e terça da ponte: 1 dia; com a empresa fechada na segunda, 0", () => {
    const l = { start_date: "2026-12-07", end_date: "2026-12-08", part: "full" as const };
    expect(workingDays(l)).toBe(1);
    expect(workingDays(l, [closed("2026-12-07", "2026-12-07")])).toBe(0);
    expect(validateLeave(l, "2026-12-02")).toBeNull();
    expect(validateLeave(l, "2026-12-02", [closed("2026-12-07", "2026-12-07")])).toBe("fe.err.dayOff");
  });
  it("feriado e fechamento não dão conflito", () => {
    const all = absences([lv("a", "2026-12-07", "2026-12-08"), lv("b", "2026-12-07", "2026-12-08")], []);
    const days = (events: AgendaEvent[]) => [...(sectorConflictDays(team, all, "2026-12-01", "2026-12-31", { events }).get("off") ?? [])];
    expect(days([])).toEqual(["2026-12-07"]);
    expect(days([closed("2026-12-07", "2026-12-07")])).toEqual([]);
  });
  it("desconta só o fechamento marcado, sem feriado nem fim de semana e sem contar duas vezes", () => {
    expect(closureDays([closed("2026-12-05", "2026-12-08", true), closed("2026-12-07", "2026-12-07", true)], "2026")).toBe(1);
    expect(closureDays([closed("2026-12-07", "2026-12-07")], "2026")).toBe(0);
    expect(closureDays([closed("2026-12-28", "2027-01-05", true)], "2027")).toBe(2);
  });
});

describe("mínimo por setor", () => {
  const all = absences([lv("a", "2026-12-10"), lv("b", "2026-12-10")], []);
  const red = (min: number | null) => sectorConflictDays(team, all, "2026-12-01", "2026-12-31", { sectors: sec(min) }).has("off");
  it("troca a regra das duas pessoas", () => {
    expect([red(null), red(2), red(3)]).toEqual([true, false, true]);
  });
  it("no pedido: avisa quantos sobram e lista os colegas só abaixo do mínimo", () => {
    const rules = (m: number) => ({ sectors: sec(m) });
    expect(shortages(team[2], "2026-12-10", "2026-12-10", team, all, undefined, rules(2))).toEqual([{ sector: "off", min: 2, present: 1 }]);
    expect(conflictsFor(team[2], "2026-12-10", "2026-12-10", team, all, undefined, rules(2))).toHaveLength(2);
    expect(shortages(team[2], "2026-12-10", "2026-12-10", team, all, undefined, rules(1))).toEqual([]);
    expect(conflictsFor(team[2], "2026-12-10", "2026-12-10", team, all, undefined, rules(1))).toEqual([]);
  });
  it("uma pessoa só já pode ficar abaixo do mínimo", () => {
    expect(shortages(team[0], "2026-12-11", "2026-12-11", team, [], undefined, { sectors: sec(4) })).toEqual([{ sector: "off", min: 4, present: 3 }]);
  });
});
