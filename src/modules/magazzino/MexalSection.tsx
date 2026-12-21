import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check, Download, Loader2, Merge, Split } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { MEXAL_ITEMS_KEY, MEXAL_MAP_KEY, MEXAL_SUPPLIERS_KEY, getMexalAccount, listItemMap, listMexalItems, saveItemMap, saveMexalAccount } from "./api";
import { downloadMexalCsv } from "./exports";
import { Field, NumField } from "./fields";
import ItemPicker from "./ItemPicker";
import { mexalDocNumber, type InvoiceLine, type ReadInvoice } from "./invoice";
import { ARM_PRICE, armPriceOf, crankInfo, findArm, findRing, lineProblem, mexalRowsFor, resolveLine, suggestItem, type LineMatch, type MexalPart } from "./mexalMatch";

type Inv = ReadInvoice & { exchange_rate: number | null };
const fmtQty = (n: number) => n.toLocaleString("it-IT", { maximumFractionDigits: 3 });
const fmt = (n: number, d = 2) => n.toLocaleString("it-IT", { minimumFractionDigits: d, maximumFractionDigits: d });

/**
 * Ponto intermediário antes do CSV: cada linha da fatura com o(s) artigo(s)
 * do Mexal. Verde = pronta; âmbar = a confirmar; vermelho = falta acertar.
 */
export default function MexalSection({ inv, dirty, busy, run, setLine }: {
  inv: Inv;
  dirty: boolean;
  busy: string | null;
  run: (label: string, fn: () => Promise<void>) => void;
  setLine: (i: number, patch: Partial<InvoiceLine>) => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const supplier = inv.supplier;
  const acc = useQuery({ queryKey: [...MEXAL_SUPPLIERS_KEY, supplier], queryFn: () => getMexalAccount(supplier), enabled: !!supplier });
  const items = useQuery({ queryKey: MEXAL_ITEMS_KEY, queryFn: listMexalItems, staleTime: 10 * 60_000 });
  const map = useQuery({ queryKey: [...MEXAL_MAP_KEY, supplier], queryFn: () => listItemMap(supplier), enabled: !!supplier });
  const [account, setAccount] = useState<string | null>(null);
  const [docNumber, setDocNumber] = useState<string | null>(null);

  const list = useMemo(() => items.data ?? [], [items.data]);
  const byCode = useMemo(() => new Map(list.map((i) => [i.code, i.description])), [list]);
  const known = useMemo(() => new Set(byCode.keys()), [byCode]);
  const matches: LineMatch[] = useMemo(
    () => inv.lines.map((l) => resolveLine(l, list, map.data?.[l.code.trim()])),
    [inv.lines, list, map.data],
  );
  const problems = inv.lines.map((l, i) => lineProblem(l, matches[i], known, inv.exchange_rate, inv.currency));
  const rows = useMemo(() => mexalRowsFor(inv, (_l, i) => matches[i].parts), [inv, matches]);
  const ready = problems.filter((p) => !p).length;

  const accountValue = account ?? acc.data ?? "";
  const numberValue = docNumber ?? mexalDocNumber(inv.invoice_number);
  const isEur = inv.currency === "EUR";
  const missing = !inv.lines.length ? "lines" : !inv.invoice_date ? "date" : !isEur && !inv.exchange_rate ? "rate"
    : ready < inv.lines.length ? "rows" : !/^\d{1,12}$/.test(accountValue) ? "account" : !/^\d{1,9}$/.test(numberValue) ? "number" : null;

  const setParts = (i: number, parts: MexalPart[], extra: { arm_price?: number | null } = {}) => {
    const l = inv.lines[i];
    setLine(i, { mexal: { parts, ok: true, arm_price: "arm_price" in extra ? extra.arm_price : l.mexal?.arm_price ?? null } });
    remember(l.code, parts);
  };
  // Guarda já na confirmação (não só no CSV): a próxima fatura do fornecedor
  // vem certa mesmo que esta ainda não tenha ido para o Mexal.
  const remember = (code: string, parts: MexalPart[]) => {
    const same = parts.length === 1 && parts[0].code.trim() === code.trim();
    if (!supplier || same || !parts.length || parts.some((p) => !known.has(p.code.trim()))) return;
    saveItemMap(supplier, [{ code, parts }])
      .then(() => qc.invalidateQueries({ queryKey: MEXAL_MAP_KEY }))
      .catch(() => { /* fica para o CSV, que grava de novo */ });
  };
  const splitParts = (l: InvoiceLine): MexalPart[] => {
    const fc = crankInfo(l.description);
    const arm = fc?.group && fc.length ? findArm(list, fc.group, fc.length, fc.xplr) : null;
    const ring = fc?.group && fc.teeth ? findRing(list, fc.group, fc.teeth, fc.power) : null;
    return [{ code: arm?.code ?? "", role: "arm" }, { code: ring?.code ?? "", role: "ring" }];
  };

  const exportCsv = () => run("csv", async () => {
    if (supplier && accountValue !== (acc.data ?? "")) {
      await saveMexalAccount(supplier, accountValue);
      await qc.invalidateQueries({ queryKey: MEXAL_SUPPLIERS_KEY });
    }
    if (supplier) {
      // lembra o que não é código igual, para a próxima fatura vir certa
      await saveItemMap(supplier, inv.lines.flatMap((l, i) => (matches[i].status === "exact" ? [] : [{ code: l.code, parts: matches[i].parts }])));
      await qc.invalidateQueries({ queryKey: MEXAL_MAP_KEY });
    }
    await downloadMexalCsv(inv, { account: accountValue, number: numberValue }, rows);
  });

  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">{t("mg.mx.title")}</h2>
        {inv.lines.length > 0 && (
          <span className={cn("text-sm", ready === inv.lines.length ? "text-emerald-700" : "text-amber-700")}>{t("mg.mx.summary", { ok: ready, n: inv.lines.length })}</span>
        )}
      </div>
      <p className="mb-4 text-sm text-muted-foreground">{t("mg.mx.hint")}</p>
      {items.isSuccess && !list.length && <p className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">{t("mg.mx.noItems")}</p>}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
            <tr className="border-b border-border">
              <th className="w-8 px-2 py-2">#</th>
              <th className="px-2 py-2">{t("mg.mx.invoice")}</th>
              <th className="px-2 py-2"><span className="flex justify-between"><span>{t("mg.mx.mexal")}</span><span>{t("mg.unitEur")}</span></span></th>
              <th className="w-16 px-2 py-2 text-right">{t("mg.qty")}</th>
              <th className="w-44 px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {inv.lines.map((l, i) => {
              const m = matches[i];
              const problem = problems[i];
              const lineRows = rows.filter((r) => r.lineIndex === i);
              const split = m.parts.some((p) => p.role === "arm");
              // só RED e FORCE se dividem (RIVAL entra inteiro no Mexal)
              const canSplit = ARM_PRICE[crankInfo(l.description)?.group ?? ""] != null;
              return (
                <tr key={i} className="border-b border-border align-top last:border-0">
                  <td className="px-2 py-2.5 text-xs text-muted-foreground tabular-nums">{i + 1}</td>
                  <td className="px-2 py-2.5">
                    <div className="font-mono text-xs">{l.code}</div>
                    <div className="text-xs text-muted-foreground">{l.description}</div>
                  </td>
                  <td className="px-2 py-1.5">
                    <div className="flex flex-col gap-2">
                      {m.parts.map((p, j) => (
                        <div key={j} className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-2">
                            {p.role !== "item" && <span className="w-16 shrink-0 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{t(`mg.mx.${p.role}`)}</span>}
                            <ItemPicker
                              label={t("mg.mx.mexal")}
                              placeholder={t("mg.mx.search")}
                              items={list}
                              value={p.code}
                              invalid={!!p.code && known.size > 0 && !known.has(p.code)}
                              onChange={(code) => setParts(i, m.parts.map((q, k) => (k === j ? { ...q, code } : q)))}
                            />
                            {lineRows[j] && (
                              <span className={cn("ml-auto text-right tabular-nums", lineRows[j].unit_eur <= 0 && "font-semibold text-destructive")}>{fmt(lineRows[j].unit_eur, 3)}</span>
                            )}
                          </div>
                          <span className={cn("text-xs", p.role !== "item" && "pl-[4.5rem]", p.code && !byCode.has(p.code) ? "text-destructive" : "text-muted-foreground")}>
                            {p.code ? byCode.get(p.code) ?? t("mg.mx.notFound") : "—"}
                          </span>
                        </div>
                      ))}
                      {split && (
                        <label className="flex items-center gap-2 pl-[4.5rem] text-xs text-muted-foreground">
                          {t("mg.mx.armPrice")}
                          <NumField aria-label={t("mg.mx.armPrice")} value={armPriceOf(l)} onChange={(n) => setParts(i, m.parts, { arm_price: n })} className="h-8 w-24 text-xs" />
                        </label>
                      )}
                      {m.note === "same_code_other_item" && !l.mexal?.ok && <span className="text-xs text-amber-700">{t("mg.mx.sameCode")}</span>}
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{fmtQty(Number(l.qty) || 0)}</td>
                  <td className="px-2 py-2.5">
                    <div className="flex flex-col items-start gap-1.5">
                      <span className={cn(
                        "inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                        !problem ? "bg-emerald-100 text-emerald-900" : problem === "to_confirm" ? "bg-amber-100 text-amber-900" : "bg-red-100 text-red-900",
                      )}>
                        {problem ? t(`mg.mx.problem.${problem}`) : t(`mg.mx.status.${m.status}`)}
                      </span>
                      {problem === "to_confirm" && (
                        <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setParts(i, m.parts)}><Check className="mr-1 h-3.5 w-3.5" />{t("mg.mx.confirm")}</Button>
                      )}
                      {canSplit && !split && (
                        <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline" onClick={() => setParts(i, splitParts(l))}><Split className="h-3.5 w-3.5" />{t("mg.mx.split")}</button>
                      )}
                      {split && (
                        <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline" onClick={() => setParts(i, [{ code: suggestItem(list, l)?.code ?? "", role: "item" }])}><Merge className="h-3.5 w-3.5" />{t("mg.mx.join")}</button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-5 border-t border-border pt-5">
        <h3 className="text-sm font-semibold">{t("mg.mexal")}</h3>
        <p className="mb-4 text-sm text-muted-foreground">{t("mg.mexalHint")}</p>
        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t("mg.mexalAccount")}><Input inputMode="numeric" value={accountValue} onChange={(e) => setAccount(e.target.value.replace(/\D/g, ""))} placeholder="60100358" className="font-mono" /></Field>
          <Field label={t("mg.mexalNumber")}><Input inputMode="numeric" value={numberValue} onChange={(e) => setDocNumber(e.target.value.replace(/\D/g, ""))} className="font-mono" /></Field>
          <div className="flex flex-col gap-1.5 lg:col-span-2">
            <Button onClick={exportCsv} disabled={!!missing || dirty || !!busy}>{busy === "csv" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}{t("mg.mexalCsv")}</Button>
            <span className="text-xs text-muted-foreground">{dirty ? t("mg.mexalSaveFirst") : missing ? t(`mg.mexalMissing.${missing}`) : t("mg.mexalFiles", { n: numberValue })}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
