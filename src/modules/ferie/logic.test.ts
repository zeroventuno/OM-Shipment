import { describe, expect, it } from "vitest";
import {
  absences, awayOn, awaySummary, blockingEvent, conflictsFor, displayName, leaveHours, orderedSectors, parseHours, sectorConflictDays, sectorId, splitName, validateLeave, vanClashes, workingDays,
  type AgendaEvent, type Employee, type Leave,
} from "./logic";

const ana: Employee = { id: "a", name: "Ana", primary_sector: "officina", secondary_sector: null };
const bea: Employee = { id: "b", name: "Bea", primary_sector: "magazzino", secondary_sector: "officina" };
const caio: Employee = { id: "c", name: "Caio", primary_sector: "marketing", secondary_sector: null };
const dani: Employee = { id: "d", name: "Dani", primary_sector: "officina", secondary_sector: null };
const team = [ana, bea, caio, dani];

const leave = (id: string, employee_id: string, start_date: string, end_date: string, status: Leave["status"] = "approved"): Leave =>
  ({ id, employee_id, start_date, end_date, part: "full", status });
const ev = (over: Partial<AgendaEvent>): AgendaEvent =>
  ({ id: "e", kind: "block", title: "x", start_date: "2026-12-01", end_date: "2026-12-01", sector: null, employee_ids: [], ...over });

describe("conflitos", () => {
  // segunda 7/12 a sexta 11/12/2026
  const leaves = [
    leave("1", "a", "2026-12-07", "2026-12-11"),
    leave("2", "b", "2026-12-10", "2026-12-14", "pending"),
    leave("3", "c", "2026-12-07", "2026-12-11"),
    leave("4", "d", "2026-12-07", "2026-12-08", "rejected"),
  ];
  const all = absences(leaves, []);

  it("acha quem divide o setor, inclusive pelo secundário", () => {
    const c = conflictsFor(ana, "2026-12-07", "2026-12-11", team, all, "1");
    expect(c.map((x) => x.employee.name)).toEqual(["Bea"]);
    expect(c[0].sector).toBe("officina");
    expect(c[0].viaSecondary).toBe(true);
  });

  it("ignora outros setores e pedidos negados", () => {
    const c = conflictsFor(dani, "2026-12-07", "2026-12-08", team, all);
    expect(c.map((x) => x.employee.name)).toEqual(["Ana"]);
    expect(c[0].viaSecondary).toBe(false);
  });

  it("marca os dias úteis com duas pessoas fora no setor", () => {
    const days = sectorConflictDays(team, all, "2026-12-01", "2026-12-31");
    expect([...(days.get("officina") ?? [])].sort()).toEqual(["2026-12-10", "2026-12-11"]);
    expect(days.has("marketing")).toBe(false);
    expect(days.has("magazzino")).toBe(false);
  });

  it("viagem de trabalho também deixa a pessoa fora", () => {
    const withTrip = absences([leave("1", "a", "2026-12-07", "2026-12-07")], [ev({ id: "t", kind: "travel", start_date: "2026-12-07", end_date: "2026-12-07", employee_ids: ["d"] })]);
    expect(conflictsFor(ana, "2026-12-07", "2026-12-07", team, withTrip, "1").map((x) => x.source)).toEqual(["event"]);
  });
});

describe("bloqueios e furgões", () => {
  it("bloqueio da empresa ou do setor da pessoa", () => {
    const events = [ev({ id: "m", sector: "marketing", start_date: "2026-12-09", end_date: "2026-12-09" })];
    expect(blockingEvent(ana, "2026-12-07", "2026-12-11", events)).toBeUndefined();
    expect(blockingEvent(caio, "2026-12-07", "2026-12-11", events)?.id).toBe("m");
    expect(blockingEvent(ana, "2026-12-07", "2026-12-11", [ev({ start_date: "2026-12-11", end_date: "2026-12-11" })])).toBeDefined();
  });

  it("duas reservas no mesmo furgão", () => {
    const v = (id: string, van_id: string, s: string, e: string) => ev({ id, kind: "van", van_id, start_date: s, end_date: e });
    const clash = vanClashes([v("1", "x", "2026-12-01", "2026-12-02"), v("2", "x", "2026-12-02", "2026-12-03"), v("3", "y", "2026-12-01", "2026-12-03")]);
    expect([...clash].sort()).toEqual(["1", "2"]);
  });
});

describe("pedido", () => {
  it("conta dias úteis e meio dia", () => {
    expect(workingDays({ start_date: "2026-12-07", end_date: "2026-12-13", part: "full" })).toBe(4); // 8/12 é feriado
    expect(workingDays({ start_date: "2026-12-07", end_date: "2026-12-07", part: "am" })).toBe(0.5);
  });

  it("valida as datas", () => {
    const today = "2026-11-25";
    expect(validateLeave({ start_date: "", end_date: "", part: "full" }, today)).toBe("fe.err.dates");
    expect(validateLeave({ start_date: "2026-12-05", end_date: "2026-12-01", part: "full" }, today)).toBe("fe.err.order");
    expect(validateLeave({ start_date: "2026-11-20", end_date: "2026-11-21", part: "full" }, today)).toBe("fe.err.past");
    expect(validateLeave({ start_date: "2026-12-01", end_date: "2026-12-02", part: "am" }, today)).toBe("fe.err.half");
    expect(validateLeave({ start_date: "2026-12-01", end_date: "2026-12-01", part: "pm" }, today)).toBeNull();
  });
});

describe("nomes e setores", () => {
  it("mostra nome e sobrenome na ordem escolhida", () => {
    const e = { name: "Mario Rossi", first_name: "Mario", last_name: "Rossi" };
    expect(displayName(e, "first_last")).toBe("Mario Rossi");
    expect(displayName(e, "last_first")).toBe("Rossi Mario");
    expect(displayName({ name: "Cadastro Antigo" }, "last_first")).toBe("Cadastro Antigo");
  });

  it("sugere a separação de um nome antigo", () => {
    expect(splitName("  Gian Luca  Bianchi ")).toEqual({ first_name: "Gian", last_name: "Luca Bianchi" });
  });

  it("cria chave de setor sem repetir", () => {
    expect(sectorId("Abbigliamento / E-commerce", [])).toBe("abbigliamento_e_commerce");
    expect(sectorId("Officina", ["officina"])).toBe("officina_2");
  });

  it("ordena os setores do cadastro e inclui os que só existem nas pessoas", () => {
    const list = [{ id: "b", name: "B", sort_order: 20, active: true }, { id: "a", name: "A", sort_order: 10, active: true }];
    expect(orderedSectors(list, [{ primary_sector: "z", secondary_sector: "a" }])).toEqual(["a", "b", "z"]);
  });
});

describe("ore di permesso", () => {
  it("lê as horas digitadas", () => {
    expect(parseHours("")).toBeNull();
    expect(parseHours("2,5")).toBe(2.5);
    expect(parseHours("9")).toBeNaN();
    expect(parseHours("1.3")).toBeNaN();
  });
  it("permesso por horas não conta dia", () => {
    expect(leaveHours({ part: "pm", hours: 2 })).toBe(2);
    expect(leaveHours({ part: "full", hours: 2 })).toBe(0);
    expect(workingDays({ start_date: "2026-12-07", end_date: "2026-12-07", part: "am", hours: 3 })).toBe(0);
  });
  it("recusa horas inválidas no pedido", () => {
    expect(validateLeave({ start_date: "2026-12-01", end_date: "2026-12-01", part: "am", hours: "10" }, "2026-11-25")).toBe("fe.err.hours");
    expect(validateLeave({ start_date: "2026-12-01", end_date: "2026-12-01", part: "am", hours: "2" }, "2026-11-25")).toBeNull();
  });
});

describe("awaySummary (setor fechado no mapa)", () => {
  const lv = (id: string, employee_id: string, start_date: string, end_date: string, x: Partial<Leave> = {}): Leave =>
    ({ id, employee_id, start_date, end_date, part: "full", status: "approved", ...x });
  const run = (leaves: Leave[], events: AgendaEvent[] = []) => awaySummary(["a", "b"], leaves, events, "2027-02-01", "2027-02-28");

  it("junta os dias de cada um e soma os dias úteis de todos", () => {
    // 1 a 5 (seg a sex) e 4 a 9 (qui a ter): 5 + 4 dias úteis
    const r = run([lv("1", "a", "2027-02-01", "2027-02-05"), lv("2", "b", "2027-02-04", "2027-02-09")]);
    expect(r.segments.map((s) => [s.start, s.end, s.employee_ids.length])).toEqual([
      ["2027-02-01", "2027-02-03", 1], ["2027-02-04", "2027-02-05", 2], ["2027-02-06", "2027-02-09", 1],
    ]);
    expect([r.days, r.people]).toEqual([9, 2]);
  });
  it("pedido em espera manda na cor; viagem sozinha é 'away'", () => {
    const travel: AgendaEvent = { id: "e", kind: "travel", title: "Fiera", start_date: "2027-02-10", end_date: "2027-02-10", sector: null, employee_ids: ["b"] };
    const r = run([lv("1", "a", "2027-02-01", "2027-02-02", { status: "pending" }), lv("2", "b", "2027-02-02", "2027-02-02")], [travel]);
    expect(r.segments.map((s) => s.tone)).toEqual(["pending", "pending", "away"]);
    expect(r.days).toBe(4);
  });
  it("meio dia vale 0,5; negadas, outros setores e fora da janela não contam", () => {
    const r = run([
      lv("1", "a", "2027-02-01", "2027-02-01", { part: "am" }), lv("2", "a", "2027-02-03", "2027-02-03", { part: "pm", hours: 2 }),
      lv("3", "b", "2027-02-08", "2027-02-09", { status: "rejected" }), lv("4", "z", "2027-02-08", "2027-02-09"), lv("5", "b", "2027-01-28", "2027-02-01"),
    ]);
    expect([r.days, r.people, r.segments.length]).toEqual([1.5, 2, 2]);
    expect(run([])).toEqual({ segments: [], days: 0, people: 0 });
  });
});

it("awayOn: todos os fora do dia, com o pedido ou o evento de cada um", () => {
  const leaves: Leave[] = [
    { id: "1", employee_id: "b", start_date: "2027-02-01", end_date: "2027-02-05", part: "full", status: "pending" },
    { id: "2", employee_id: "a", start_date: "2027-02-05", end_date: "2027-02-05", part: "am", status: "approved" },
    { id: "3", employee_id: "c", start_date: "2027-02-05", end_date: "2027-02-05", part: "full", status: "rejected" },
  ];
  const travel: AgendaEvent = { id: "e", kind: "travel", title: "Fiera", start_date: "2027-02-05", end_date: "2027-02-06", sector: null, employee_ids: ["d"] };
  const on = (d: string) => awayOn(d, team, leaves, [travel]).map((x) => [x.employee.id, x.leave?.id ?? x.event?.id]);
  expect(on("2027-02-05")).toEqual([["a", "2"], ["b", "1"], ["d", "e"]]);
  expect(on("2027-02-08")).toEqual([]);
});
