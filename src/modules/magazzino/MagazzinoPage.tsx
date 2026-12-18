import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Database, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LIVE } from "@/lib/live";
import { PageHeader, SearchBox } from "../common/PageHeader";
import { INVOICES_KEY, MEXAL_ITEMS_KEY, ReadError, listInvoices, readStoredInvoice, saveMexalItems, uploadInvoice, type PurchaseInvoice } from "./api";
import { parseMexalInventory } from "./mexalMatch";

const itDay = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const money = (n: number | null, cur: string) => (n == null ? "—" : `${n.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`);

export function StatusBadge({ inv }: { inv: Pick<PurchaseInvoice, "status"> }) {
  const { t } = useTranslation();
  const tone = {
    new: "bg-sky-100 text-sky-900",
    review: "bg-amber-100 text-amber-900",
    checked: "bg-emerald-100 text-emerald-900",
    done: "bg-secondary text-muted-foreground",
  }[inv.status] ?? "bg-secondary text-muted-foreground";
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${tone}`}>{t(`mg.status.${inv.status}`)}</span>;
}

export function readErrorText(t: (k: string, o?: Record<string, unknown>) => string, e: unknown) {
  const code = e instanceof ReadError ? e.code : e instanceof Error ? e.message : String(e);
  const known = ["duplicate", "missing_ai_key", "ai_refused", "too_many_lines", "file_too_large", "unsupported_file", "ai_busy"];
  const text = known.includes(code) ? t(`mg.err.${code}`) : t("mg.err.generic", { code });
  const detail = e instanceof ReadError ? e.detail : "";
  return detail ? `${text} [${detail}]` : text;
}

/** Banco de faturas: sobe os PDFs, lê e lista. */
export default function MagazzinoPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const itemsInput = useRef<HTMLInputElement>(null);
  const [itemsMsg, setItemsMsg] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const { data = [], isLoading, error } = useQuery({ queryKey: INVOICES_KEY, queryFn: listInvoices, ...LIVE });

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    const errs: string[] = [];
    let last: string | null = null;
    for (const f of Array.from(files)) {
      try {
        setBusy(`${t("mg.uploading")} ${f.name}`);
        const inv = await uploadInvoice(f);
        last = inv.id;
        await qc.invalidateQueries({ queryKey: INVOICES_KEY });
        setBusy(`${t("mg.reading")} ${f.name}`);
        await readStoredInvoice(inv).catch((e) => errs.push(`${f.name}: ${readErrorText(t, e)}`));
      } catch (e) {
        errs.push(`${f.name}: ${readErrorText(t, e)}`);
      }
    }
    setBusy(null);
    setErrors(errs);
    if (input.current) input.current.value = "";
    await qc.invalidateQueries({ queryKey: INVOICES_KEY });
    if (files.length === 1 && last && !errs.length) navigate(`/magazzino/${last}`);
  }

  /** Inventario Articoli do Mexal salvo em Excel (XML, windows-1252). */
  async function onItemsFile(file: File | undefined) {
    if (!file) return;
    setErrors([]);
    try {
      const bytes = await file.arrayBuffer();
      const head = new TextDecoder("latin1").decode(bytes.slice(0, 200));
      const enc = /encoding="(windows-1252|iso-8859-1)"/i.test(head) ? "windows-1252" : "utf-8";
      const items = parseMexalInventory(new TextDecoder(enc).decode(bytes));
      if (!items.length) { setItemsMsg(t("mg.mx.uploadEmpty")); return; }
      setBusy(t("mg.mx.uploading", { done: 0, n: items.length }));
      await saveMexalItems(items, (done) => setBusy(t("mg.mx.uploading", { done, n: items.length })));
      await qc.invalidateQueries({ queryKey: MEXAL_ITEMS_KEY });
      setItemsMsg(t("mg.mx.uploaded", { n: items.length }));
    } catch (e) {
      setErrors([`${file.name}: ${readErrorText(t, e)}`]);
    } finally {
      setBusy(null);
      if (itemsInput.current) itemsInput.current.value = "";
    }
  }

  const term = q.trim().toLowerCase();
  const rows = data.filter((i) => !term || [i.supplier, i.invoice_number, i.file_name].some((v) => v?.toLowerCase().includes(term)));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={t("mg.eyebrow")}
        title={t("mg.title")}
        actions={
          <>
            <SearchBox value={q} onChange={setQ} placeholder={t("mg.search")} />
            <input ref={input} type="file" accept="application/pdf,image/jpeg,image/png" multiple className="hidden" onChange={(e) => onFiles(e.target.files)} />
            <input ref={itemsInput} type="file" accept=".xml,text/xml,application/xml" className="hidden" onChange={(e) => onItemsFile(e.target.files?.[0])} />
            <Button variant="outline" onClick={() => itemsInput.current?.click()} disabled={!!busy} title={t("mg.mx.uploadHint")}>
              <Database className="mr-2 h-4 w-4" />
              {t("mg.mx.upload")}
            </Button>
            <Button onClick={() => input.current?.click()} disabled={!!busy}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
              {t("mg.upload")}
            </Button>
          </>
        }
      />
      <p className="-mt-3 text-sm text-muted-foreground">{busy ?? itemsMsg ?? t("mg.uploadHint")}</p>
      {errors.length > 0 && (
        <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {errors.map((e) => <p key={e}>{e}</p>)}
        </div>
      )}
      {isLoading ? (
        <p className="py-16 text-center text-muted-foreground">…</p>
      ) : error ? (
        <p className="py-16 text-center text-destructive">{(error as Error).message}</p>
      ) : rows.length === 0 ? (
        <p className="py-16 text-center text-muted-foreground">{t("mg.empty")}</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
              <tr className="border-b border-border">
                <th className="px-4 py-3">{t("mg.supplier")}</th>
                <th className="px-4 py-3">{t("mg.number")}</th>
                <th className="px-4 py-3">{t("mg.date")}</th>
                <th className="px-4 py-3 text-right">{t("mg.lines")}</th>
                <th className="px-4 py-3 text-right">{t("mg.total")}</th>
                <th className="px-4 py-3">{t("mg.status")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => (
                <tr key={i.id} onClick={() => navigate(`/magazzino/${i.id}`)} className="cursor-pointer border-b border-border last:border-0 hover:bg-muted/40">
                  <td className="px-4 py-3 font-semibold">{i.supplier || <span className="font-normal text-muted-foreground">{i.file_name}</span>}</td>
                  <td className="px-4 py-3 font-mono">{i.invoice_number || "—"}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{itDay(i.invoice_date)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{i.lines.length || "—"}</td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">{money(i.total, i.currency)}</td>
                  <td className="px-4 py-3"><StatusBadge inv={i} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
