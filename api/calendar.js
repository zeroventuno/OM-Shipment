/* global process, Buffer */
/*
 * Mapa de férias em iCalendar, para assinar no Google e na Apple (Vercel
 * Function). GET /api/calendar?t=<token>; o banco confere o token. Os feriados
 * não vão: Google e Apple já têm o calendário deles.
 */

const esc = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const day = (iso) => iso.replace(/-/g, "");
const nextDay = (iso) => day(new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10));
const time = (t) => `${t.slice(0, 5).replace(":", "")}00`;

/** Linhas de até 75 bytes, como pede o formato. */
export function fold(line) {
  const out = [];
  let cur = "", size = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (size + n > 74) { out.push(cur); cur = " "; size = 1; }
    cur += ch; size += n;
  }
  return [...out, cur].join("\r\n");
}

const KIND = { block: "Data bloccata", meeting: "Riunione", travel: "Trasferta", external: "Riunione esterna", van: "Furgone", closure: "Azienda chiusa" };
const STATUS = { pending: " (in attesa)", proposed: " (altra data proposta)" };

function leaveTitle(l) {
  const part = l.part === "am" ? " mattina" : l.part === "pm" ? " pomeriggio" : "";
  const what = l.hours ? `permesso${part} ${String(l.hours).replace(".", ",")}h` : `ferie${part}`;
  return `${l.name}: ${what}${STATUS[l.status] ?? ""}`;
}

function vevent({ uid, title, desc, l, stamp, tentative }) {
  const allDay = !l.start_time;
  const when = allDay
    ? [`DTSTART;VALUE=DATE:${day(l.start_date)}`, `DTEND;VALUE=DATE:${nextDay(l.end_date)}`]
    : [`DTSTART;TZID=Europe/Rome:${day(l.start_date)}T${time(l.start_time)}`,
      l.end_time && (l.end_date > l.start_date || l.end_time > l.start_time) ? `DTEND;TZID=Europe/Rome:${day(l.end_date)}T${time(l.end_time)}`
        : l.end_date > l.start_date ? `DTEND;TZID=Europe/Rome:${day(l.end_date)}T235900` : "DURATION:PT1H"];
  return ["BEGIN:VEVENT", `UID:${uid}@om-service`, `DTSTAMP:${stamp}`, ...when, `SUMMARY:${esc(title)}`, desc && `DESCRIPTION:${esc(desc)}`,
    `STATUS:${tentative ? "TENTATIVE" : "CONFIRMED"}`, "TRANSP:TRANSPARENT", "END:VEVENT"].filter(Boolean);
}

export function buildCalendar(data, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, "");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Officine Mattio//Ferie e agenda//IT", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "X-WR-CALNAME:Ferie e agenda OM", "X-WR-TIMEZONE:Europe/Rome", "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H",
    "BEGIN:VTIMEZONE", "TZID:Europe/Rome",
    "BEGIN:DAYLIGHT", "DTSTART:19700329T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0200", "TZNAME:CEST", "END:DAYLIGHT",
    "BEGIN:STANDARD", "DTSTART:19701025T030000", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0100", "TZNAME:CET", "END:STANDARD",
    "END:VTIMEZONE",
    ...data.leaves.flatMap((l) => vevent({ uid: `l-${l.id}`, title: leaveTitle(l), l, stamp, tentative: l.status !== "approved" })),
    ...data.events.flatMap((e) => vevent({
      uid: `e-${e.id}`, l: e, stamp, title: `${KIND[e.kind] ?? "Agenda"}: ${e.title}${e.van ? ` (${e.van})` : ""}`,
      desc: [e.sector, e.people].filter(Boolean).join("\n"),
    })),
    "END:VCALENDAR",
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

export async function calendar({ token, env, fetchImpl = fetch }) {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const anon = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anon) return { status: 500, body: "not configured" };
  if (!/^[0-9a-f]{64}$/.test(token || "")) return { status: 404, body: "not found" };
  const r = await fetchImpl(`${url}/rest/v1/rpc/ferie_calendar_data`, {
    method: "POST", headers: { apikey: anon, Authorization: `Bearer ${anon}`, "Content-Type": "application/json" }, body: JSON.stringify({ cal_token: token }),
  });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    return e.code === "28000" ? { status: 404, body: "not found" } : { status: 502, body: "unavailable" };
  }
  return { status: 200, body: buildCalendar(await r.json()) };
}

export default async function handler(req, res) {
  const r = await calendar({ token: String(req.query?.t ?? ""), env: process.env });
  res.setHeader("Content-Type", r.status === 200 ? "text/calendar; charset=utf-8" : "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  return res.status(r.status).send(r.body);
}
