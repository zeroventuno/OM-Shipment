import { requireSupabase } from "@/lib/supabase";
import { pdfLines } from "@/modules/shipments/services/pdfText";
import { familyPrefix, parseAmount, parseInvoiceText, type InvoiceLine, type InvoiceMeta, type ReadInvoice } from "./invoice";
import type { MexalItem, MexalPart } from "./mexalMatch";

/*
 * Magazzino: tabela purchase_invoices e arquivos no bucket privado
 * "invoices" (migration 20261217090000_magazzino). O PDF fica guardado só
 * até a fatura ser marcada como caricata; depois é apagado.
 */

export const INVOICES_KEY = ["purchase_invoices"];
export const FAMILIES_KEY = ["item_families"];
const BUCKET = "invoices";

/** new: da leggere · review: da controllare · checked: controllata, manca il Mexal · done: caricata nel Mexal */
export type InvoiceStatus = "new" | "review" | "checked" | "done";
export interface PurchaseInvoice extends ReadInvoice {
  id: string;
  exchange_rate: number | null;
  status: InvoiceStatus;
  read_by: "text" | "ai" | "manual" | null;
  file_path: string | null;
  file_name: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  done_at: string | null;
}
export interface ItemFamily { prefix: string; label: string }

const db = () => requireSupabase();
const num = (v: unknown) => (v == null || v === "" ? null : Number(v));

function fromRow(r: Record<string, unknown>): PurchaseInvoice {
  return { ...(r as unknown as PurchaseInvoice), total: num(r.total), exchange_rate: num(r.exchange_rate), lines: (r.lines as InvoiceLine[]) ?? [], meta: (r.meta as InvoiceMeta) ?? {} };
}

export async function listInvoices(): Promise<PurchaseInvoice[]> {
  const { data, error } = await db().from("purchase_invoices").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(fromRow);
}

export async function getInvoice(id: string): Promise<PurchaseInvoice> {
  const { data, error } = await db().from("purchase_invoices").select("*").eq("id", id).single();
  if (error) throw error;
  return fromRow(data);
}

export type InvoicePatch = Partial<Pick<PurchaseInvoice, "supplier" | "invoice_number" | "invoice_date" | "currency" | "total" | "exchange_rate" | "meta" | "lines" | "status" | "read_by" | "notes">>;

export async function updateInvoice(id: string, patch: InvoicePatch) {
  const { error } = await db().from("purchase_invoices").update(patch).eq("id", id);
  if (error) {
    if (error.code === "23505") throw new Error("duplicate");
    throw error;
  }
}

/** Apaga a fatura e o arquivo, se ainda existir. */
export async function deleteInvoice(inv: Pick<PurchaseInvoice, "id" | "file_path">) {
  if (inv.file_path) await db().storage.from(BUCKET).remove([inv.file_path]);
  const { error } = await db().from("purchase_invoices").delete().eq("id", inv.id);
  if (error) throw error;
}

/** Marca como caricata no Mexal e descarta o PDF (os dados ficam). */
export async function markDone(inv: Pick<PurchaseInvoice, "id" | "file_path">) {
  if (inv.file_path) {
    const { error } = await db().storage.from(BUCKET).remove([inv.file_path]);
    if (error) throw error;
  }
  const { error } = await db().from("purchase_invoices").update({ status: "done", file_path: null }).eq("id", inv.id);
  if (error) throw error;
}

export async function invoiceFileUrl(path: string): Promise<string> {
  const { data, error } = await db().storage.from(BUCKET).createSignedUrl(path, 600);
  if (error) throw error;
  return data.signedUrl;
}

const safeName = (n: string) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.-]+/g, "_").slice(-120);

/** Sobe o arquivo e cria a fatura vazia ("new"). Ler vem depois, em readStoredInvoice. */
export async function uploadInvoice(file: File): Promise<PurchaseInvoice> {
  const { data, error } = await db().from("purchase_invoices").insert({ file_name: file.name }).select().single();
  if (error) throw error;
  const path = `${data.id}/${Date.now()}-${safeName(file.name)}`;
  const up = await db().storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined });
  if (up.error) {
    await db().from("purchase_invoices").delete().eq("id", data.id);
    throw up.error;
  }
  const { data: row, error: e2 } = await db().from("purchase_invoices").update({ file_path: path }).eq("id", data.id).select().single();
  if (e2) throw e2;
  return fromRow(row);
}

export class ReadError extends Error {
  constructor(public code: string, public detail = "") { super(code); }
}

/** Pede a leitura à IA (função /api/read-invoice, com o login de quem está usando). */
async function readWithAi(path: string): Promise<ReadInvoice> {
  const { data } = await db().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ReadError("login_required");
  const res = await fetch("/api/read-invoice", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ path }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ReadError(json.error || `http_${res.status}`, typeof json.detail === "string" ? json.detail : "");
  return normalize(json.invoice);
}

/**
 * Preço unitário líquido (o que vai ao Mexal): com desconto de linha, aplica o
 * desconto; sem desconto mas com conta que não fecha, usa total ÷ quantidade.
 */
export function netUnitPrice(qty: number, unit: number, amount: number, discount: number | null | undefined): number {
  const r4 = (n: number) => Math.round(n * 10000) / 10000;
  const closes = (u: number) => Math.abs(Math.round(qty * u * 100) / 100 - amount) <= 0.02;
  if (discount && discount > 0 && discount < 100) {
    const net = r4(unit * (1 - discount / 100));
    if (!amount || closes(net)) return net;
  }
  if (qty > 0 && amount > 0 && !closes(unit)) return r4(amount / qty);
  return unit;
}

/** Limpa o que veio da IA: números, moeda, família. */
export function normalize(raw: Partial<ReadInvoice> | null | undefined): ReadInvoice {
  const lines = (raw?.lines ?? []).map((l, i) => {
    const description = String(l?.description ?? "").trim();
    const qty = parseAmount(l?.qty as never) ?? 0;
    const amount = parseAmount(l?.amount as never) ?? 0;
    return {
      pos: String(l?.pos || String((i + 1) * 10).padStart(5, "0")),
      code: String(l?.code ?? "").trim(),
      description,
      family: familyPrefix(description),
      qty,
      unit_price: netUnitPrice(qty, parseAmount(l?.unit_price as never) ?? 0, amount, parseAmount((l as { discount?: unknown })?.discount as never)),
      amount,
      hs: l?.hs ? String(l.hs) : null,
      origin: l?.origin ? String(l.origin) : null,
    };
  });
  const currency = /^[A-Z]{3}$/.test(String(raw?.currency ?? "").toUpperCase()) ? String(raw!.currency).toUpperCase() : "EUR";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(raw?.invoice_date ?? "")) ? raw!.invoice_date! : null;
  return {
    supplier: raw?.supplier?.trim() || null,
    invoice_number: raw?.invoice_number ? String(raw.invoice_number).trim() : null,
    invoice_date: date,
    currency,
    total: parseAmount(raw?.total as never),
    meta: { ...(raw?.meta ?? {}), charges: parseAmount(raw?.meta?.charges as never) || null },
    lines,
  };
}

/**
 * Lê a fatura guardada: primeiro o texto do PDF (fornecedores conhecidos, sem
 * custo); se não der, a IA. Grava o resultado e deixa a fatura "review".
 */
export async function readStoredInvoice(inv: Pick<PurchaseInvoice, "id" | "file_path" | "file_name">, opts: { forceAi?: boolean } = {}): Promise<ReadInvoice & { read_by: "text" | "ai" }> {
  if (!inv.file_path) throw new ReadError("file_not_found");
  let result: ReadInvoice | null = null;
  let readBy: "text" | "ai" = "text";
  if (!opts.forceAi && /\.pdf$/i.test(inv.file_path)) {
    const { data, error } = await db().storage.from(BUCKET).download(inv.file_path);
    if (error) throw error;
    const lines = await pdfLines(new Uint8Array(await data.arrayBuffer()));
    result = parseInvoiceText(lines);
  }
  if (!result) {
    result = await readWithAi(inv.file_path);
    readBy = "ai";
  }
  await updateInvoice(inv.id, { ...result, status: "review", read_by: readBy });
  return { ...result, read_by: readBy };
}

export async function listFamilies(): Promise<ItemFamily[]> {
  const { data, error } = await db().from("item_families").select("prefix,label").order("prefix");
  if (error) throw error;
  return data ?? [];
}

export async function saveFamily(prefix: string, label: string) {
  const p = prefix.trim().toUpperCase();
  if (!label.trim()) {
    const { error } = await db().from("item_families").delete().eq("prefix", p);
    if (error) throw error;
    return;
  }
  const { error } = await db().from("item_families").upsert({ prefix: p, label: label.trim(), updated_at: new Date().toISOString() });
  if (error) throw error;
}

// ---------------------------------------------------------------- Mexal

export const MEXAL_SUPPLIERS_KEY = ["mexal_suppliers"];
const supplierKey = (name: string) => name.trim().toLowerCase();

/** Conto do fornecedor no Mexal (SRAM = 60100358), pelo nome lido na fatura. */
export async function getMexalAccount(supplier: string | null): Promise<string> {
  if (!supplier?.trim()) return "";
  const { data, error } = await db().from("mexal_suppliers").select("account").eq("supplier_key", supplierKey(supplier)).maybeSingle();
  if (error) throw error;
  return data?.account ?? "";
}

export async function saveMexalAccount(supplier: string, account: string) {
  const { error } = await db().from("mexal_suppliers").upsert({ supplier_key: supplierKey(supplier), account: account.trim(), updated_at: new Date().toISOString() });
  if (error) throw error;
}

// Artigos do Mexal (Inventario Articoli) e códigos lembrados fattura → Mexal.

export const MEXAL_ITEMS_KEY = ["mexal_items"];
export const MEXAL_MAP_KEY = ["mexal_item_map"];

export async function listMexalItems(): Promise<MexalItem[]> {
  const out: MexalItem[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from("mexal_items").select("code, description").order("code").range(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as MexalItem[]));
    if (!data || data.length < 1000) return out;
  }
}

/** Grava a lista que veio do Mexal; artigos que já existem só mudam a descrição. */
export async function saveMexalItems(items: MexalItem[], onProgress?: (done: number) => void) {
  const now = new Date().toISOString();
  for (let i = 0; i < items.length; i += 500) {
    const chunk = items.slice(i, i + 500).map((it) => ({ code: it.code, description: it.description, updated_at: now }));
    const { error } = await db().from("mexal_items").upsert(chunk);
    if (error) throw error;
    onProgress?.(Math.min(i + 500, items.length));
  }
}

export async function listItemMap(supplier: string | null): Promise<Record<string, MexalPart[]>> {
  if (!supplier?.trim()) return {};
  const { data, error } = await db().from("mexal_item_map").select("supplier_code, parts").eq("supplier_key", supplierKey(supplier));
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((r) => [r.supplier_code as string, r.parts as MexalPart[]]));
}

/** Lembra, para a próxima fatura do mesmo fornecedor, o que foi confirmado agora. */
export async function saveItemMap(supplier: string, entries: { code: string; parts: MexalPart[] }[]) {
  if (!entries.length) return;
  const now = new Date().toISOString();
  const rows = [...new Map(entries.map((e) => [e.code.trim(), e])).values()]
    .filter((e) => e.code.trim() && e.parts.length && e.parts.every((p) => p.code.trim()))
    .map((e) => ({ supplier_key: supplierKey(supplier), supplier_code: e.code.trim(), parts: e.parts.map((p) => ({ code: p.code.trim(), role: p.role })), updated_at: now }));
  if (!rows.length) return;
  const { error } = await db().from("mexal_item_map").upsert(rows);
  if (error) throw error;
}
