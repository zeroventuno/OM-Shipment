import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Check, Download, FileSpreadsheet, FileText, Loader2, Plus, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { FAMILIES_KEY, INVOICES_KEY, MEXAL_SUPPLIERS_KEY, deleteInvoice, getMexalAccount, saveMexalAccount, getInvoice, invoiceFileUrl, listFamilies, markDone, readStoredInvoice, saveFamily, updateInvoice, type PurchaseInvoice } from "./api";
import { downloadControlPdf, downloadMexalCsv, downloadMexalExcel } from "./exports";
import { checkInvoice, familyPrefix, mexalDocNumber, parseInput, toEur, type InvoiceLine, type InvoiceMeta } from "./invoice";
import { StatusBadge, readErrorText } from "./MagazzinoPage";

const fmt = (n: number | null | undefined, d = 2) => (n == null ? "—" : n.toLocaleString("it-IT", { minimumFractionDigits: d, maximumFractionDigits: d }));
const fmtQty = (n: number) => n.toLocaleString("it-IT", { maximumFractionDigits: 3 });

/** Campo numérico que aceita "1.987,08" ou "1987.08" e só grava ao sair. */
function NumField({ value, onChange, className, decimals = 2, ...rest }: { value: number | null; onChange: (n: number | null) => void; className?: string; decimals?: number; "aria-label"?: string; placeholder?: string }) {
  const show = (n: number | null) => (n == null ? "" : n.toLocaleString("it-IT", { minimumFractionDigits: decimals === 3 ? 0 : Math.min(decimals, 2), maximumFractionDigits: decimals, useGrouping: false }));
  const [text, setText] = useState(show(value));
  useEffect(() => setText(show(value)), [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Input
      {...rest}
      inputMode="decimal"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onChange(parseInput(text))}
      className={cn("h-9 text-right tabular-nums", className)}
    />
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 min-w-0">
      <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

type Draft = Pick<PurchaseInvoice, "supplier" | "invoice_number" | "invoice_date" | "currency" | "total" | "exchange_rate" | "meta" | "lines" | "notes">;
const draftOf = (i: PurchaseInvoice): Draft => ({
  supplier: i.supplier, invoice_number: i.invoice_number, invoice_date: i.invoice_date, currency: i.currency,
  total: i.total, exchange_rate: i.exchange_rate, meta: i.meta ?? {}, lines: i.lines ?? [], notes: i.notes,
});

export default function InvoicePage() {
  const { id = "" } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const inv = useQuery({ queryKey: [...INVOICES_KEY, id], queryFn: () => getInvoice(id) });
  const fams = useQuery({ queryKey: FAMILIES_KEY, queryFn: listFamilies });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [famEdits, setFamEdits] = useState<Record<string, string>>({});
  const supplierName = inv.data?.supplier ?? null;
  const mexalAcc = useQuery({ queryKey: [...MEXAL_SUPPLIERS_KEY, supplierName], queryFn: () => getMexalAccount(supplierName), enabled: !!supplierName });
  const [account, setAccount] = useState<string | null>(null);
  const [docNumber, setDocNumber] = useState<string | null>(null);

  useEffect(() => {
    if (inv.data && !dirty) setDraft(draftOf(inv.data));
  }, [inv.data, dirty]);

  const labels = useMemo(() => Object.fromEntries((fams.data ?? []).map((f) => [f.prefix, f.label])), [fams.data]);
  const familyLabel = (p: string) => (labels[p] ? `${p} · ${labels[p]}` : p);

  if (inv.isLoading || !draft) return <p className="py-16 text-center text-muted-foreground">{inv.error ? (inv.error as Error).message : "…"}</p>;
  const data = inv.data!;
  const cur = draft.currency || "EUR";
  const isEur = cur === "EUR";
  const check = checkInvoice(draft);
  const usedFamilies = [...new Set(draft.lines.map((l) => l.family).filter(Boolean))].sort();

  const set = (patch: Partial<Draft>) => { setDraft({ ...draft, ...patch }); setDirty(true); };
  const setMeta = (patch: Partial<InvoiceMeta>) => set({ meta: { ...draft.meta, ...patch } });
  const setLine = (i: number, patch: Partial<InvoiceLine>) => {
    const lines = draft.lines.slice();
    const next = { ...lines[i], ...patch };
    // quantidade ou preço mudou: recalcula o valor da linha
    if (("qty" in patch || "unit_price" in patch) && !("amount" in patch)) next.amount = Math.round(next.qty * next.unit_price * 100) / 100;
    if ("description" in patch && (!lines[i].family || lines[i].family === familyPrefix(lines[i].description))) next.family = familyPrefix(next.description);
    lines[i] = next;
    set({ lines });
  };

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ ok: false, text: readErrorText(t, e) });
    } finally {
      setBusy(null);
    }
  }
  const refresh = async () => {
    setDirty(false);
    await qc.invalidateQueries({ queryKey: INVOICES_KEY });
  };
  const save = () => run("save", async () => {
    await updateInvoice(id, { ...draft, read_by: data.read_by ?? "manual", status: data.status === "new" ? "review" : data.status });
    await refresh();
    setMsg({ ok: true, text: t("mg.saved") });
  });
  const read = (forceAi: boolean) => run("read", async () => {
    if (forceAi && !window.confirm(t("mg.readAiConfirm"))) return;
    await readStoredInvoice(data, { forceAi });
    await refresh();
  });
  const exportsInv = { ...draft, currency: cur };
  const pdfLabels = {
    title: t("pdf.title"), invoice: t("pdf.invoice"), order: t("mg.orderRef"), deliveryNote: t("mg.deliveryNote"), supplierOrder: t("mg.supplierOrder"),
    packages: t("mg.packages"), weight: t("mg.grossWeight"), net: t("pdf.net"), total: t("mg.total"), items: t("pdf.items"), codes: t("pdf.codes"),
    pieces: t("pdf.pieces"), delivery: t("mg.incoterm"), code: t("mg.code"), description: t("mg.description"), qty: t("mg.qty"),
    checkedBy: t("pdf.checkedBy"), date: t("pdf.date"), otherGroup: t("pdf.otherGroup"), codeOne: t("pdf.codeOne"),
  };
  const accountValue = account ?? mexalAcc.data ?? "";
  const numberValue = docNumber ?? mexalDocNumber(draft.invoice_number);
  const mexalMissing = !draft.lines.length ? "lines" : !draft.invoice_date ? "date" : !isEur && !draft.exchange_rate ? "rate" : !/^\d{1,12}$/.test(accountValue) ? "account" : !/^\d{1,9}$/.test(numberValue) ? "number" : null;
  const exportCsv = () => run("csv", async () => {
    if (draft.supplier && accountValue !== (mexalAcc.data ?? "")) {
      await saveMexalAccount(draft.supplier, accountValue);
      await qc.invalidateQueries({ queryKey: MEXAL_SUPPLIERS_KEY });
    }
    await downloadMexalCsv(exportsInv, { account: accountValue, number: numberValue });
  });
  const famValue = (p: string) => famEdits[p] ?? labels[p] ?? "";

  return (
    <div className="flex flex-col gap-6 pb-24">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <Link to="/magazzino" className="eyebrow inline-flex items-center gap-1.5 hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" />{t("mg.back")}</Link>
          <h1 className="page-title truncate">{draft.supplier || data.file_name || "—"}</h1>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <StatusBadge inv={data} />
            {data.read_by && <span>{t(`mg.readBy.${data.read_by}`)}</span>}
            {data.file_path ? (
              <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={async () => window.open(await invoiceFileUrl(data.file_path!), "_blank", "noopener")}>{t("mg.openFile")}</button>
            ) : <span>{t("mg.fileGone")}</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {data.file_path && data.status === "new" && (
            <Button onClick={() => read(false)} disabled={!!busy}>{busy === "read" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}{t("mg.read")}</Button>
          )}
          {data.file_path && data.status !== "new" && data.status !== "done" && (
            <Button variant="outline" onClick={() => read(true)} disabled={!!busy}>{busy === "read" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}{t("mg.readAi")}</Button>
          )}
          <Button variant="outline" onClick={() => downloadMexalExcel(exportsInv, familyLabel)} disabled={!draft.lines.length}><FileSpreadsheet className="mr-2 h-4 w-4" />{t("mg.excel")}</Button>
          <Button variant="outline" onClick={() => run("pdf", () => downloadControlPdf(exportsInv, familyLabel, pdfLabels))} disabled={!draft.lines.length || !!busy}><FileText className="mr-2 h-4 w-4" />{t("mg.pdf")}</Button>
        </div>
      </header>

      {busy === "read" && <p className="text-sm text-muted-foreground"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />{t("mg.reading")}</p>}
      {msg && <p role={msg.ok ? "status" : "alert"} className={cn("rounded-xl px-4 py-3 text-sm", msg.ok ? "bg-secondary" : "border border-destructive/40 bg-destructive/5 text-destructive")}>{msg.text}</p>}

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="mb-4 text-sm font-semibold">{t("mg.header")}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t("mg.supplier")}><Input value={draft.supplier ?? ""} onChange={(e) => set({ supplier: e.target.value || null })} /></Field>
          <Field label={t("mg.number")}><Input value={draft.invoice_number ?? ""} onChange={(e) => set({ invoice_number: e.target.value || null })} className="font-mono" /></Field>
          <Field label={t("mg.date")}><Input type="date" value={draft.invoice_date ?? ""} onChange={(e) => set({ invoice_date: e.target.value || null })} /></Field>
          <Field label={t("mg.currency")}><Input value={cur} maxLength={3} onChange={(e) => set({ currency: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })} className="font-mono uppercase" /></Field>
          <Field label={t("mg.total")}><NumField value={draft.total} onChange={(n) => set({ total: n })} /></Field>
          {!isEur && <Field label={`${t("mg.rate")} · ${t("mg.rateHint", { cur })}`}><NumField value={draft.exchange_rate} decimals={6} onChange={(n) => set({ exchange_rate: n && n > 0 ? n : null })} placeholder="1,17" /></Field>}
          {!isEur && <Field label={t("mg.totalEur")}><p className="flex h-10 items-center font-semibold tabular-nums">{draft.total != null && draft.exchange_rate ? `${fmt(toEur(draft.total, cur, draft.exchange_rate))} €` : <span className="text-sm font-normal text-muted-foreground">{t("mg.rateNeeded")}</span>}</p></Field>}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t("mg.orderRef")}><Input value={draft.meta.order_ref ?? ""} onChange={(e) => setMeta({ order_ref: e.target.value || null })} /></Field>
          <Field label={t("mg.deliveryNote")}><Input value={draft.meta.delivery_note ?? ""} onChange={(e) => setMeta({ delivery_note: e.target.value || null })} /></Field>
          <Field label={t("mg.supplierOrder")}><Input value={draft.meta.supplier_order ?? ""} onChange={(e) => setMeta({ supplier_order: e.target.value || null })} /></Field>
          <Field label={t("mg.packages")}><NumField value={draft.meta.packages ?? null} decimals={0} onChange={(n) => setMeta({ packages: n })} /></Field>
          <Field label={t("mg.grossWeight")}><NumField value={draft.meta.gross_weight ?? null} onChange={(n) => setMeta({ gross_weight: n })} /></Field>
          <Field label={t("mg.netWeight")}><NumField value={draft.meta.net_weight ?? null} onChange={(n) => setMeta({ net_weight: n })} /></Field>
          <Field label={t("mg.incoterm")}><Input value={draft.meta.incoterm ?? ""} onChange={(e) => setMeta({ incoterm: e.target.value || null })} /></Field>
          <Field label={t("mg.payment")}><Input value={draft.meta.payment_terms ?? ""} onChange={(e) => setMeta({ payment_terms: e.target.value || null })} /></Field>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-sm font-semibold">{t("mg.mexal")}</h2>
        <p className="mb-4 text-sm text-muted-foreground">{t("mg.mexalHint")}</p>
        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t("mg.mexalAccount")}><Input inputMode="numeric" value={accountValue} onChange={(e) => setAccount(e.target.value.replace(/\D/g, ""))} placeholder="60100358" className="font-mono" /></Field>
          <Field label={t("mg.mexalNumber")}><Input inputMode="numeric" value={numberValue} onChange={(e) => setDocNumber(e.target.value.replace(/\D/g, ""))} className="font-mono" /></Field>
          <div className="flex flex-col gap-1.5 lg:col-span-2">
            <Button onClick={exportCsv} disabled={!!mexalMissing || dirty || !!busy}>{busy === "csv" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}{t("mg.mexalCsv")}</Button>
            <span className="text-xs text-muted-foreground">{dirty ? t("mg.mexalSaveFirst") : mexalMissing ? t(`mg.mexalMissing.${mexalMissing}`) : t("mg.mexalFiles", { n: numberValue })}</span>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{t("mg.lines")} · {draft.lines.length}</h2>
          <p className={cn("text-sm", check.diff === 0 && !check.badLines.length ? "text-emerald-700" : "text-amber-700")}>
            {check.diff == null ? null : check.diff === 0 ? t("mg.checkOk") : t("mg.checkDiff", { sum: fmt(check.linesTotal), total: fmt(draft.total), diff: fmt(check.diff) })}
            {check.badLines.length > 0 && ` ${t("mg.checkLines", { rows: check.badLines.join(", ") })}`}
          </p>
        </div>
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
              <tr className="border-b border-border">
                <th className="px-2 py-3 w-10">#</th>
                <th className="px-2 py-3 w-36">{t("mg.code")}</th>
                <th className="px-2 py-3">{t("mg.description")}</th>
                <th className="px-2 py-3 w-20">{t("mg.family")}</th>
                <th className="px-2 py-3 w-20 text-right">{t("mg.qty")}</th>
                <th className="px-2 py-3 w-28 text-right">{t("mg.unitPrice")} {cur}</th>
                <th className="px-2 py-3 w-28 text-right">{t("mg.amount")} {cur}</th>
                {!isEur && <th className="px-2 py-3 w-24 text-right">{t("mg.unitEur")}</th>}
                {!isEur && <th className="px-2 py-3 w-28 text-right">{t("mg.amountEur")}</th>}
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {draft.lines.map((l, i) => (
                <tr key={i} className="border-b border-border last:border-0 align-middle">
                  <td className="px-2 py-1.5 text-xs text-muted-foreground tabular-nums">{i + 1}</td>
                  <td className="px-2 py-1.5"><Input aria-label={t("mg.code")} value={l.code} onChange={(e) => setLine(i, { code: e.target.value })} className="h-9 font-mono text-xs" /></td>
                  <td className="px-2 py-1.5"><Input aria-label={t("mg.description")} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} className="h-9 text-xs" /></td>
                  <td className="px-2 py-1.5"><Input aria-label={t("mg.family")} value={l.family} onChange={(e) => setLine(i, { family: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) })} className="h-9 font-mono text-xs" /></td>
                  <td className="px-2 py-1.5"><NumField aria-label={t("mg.qty")} value={l.qty} decimals={3} onChange={(n) => setLine(i, { qty: n ?? 0 })} /></td>
                  <td className="px-2 py-1.5"><NumField aria-label={t("mg.unitPrice")} value={l.unit_price} decimals={4} onChange={(n) => setLine(i, { unit_price: n ?? 0 })} /></td>
                  <td className="px-2 py-1.5"><NumField aria-label={t("mg.amount")} value={l.amount} onChange={(n) => setLine(i, { amount: n ?? 0 })} /></td>
                  {!isEur && <td className="px-2 py-1.5 text-right tabular-nums text-xs">{fmt(toEur(l.unit_price, cur, draft.exchange_rate, 4), 4)}</td>}
                  {!isEur && <td className="px-2 py-1.5 text-right tabular-nums font-semibold">{fmt(toEur(l.amount, cur, draft.exchange_rate))}</td>}
                  <td className="px-1 py-1.5 text-right">
                    <button type="button" aria-label={t("mg.removeLine")} title={t("mg.removeLine")} className="rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-destructive" onClick={() => set({ lines: draft.lines.filter((_, j) => j !== i) })}><X className="h-4 w-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-border font-semibold">
                <td colSpan={4} className="px-2 py-3">
                  <button type="button" className="inline-flex items-center gap-1.5 text-sm font-normal underline-offset-2 hover:underline" onClick={() => set({ lines: [...draft.lines, { pos: String((draft.lines.length + 1) * 10).padStart(5, "0"), code: "", description: "", family: "", qty: 1, unit_price: 0, amount: 0, hs: null, origin: null }] })}>
                    <Plus className="h-4 w-4" />{t("mg.addLine")}
                  </button>
                </td>
                <td className="px-2 py-3 text-right tabular-nums">{fmtQty(draft.lines.reduce((s, l) => s + (l.qty || 0), 0))}</td>
                <td />
                <td className="px-2 py-3 text-right tabular-nums">{fmt(check.linesTotal)}</td>
                {!isEur && <td />}
                {!isEur && <td className="px-2 py-3 text-right tabular-nums">{draft.exchange_rate ? fmt(draft.lines.reduce((s, l) => s + (toEur(l.amount, cur, draft.exchange_rate) ?? 0), 0)) : "—"}</td>}
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {usedFamilies.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-5">
          <h2 className="text-sm font-semibold">{t("mg.families")}</h2>
          <p className="mb-4 text-sm text-muted-foreground">{t("mg.familiesHint")}</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {usedFamilies.map((p) => (
              <div key={p} className="flex items-end gap-2">
                <Field label={t("mg.familyName", { prefix: p })}>
                  <Input value={famValue(p)} onChange={(e) => setFamEdits({ ...famEdits, [p]: e.target.value })} />
                </Field>
                {famEdits[p] !== undefined && famEdits[p] !== (labels[p] ?? "") && (
                  <Button size="sm" variant="outline" className="h-10" onClick={() => run("fam", async () => {
                    await saveFamily(p, famEdits[p]);
                    await qc.invalidateQueries({ queryKey: FAMILIES_KEY });
                    setFamEdits(({ [p]: _, ...rest }) => rest);
                  })}><Check className="h-4 w-4" /></Button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" className="text-destructive" onClick={() => {
          if (window.confirm(t("mg.deleteConfirm", { name: draft.invoice_number || data.file_name || "" }))) {
            run("delete", async () => { await deleteInvoice(data); await qc.invalidateQueries({ queryKey: INVOICES_KEY }); navigate("/magazzino"); });
          }
        }}><Trash2 className="mr-2 h-4 w-4" />{t("mg.delete")}</Button>
        {data.status === "done" ? (
          <Button variant="outline" onClick={() => run("reopen", async () => { await updateInvoice(id, { status: "review" }); await refresh(); })}><RotateCcw className="mr-2 h-4 w-4" />{t("mg.reopen")}</Button>
        ) : data.status === "review" && (
          <Button variant="outline" disabled={dirty || !!busy} onClick={() => {
            if (window.confirm(t("mg.doneConfirm"))) run("done", async () => { await markDone(data); await refresh(); });
          }}><Check className="mr-2 h-4 w-4" />{t("mg.done")}</Button>
        )}
      </div>

      {dirty && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center justify-end gap-3">
            <span className="mr-auto text-sm text-muted-foreground">{t("mg.unsaved")}</span>
            <Button variant="ghost" onClick={() => { setDirty(false); setDraft(draftOf(data)); }}>{t("Cancel")}</Button>
            <Button onClick={save} disabled={!!busy}>{busy === "save" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}{t("mg.save")}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
