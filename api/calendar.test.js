/* global Buffer */
import { describe, expect, it } from "vitest";
import { buildCalendar, calendar, fold } from "./calendar.js";

const env = { VITE_SUPABASE_URL: "https://x.supabase.co", VITE_SUPABASE_ANON_KEY: "anon" };
const tok = "a".repeat(64);
const data = {
  leaves: [
    { id: "1", name: "Rossi, Anna", start_date: "2026-12-30", end_date: "2026-12-31", part: "full", hours: null, status: "approved" },
    { id: "2", name: "Bea", start_date: "2026-12-07", end_date: "2026-12-07", part: "pm", hours: 2.5, status: "pending" },
  ],
  events: [
    { id: "3", kind: "external", title: "Fornitore", start_date: "2026-12-09", end_date: "2026-12-09", start_time: "09:30:00", end_time: "11:00:00", people: "Bea", sector: null, van: null },
    { id: "4", kind: "closure", title: "Ponte; tutti", start_date: "2026-12-07", end_date: "2026-12-07", start_time: null, end_time: null },
  ],
};

describe("calendário de férias", () => {
  const ics = buildCalendar(data, new Date("2026-12-02T10:00:00Z"));
  it("o fim de um dia inteiro é o dia seguinte, e a vírgula vai escapada", () => {
    expect(ics).toContain("DTSTART;VALUE=DATE:20261230\r\nDTEND;VALUE=DATE:20270101\r\nSUMMARY:Rossi\\, Anna: ferie");
  });
  it("pendente aparece como provisório", () => {
    expect(ics).toContain("SUMMARY:Bea: permesso pomeriggio 2\\,5h (in attesa)\r\nSTATUS:TENTATIVE");
  });
  it("hora marcada em Roma e empresa fechada", () => {
    expect(ics).toContain("DTSTART;TZID=Europe/Rome:20261209T093000\r\nDTEND;TZID=Europe/Rome:20261209T110000");
    expect(ics).toContain("SUMMARY:Azienda chiusa: Ponte\\; tutti");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
  it("dobra linhas longas sem perder texto", () => {
    const s = `SUMMARY:${"è".repeat(120)}`;
    expect(fold(s).split("\r\n").every((x) => Buffer.byteLength(x) <= 75)).toBe(true);
    expect(fold(s).replace(/\r\n /g, "")).toBe(s);
  });
  it("token errado não consulta nada; recusado pelo banco vira 404; queda vira 502", async () => {
    let calls = 0;
    const f = (status, body) => async () => { calls++; return { ok: status < 300, status, json: async () => body }; };
    expect((await calendar({ token: "x", env, fetchImpl: f(200, data) })).status).toBe(404);
    expect(calls).toBe(0);
    expect((await calendar({ token: tok, env, fetchImpl: f(403, { code: "28000" }) })).status).toBe(404);
    expect((await calendar({ token: tok, env, fetchImpl: f(500, {}) })).status).toBe(502);
    expect((await calendar({ token: tok, env, fetchImpl: f(200, data) })).status).toBe(200);
  });
});
