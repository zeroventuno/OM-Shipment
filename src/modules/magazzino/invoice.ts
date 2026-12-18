/*
 * Magazzino: o que se faz com uma fatura de fornecedor depois de lida.
 *
 * - leitura do texto de PDFs digitais de fornecedores conhecidos (SRAM), sem
 *   custo; o resto (e as digitalizações, que não têm texto) vai para a IA;
 * - conversão para euro pelo câmbio no padrão italiano (1 € = X na moeda);
 * - famílias pelo começo da descrição (FC, ED…);
 * - linhas somadas para o PDF de conferência (o preço não importa lá);
 * - conferência dos totais.
 */

import type { LineMexal, MexalRow } from "./mexalMatch";

export interface InvoiceLine {
  pos: string;
  code: string;
  description: string;
  family: string;
  qty: number;
  unit_price: number;
  amount: number;
  hs?: string | null;
  origin?: string | null;
  /** Escolha confirmada na tela "Righe per il Mexal" (artigos e preço do braço). */
  mexal?: LineMexal | null;
}

export interface InvoiceMeta {
  order_ref?: string | null;
  order_date?: string | null;
  delivery_note?: string | null;
  delivery_date?: string | null;
  supplier_order?: string | null;
  customer_no?: string | null;
  packages?: number | null;
  gross_weight?: number | null;
  net_weight?: number | null;
  payment_terms?: string | null;
  incoterm?: string | null;
  /** Spese fora dos artigos (frete, embalagem…), que entram no total da fatura. */
  charges?: number | null;
}

export interface ReadInvoice {
  supplier: string | null;
  invoice_number: string | null;
  invoice_date: string | null; // AAAA-MM-DD
  currency: string;
  total: number | null;
  meta: InvoiceMeta;
  lines: InvoiceLine[];
}

const round = (n: number, d = 2) => Math.round((n + Number.EPSILON) * 10 ** d) / 10 ** d;

/** "1.987,08" / "1,987.08" / "57,90" / "4" → número. Vazio ou lixo → null. */
export function parseAmount(raw: string | number | null | undefined): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  let s = String(raw ?? "").replace(/[^\d.,-]/g, "");
  if (!/\d/.test(s)) return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    // o último separador é o decimal
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma > -1) {
    // só vírgula: decimal se tiver 1–3 casas depois e aparecer uma vez
    s = (s.match(/,/g)!.length === 1 && s.length - lastComma - 1 <= 3) ? s.replace(",", ".") : s.replace(/,/g, "");
  } else if (lastDot > -1 && s.match(/\./g)!.length > 1) {
    s = s.replace(/\./g, ""); // 1.234.567
  } else if (lastDot > -1 && s.length - lastDot - 1 === 3 && !/^0\./.test(s)) {
    s = s.replace(".", ""); // 1.234 (milhar)
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Número digitado na tela (padrão italiano): a vírgula é sempre o decimal e
 * os pontos são milhar ("1.987,08", "1,1734"). Sem vírgula, o ponto é o
 * decimal ("1.1734", "57.9"), para quem digita no teclado numérico.
 */
export function parseInput(raw: string | null | undefined): number | null {
  let s = String(raw ?? "").trim().replace(/[^\d.,-]/g, "");
  if (!/\d/.test(s)) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(/,(?=.*,)/g, "").replace(",", ".");
  else if ((s.match(/\./g) ?? []).length > 1) s = s.replace(/\.(?=.*\.)/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** "02.07.2026" / "02/07/2026" → "2026-07-02". */
export function parseDate(raw: string | null | undefined): string | null {
  const m = /(\d{1,2})[./-](\d{1,2})[./-](\d{4})/.exec(raw || "");
  if (!m) return null;
  const [, d, mo, y] = m;
  return `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

/** Família pelo começo da descrição: "FC RED 1 …" → "FC". */
export function familyPrefix(description: string): string {
  const first = (description || "").trim().split(/\s+/)[0]?.toUpperCase() ?? "";
  return /^[A-Z0-9]{1,12}$/.test(first) && /[A-Z]/.test(first) ? first : "";
}

// ---------------------------------------------------------------- leitores

const DATE = String.raw`(\d{2}\.\d{2}\.\d{4})`;

/** Fatura digital da SRAM Corporation Europe (texto do PDF em linhas). */
export function parseSram(lines: string[]): ReadInvoice | null {
  const text = lines.join("\n");
  if (!/SRAM Corporation/i.test(text) || !/Qty\/pcs/i.test(text)) return null;

  const idx = (label: RegExp) => lines.findIndex((l) => label.test(l));
  const nextLine = (label: RegExp) => {
    const i = idx(label);
    return i >= 0 ? (lines[i + 1] ?? "").trim() : "";
  };
  const pair = (label: RegExp) => {
    const m = new RegExp(String.raw`(\S+(?: \S+)*?) \/ ${DATE}$`).exec(nextLine(label));
    return m ? { ref: m[1].trim(), date: parseDate(m[2]) } : null;
  };

  const head = new RegExp(String.raw`(\d{5,}) \/ ${DATE}`).exec(text);
  const yourOrder = pair(/Your order \/ Date/i);
  const delivery = new RegExp(String.raw`Delivery Note \/ Date\s*\n\s*(\d+) \/ ${DATE}`, "i").exec(text);
  const ourOrder = new RegExp(String.raw`Our order \/ Date\s*\n\s*(\d+) \/ ${DATE}`, "i").exec(text);
  const customer = /Customer No[\s\S]*?(\d{5,})/i.exec(text);
  const currency = /Currency\s+([A-Z]{3})/.exec(text)?.[1] ?? "EUR";
  const total = /Final amount\s+([\d.,]+)\s+[A-Z]{3}/i.exec(text)?.[1];

  const out: InvoiceLine[] = [];
  const row = /^(\d{5})\s+(\S+)\s+(\d+(?:[.,]\d+)?)\s+([\d.]*\d,\d{2})\s+([\d.]*\d,\d{2})$/;
  for (let i = 0; i < lines.length; i++) {
    const m = row.exec(lines[i].trim());
    if (!m) continue;
    const description = (lines[i + 1] ?? "").trim();
    let hs: string | null = null;
    let origin: string | null = null;
    for (let j = i + 2; j <= i + 4 && j < lines.length; j++) {
      const h = /^HS#\s*(\d+)/.exec(lines[j].trim());
      if (h) hs = h[1];
      const o = /Country of Origin\s+([A-Z]{2})/.exec(lines[j]);
      if (o) origin = o[1];
    }
    out.push({
      pos: m[1], code: m[2], description, family: familyPrefix(description),
      qty: parseAmount(m[3]) ?? 0, unit_price: parseAmount(m[4]) ?? 0, amount: parseAmount(m[5]) ?? 0, hs, origin,
    });
  }
  if (!out.length) return null;

  const units = /Shipping units\s*:\s*(\d+)/i.exec(text)?.[1];
  return {
    supplier: "SRAM Corporation Europe",
    invoice_number: head?.[1] ?? null,
    invoice_date: head ? parseDate(head[2]) : null,
    currency,
    total: total ? parseAmount(total) : null,
    meta: {
      order_ref: yourOrder?.ref ?? null,
      order_date: yourOrder?.date ?? null,
      delivery_note: delivery?.[1] ?? null,
      delivery_date: delivery ? parseDate(delivery[2]) : null,
      supplier_order: ourOrder?.[1] ?? null,
      customer_no: customer?.[1] ?? null,
      packages: units ? Number(units) : null,
      gross_weight: parseAmount(/Gross weight\s+([\d.,]+)/i.exec(text)?.[1]),
      net_weight: parseAmount(/Net weight\s+([\d.,]+)/i.exec(text)?.[1]),
      payment_terms: nextLine(/^Payment terms$/i) || null,
      incoterm: nextLine(/^Delivery$/i) || null,
    },
    lines: out,
  };
}

/** Leitores de texto conhecidos. Devolve null quando nenhum reconhece a fatura (vai para a IA). */
export function parseInvoiceText(lines: string[]): ReadInvoice | null {
  return parseSram(lines);
}

// ------------------------------------------------------------- conversões

/** Valor em € pelo câmbio italiano (1 € = rate na moeda). EUR ou sem câmbio → null. */
export function toEur(value: number, currency: string, rate: number | null | undefined, decimals = 2): number | null {
  if (currency === "EUR") return round(value, decimals);
  if (!rate || rate <= 0) return null;
  return round(value / rate, decimals);
}

export interface InvoiceCheck {
  linesTotal: number;
  /** total da fatura − soma das linhas (0 = bate) */
  diff: number | null;
  /** posições em que quantidade × preço não dá o valor da linha */
  badLines: string[];
}

export function checkInvoice(inv: Pick<ReadInvoice, "total" | "lines"> & { meta?: InvoiceMeta | null }): InvoiceCheck {
  // as spese (frete…) entram na soma: o total da fatura as inclui
  const linesTotal = round(inv.lines.reduce((s, l) => s + (Number(l.amount) || 0), 0) + (Number(inv.meta?.charges) || 0));
  const badLines = inv.lines
    .filter((l) => Math.abs(round((Number(l.qty) || 0) * (Number(l.unit_price) || 0)) - (Number(l.amount) || 0)) > 0.02)
    .map((l) => l.pos || l.code);
  return { linesTotal, diff: inv.total == null ? null : round(inv.total - linesTotal), badLines };
}

export interface ControlRow { family: string; code: string; description: string; qty: number }

/**
 * Linhas para o PDF de conferência: o mesmo código e descrição viram uma
 * linha só com a quantidade somada; agrupadas por família e ordenadas pelo
 * código, para achar fácil na caixa.
 */
export function controlRows(lines: InvoiceLine[], familyLabel: (prefix: string) => string): { family: string; rows: ControlRow[] }[] {
  const byKey = new Map<string, ControlRow>();
  for (const l of lines) {
    const key = `${l.code.trim().toUpperCase()}|${l.description.trim().toUpperCase()}`;
    const prev = byKey.get(key);
    if (prev) prev.qty = round(prev.qty + (Number(l.qty) || 0), 3);
    else byKey.set(key, { family: familyLabel(l.family) || "—", code: l.code.trim(), description: l.description.trim(), qty: Number(l.qty) || 0 });
  }
  const groups = new Map<string, ControlRow[]>();
  for (const r of byKey.values()) groups.set(r.family, [...(groups.get(r.family) ?? []), r]);
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "it"))
    .map(([family, rows]) => ({ family, rows: rows.sort((a, b) => a.code.localeCompare(b.code, "it", { numeric: true })) }));
}

/** Ordem dos grupos SRAM, do topo para baixo; os outros vêm depois, na ordem da fatura. */
const GROUP_ORDER = ["RED", "FORCE", "RIVAL", "APEX"];

/**
 * Grupo do componente pela descrição: a palavra depois do tipo
 * ("FC RED 1 E1 XPLR…" → RED) e, se a descrição tiver XPLR, a versão XPLR
 * logo depois do grupo ("RED XPLR"). Sem grupo reconhecível: "".
 */
export function groupOf(description: string): string {
  const words = (description || "").trim().toUpperCase().split(/\s+/);
  const g = words[1] ?? "";
  if (!/^[A-Z]{2,}$/.test(g)) return "";
  return words.includes("XPLR") && g !== "XPLR" ? `${g} XPLR` : g;
}

export interface ControlGroup { group: string; families: { family: string; rows: ControlRow[] }[] }

/** Conferência: primeiro por grupo (RED, RED XPLR, FORCE…), dentro dele por tipo de item. */
export function controlGroups(lines: InvoiceLine[], familyLabel: (prefix: string) => string): ControlGroup[] {
  const seen: string[] = [];
  const byGroup = new Map<string, InvoiceLine[]>();
  for (const l of lines) {
    const g = groupOf(l.description);
    if (!byGroup.has(g)) { byGroup.set(g, []); seen.push(g.split(" ")[0]); }
    byGroup.get(g)!.push(l);
  }
  const rank = (g: string) => {
    const base = g.split(" ")[0];
    const known = GROUP_ORDER.indexOf(base);
    const major = !g ? 1e6 : known >= 0 ? known : GROUP_ORDER.length + seen.indexOf(base);
    return major * 2 + (g.endsWith(" XPLR") ? 1 : 0);
  };
  return [...byGroup.entries()]
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([group, ls]) => ({ group, families: controlRows(ls, familyLabel) }));
}

/** Linhas para o Excel do Mexal: exatamente como na fatura, uma por linha, com os valores em €. */
export function mexalRows(inv: ReadInvoice & { exchange_rate: number | null }, familyLabel: (prefix: string) => string) {
  return inv.lines.map((l, i) => ({
    Fornitore: inv.supplier ?? "",
    "N. fattura": inv.invoice_number ?? "",
    "Data fattura": inv.invoice_date ? inv.invoice_date.split("-").reverse().join("/") : "",
    Riga: i + 1,
    "Codice articolo": l.code,
    Descrizione: l.description,
    Famiglia: familyLabel(l.family) || l.family,
    "Quantità": Number(l.qty) || 0,
    "Prezzo unitario": Number(l.unit_price) || 0,
    Importo: Number(l.amount) || 0,
    Valuta: inv.currency,
    "Cambio (1 € =)": inv.currency === "EUR" ? 1 : inv.exchange_rate ?? "",
    "Prezzo unitario €": toEur(Number(l.unit_price) || 0, inv.currency, inv.exchange_rate, 4) ?? "",
    "Importo €": toEur(Number(l.amount) || 0, inv.currency, inv.exchange_rate) ?? "",
    "Codice doganale": l.hs ?? "",
    Origine: l.origin ?? "",
  }));
}

// ---------------------------------------------------------------- Mexal CSV

/** Número do BF no Mexal: os 6 últimos dígitos do número da fatura (SRAM 47236763 → 236763). */
export function mexalDocNumber(invoiceNumber: string | null | undefined): string {
  const digits = String(invoiceNumber ?? "").replace(/\D/g, "");
  return digits.slice(-6).replace(/^0+(?=\d)/, "");
}

const itNum = (n: number, decimals: number) => n.toFixed(decimals).replace(".", ",");

export interface MexalOptions {
  /** Conto del fornitore nel Mexal (SRAM = 60100358). */
  account: string;
  /** Numero del BF; di solito mexalDocNumber(invoice_number). */
  number: string;
  /** Default come nel BF esportato: BF, serie 1, sezione 1, magazzino 2, IVA 22. */
  sigla?: string; serie?: string; sezione?: string; magazzino?: string; aliquota?: string;
}

/**
 * Os 2 CSV do Import CSV > Movimenti di magazzino (testate e righe), com os
 * mesmos cabeçalhos do export do Mexal. Só o necessário é preenchido: coluna
 * vazia o Mexal ignora. Preço em € (3 casas). `rows` vem da tela "Righe per
 * il Mexal" (pedivela dividido etc.); sem ele, uma linha por linha da fatura.
 */
export function mexalCsv(inv: ReadInvoice & { exchange_rate: number | null }, opts: MexalOptions, headers: { testate: readonly string[]; righe: readonly string[] }, rows?: MexalRow[]) {
  const o = { sigla: "BF", serie: "1", sezione: "1", magazzino: "2", aliquota: "22", ...opts };
  if (!/^\d{1,12}$/.test(o.account)) throw new Error("mexal_account");
  if (!/^\d{1,9}$/.test(o.number)) throw new Error("mexal_number");
  if (!inv.invoice_date) throw new Error("mexal_date");
  if (inv.currency !== "EUR" && !inv.exchange_rate) throw new Error("mexal_rate");
  const [y, m, d] = inv.invoice_date.split("-");
  const date = `${d}${m}${y}`;
  const key = { _MMSIG: o.sigla, _MMSER: o.serie, _MMSAZ: o.sezione, _MMNUM: o.number, _MMCLI: o.account, NUMTEST: "1", _MMDAT: date };
  const line = (cols: readonly string[], values: Record<string, string>) =>
    cols.map((c) => (values[c] ?? "").replace(/;/g, ",")).join(";");

  const head = line(headers.testate, {
    ...key, _MMMSI: o.sigla, _MMMSE: o.serie, _MMMNU: o.number, _MMMDA: date,
    _MMEST: "1", _MMMAG: o.magazzino, _MMEVE: "1,000000", _MMEVC: "1,000000",
  });
  const list: MexalRow[] = rows ?? inv.lines.map((l, i) => ({
    code: l.code.trim(), qty: Number(l.qty) || 0, role: "item" as const, lineIndex: i,
    unit_eur: toEur(l.unit_price, inv.currency, inv.exchange_rate, 3) ?? 0,
    amount_eur: toEur(l.amount, inv.currency, inv.exchange_rate, 2) ?? 0,
  }));
  const body = list.map((r, i) => {
    const qty = itNum(r.qty, 2);
    return line(headers.righe, {
      ...key, _MMTPR: "R", TIPART: "1", CODARTDES: r.code, QTA: qty, QTAREAL: qty, DECQTA: "2",
      _MMPRZ: itNum(r.unit_eur, 3), PRZREAL: itNum(r.unit_eur, 3), VALREAL: itNum(r.amount_eur, 2), _MMALI: ` ${o.aliquota}`.padEnd(5), // como no export: " 22  "
      _MMRMAG: o.magazzino, _MMNCRERIGA: String(i + 1), _MMNCRIGAORI: String(i + 1),
    });
  });
  const csv = (cols: readonly string[], body: string[]) => [cols.join(";"), ...body].join("\r\n") + "\r\n";
  return { testate: csv(headers.testate, [head]), righe: csv(headers.righe, body) };
}
