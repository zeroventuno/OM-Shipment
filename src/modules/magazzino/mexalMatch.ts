import { toEur, type InvoiceLine, type ReadInvoice } from "./invoice";

/*
 * Ponte entre a fatura do fornecedor e os artigos do Mexal.
 *
 * - Código igual no Mexal: usa direto (salvo a "armadilha": mesmo código, mas
 *   no Mexal é coroa e na fatura é pedivela inteiro).
 * - Pedivela RED e FORCE: vira 2 artigos, braço (pela medida) + coroa (pelos
 *   dentes, com ou sem potenciômetro). O braço tem preço fixo (RED 180 €,
 *   FORCE 120 €) e a coroa fica com o resto. RIVAL não se divide.
 * - Senão, sugere o artigo do Mexal mais parecido pela descrição.
 * - O que a pessoa confirma fica guardado (mexal_item_map) para a próxima.
 */

export interface MexalItem { code: string; description: string }
export type PartRole = "item" | "arm" | "ring";
export interface MexalPart { code: string; role: PartRole }

/** Preço fixo do braço (pedivela sem coroa), em €. */
export const ARM_PRICE: Record<string, number> = { RED: 180, FORCE: 120 };

export type MatchStatus = "exact" | "saved" | "split" | "confirmed" | "suggested" | "missing";
/** O que fica guardado na linha da fatura quando a pessoa confirma ou muda. */
export interface LineMexal { parts: MexalPart[]; arm_price?: number | null; ok?: boolean }
export interface LineMatch { parts: MexalPart[]; status: MatchStatus; note?: "same_code_other_item" }

const up = (s: string) => s.toUpperCase();
const words = (s: string) => up(s).split(/[^A-Z0-9,.]+/).filter(Boolean);

/** O que dá para tirar da descrição de um pedivela SRAM ("FC RED PM E1 DUB 1725 5037"). */
export function crankInfo(description: string) {
  const w = words(description);
  if (w[0] !== "FC") return null;
  const group = ["RED", "FORCE", "RIVAL", "APEX"].find((g) => w.includes(g)) ?? null;
  const lenTok = w.find((t) => /^(160|165|1675|170|1725|175)$/.test(t));
  const length = lenTok ? (lenTok.length === 4 ? `${lenTok.slice(0, 3)},5` : lenTok) : null;
  const ring2 = w.find((t) => /^\d{4}$/.test(t) && t !== lenTok && Number(t.slice(0, 2)) > Number(t.slice(2)));
  let teeth: string | null = ring2 ? `${ring2.slice(0, 2)}-${ring2.slice(2)}` : null;
  if (!teeth) {
    const last = [...w].reverse().find((t) => /^(3[0-9]|4[0-9]|5[0-9])$/.test(t));
    if (last) teeth = `${last}T`;
  }
  return {
    group,
    length,
    teeth,
    power: w.some((t) => t === "PM" || t.endsWith("PM") || t === "POWER"),
    xplr: w.includes("XPLR"),
  };
}

const hasLen = (d: string, len: string) => {
  const alt = len.replace(",", ".");
  return new RegExp(`(^|[^0-9,.])(${len.replace(",", ",")}|${alt.replace(".", "\\.")})([^0-9]|$)`).test(d);
};
const genScore = (d: string) => (/\b(2024|2025|E1)\b/.test(d) ? 2 : 0);

/** Braço (pedivela sem coroa) do grupo e medida. */
export function findArm(items: MexalItem[], group: string, length: string, xplr: boolean): MexalItem | null {
  const c = items.filter((i) => {
    const d = up(i.description);
    return d.includes("W/O CHAINRING") && d.includes("CRANKSET") && d.includes(group) && d.includes("XPLR") === xplr && hasLen(d, length);
  });
  return c.sort((a, b) => genScore(up(b.description)) - genScore(up(a.description)) || a.code.localeCompare(b.code))[0] ?? null;
}

/** Coroa do grupo: "48-35" (dupla) ou "40T" (mono), com ou sem potenciômetro. */
export function findRing(items: MexalItem[], group: string, teeth: string, power: boolean): MexalItem | null {
  const double = teeth.includes("-");
  const c = items.filter((i) => {
    const d = up(i.description);
    if (!d.includes("CHAINRING") || d.includes("CRANKSET") || /SPIDER|AERO|BOLT|BCD/.test(d)) return false;
    if (!d.includes(group)) return false;
    if (/POWER/.test(d) !== power) return false;
    return double ? new RegExp(`\\b${teeth}T?\\b`).test(d) : new RegExp(`\\b${teeth}\\b`).test(d) && !/\d\d-\d\d/.test(d);
  });
  return c.sort((a, b) => genScore(up(b.description)) - genScore(up(a.description)) || a.code.localeCompare(b.code))[0] ?? null;
}

/** Artigo do Mexal mais parecido pela descrição (para códigos que não batem). */
export function suggestItem(items: MexalItem[], line: Pick<InvoiceLine, "description" | "code">): MexalItem | null {
  const fc = crankInfo(line.description);
  const tokens = new Set(words(line.description).filter((t) => t.length >= 2 && !["FC", "ED", "E1", "DUB", "WIDE", "DM", "SRAM"].includes(t)));
  if (fc?.length) tokens.add(fc.length);
  if (fc?.teeth) tokens.add(fc.teeth.replace("T", ""));
  let best: MexalItem | null = null;
  let bestScore = 0;
  for (const i of items) {
    const d = up(i.description);
    if (fc) {
      if (!d.includes("CRANKSET") || (fc.group && !d.includes(fc.group)) || d.includes("XPLR") !== fc.xplr) continue;
      if (fc.length && !hasLen(d, fc.length)) continue;
      if (d.includes("W/O CHAINRING")) continue;
    }
    const dw = new Set(words(d).map((t) => t.replace(/T$/, "")));
    let s = 0;
    for (const t of tokens) if (dw.has(t) || dw.has(t.replace(/T$/, ""))) s += /\d/.test(t) ? 2 : 1;
    if (i.code.slice(0, 11) === line.code.slice(0, 11)) s += 1;
    s += genScore(d) / 4;
    if (s > bestScore) { best = i; bestScore = s; }
  }
  return bestScore >= 3 ? best : null;
}

/** Casa uma linha da fatura com o(s) artigo(s) do Mexal. */
export function matchLine(line: Pick<InvoiceLine, "code" | "description">, items: MexalItem[], saved?: MexalPart[] | null): LineMatch {
  if (saved?.length) return { parts: saved, status: "saved" };
  const byCode = new Map(items.map((i) => [i.code, i]));
  const fc = crankInfo(line.description);
  if (fc?.group && ARM_PRICE[fc.group] != null && fc.length && fc.teeth) {
    const arm = findArm(items, fc.group, fc.length, fc.xplr);
    const ring = arm ? findRing(items, fc.group, fc.teeth, fc.power) : null;
    if (arm && ring) return { parts: [{ code: arm.code, role: "arm" }, { code: ring.code, role: "ring" }], status: "split" };
  }
  const exact = byCode.get(line.code.trim());
  if (exact) {
    const d = up(exact.description);
    const trap = fc && d.includes("CHAINRING") && !d.includes("CRANKSET");
    if (!trap) return { parts: [{ code: exact.code, role: "item" }], status: "exact" };
    const s = suggestItem(items, line);
    return { parts: [{ code: s?.code ?? "", role: "item" }], status: s ? "suggested" : "missing", note: "same_code_other_item" };
  }
  const s = suggestItem(items, line);
  return s ? { parts: [{ code: s.code, role: "item" }], status: "suggested" } : { parts: [{ code: "", role: "item" }], status: "missing" };
}

export interface MexalRow { code: string; qty: number; unit_eur: number; amount_eur: number; role: PartRole; lineIndex: number }

/** Preço do braço: o da linha (se a pessoa mudou) ou o fixo do grupo. */
export function armPriceOf(line: Pick<InvoiceLine, "description" | "mexal">): number {
  if (line.mexal?.arm_price != null) return line.mexal.arm_price;
  return ARM_PRICE[crankInfo(line.description)?.group ?? ""] ?? 0;
}

/** Escolha final da linha: a confirmada na tela, senão a automática. */
export function resolveLine(line: Pick<InvoiceLine, "code" | "description" | "mexal">, items: MexalItem[], saved?: MexalPart[] | null): LineMatch {
  if (line.mexal?.ok && line.mexal.parts.length) return { parts: line.mexal.parts, status: "confirmed" };
  return matchLine(line, items, saved);
}

export type LineProblem = "to_confirm" | "missing" | "unknown" | "ring_negative";

/** Por que a linha ainda não pode ir para o Mexal (nada = pronta). */
export function lineProblem(line: InvoiceLine, m: LineMatch, known: Set<string>, rate: number | null, currency: string): LineProblem | null {
  if (m.parts.some((p) => !p.code.trim())) return "missing";
  if (known.size && m.parts.some((p) => !known.has(p.code.trim()))) return "unknown";
  if (m.status === "suggested") return "to_confirm";
  if (m.parts.some((p) => p.role === "ring")) {
    const unit = toEur(line.unit_price, currency, rate, 3) ?? 0;
    if (unit - armPriceOf(line) <= 0) return "ring_negative";
  }
  return null;
}

/**
 * Linhas que vão para o Mexal, em €: uma por artigo. Pedivela dividido: braço
 * com o preço fixo, coroa com o resto (a soma bate com a linha da fatura).
 */
export function mexalRowsFor(inv: ReadInvoice & { exchange_rate: number | null }, partsOf: (line: InvoiceLine, i: number) => MexalPart[]): MexalRow[] {
  const out: MexalRow[] = [];
  inv.lines.forEach((l, i) => {
    const qty = Number(l.qty) || 0;
    const unit = toEur(l.unit_price, inv.currency, inv.exchange_rate, 3) ?? 0;
    const amount = toEur(l.amount, inv.currency, inv.exchange_rate, 2) ?? 0;
    const parts = partsOf(l, i);
    const arm = parts.find((p) => p.role === "arm");
    const ring = parts.find((p) => p.role === "ring");
    if (arm && ring) {
      const armPrice = armPriceOf(l);
      const armAmount = Math.round(armPrice * qty * 100) / 100;
      out.push({ code: arm.code.trim(), qty, unit_eur: armPrice, amount_eur: armAmount, role: "arm", lineIndex: i });
      out.push({ code: ring.code.trim(), qty, unit_eur: Math.round((unit - armPrice) * 1000) / 1000, amount_eur: Math.round((amount - armAmount) * 100) / 100, role: "ring", lineIndex: i });
      return;
    }
    out.push({ code: (parts[0]?.code || l.code).trim(), qty, unit_eur: unit, amount_eur: amount, role: "item", lineIndex: i });
  });
  return out;
}

/**
 * Lê o "Inventario Articoli" que o Mexal exporta em Excel (XML 2003): código
 * na 1ª coluna, descrição na 2ª, unidade na 4ª.
 */
export function parseMexalInventory(xml: string): MexalItem[] {
  const out = new Map<string, MexalItem>();
  const unesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&");
  for (const row of xml.match(/<Row\b[\s\S]*?<\/Row>/g) ?? []) {
    const cells: string[] = [];
    for (const cell of row.match(/<Cell\b[^>]*?(?:\/>|>[\s\S]*?<\/Cell>)/g) ?? []) {
      const idx = /ss:Index="(\d+)"/.exec(cell)?.[1];
      if (idx) while (cells.length < Number(idx) - 1) cells.push("");
      cells.push(unesc((/<Data\b[^>]*>([\s\S]*?)<\/Data>/.exec(cell)?.[1] ?? "").trim()));
    }
    const [code, description, , um] = cells;
    if (!code || code === "Codice e Descrizione articolo" || !um || code.length > 40 || cells.length < 8) continue;
    out.set(code, { code, description: description ?? "" });
  }
  return [...out.values()];
}
