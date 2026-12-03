import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Copy, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { formatAddress, type BoxPreset, type CustomerAddress } from "@/modules/requests/api";
import { loadBoxPresets } from "@/modules/shipments/services/importDocsApi";
import { BOX_PRESETS_KEY } from "@/modules/boxes/api";
import { BoxPresetsButton } from "@/modules/boxes/BoxPresetsButton";
import { rowFromPreset } from "@/modules/shipments/services/boxes";
import { sameAddress } from "@/modules/quick/address";
import { Field } from "./fields";
import type { CustomerRow } from "./api";
import { buildQuoteEmail, emptyRow, rowComplete, type QuoteLang, type QuoteRow } from "./quoteEmail";

const SELECT = "h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-sm";
const BILLING = "billing";

/** Gera assunto e texto do pedido de tarifa, para copiar e colar no programa de e-mail. */
export function QuoteEmailDialog({ onClose, customer, addresses }: { onClose: () => void; customer: CustomerRow; addresses: CustomerAddress[] }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const presets = useQuery<BoxPreset[]>({ queryKey: BOX_PRESETS_KEY, queryFn: loadBoxPresets });
  const [lang, setLang] = useState<QuoteLang>(i18n.language?.startsWith("pt") ? "pt" : "it");
  const [addressId, setAddressId] = useState(() => (addresses.find((a) => a.is_default) ?? addresses[0])?.id ?? BILLING);
  const [rows, setRows] = useState<QuoteRow[]>([emptyRow()]);
  const [goodsValue, setGoods] = useState("");
  const [insuranceValue, setInsurance] = useState("");

  const chosen = addresses.find((a) => a.id === addressId);
  const address = chosen
    ? { ...chosen, contact_name: chosen.contact_name || customer.contact_name, phone: chosen.phone || customer.phone }
    : customer;
  const showBilling = !!customer.address_line1 && !addresses.some((a) => sameAddress(a, customer));
  const mail = buildQuoteEmail({ lang, customer, address, rows, goodsValue, insuranceValue });
  const hasAddress = !!address.address_line1;
  const ready = hasAddress && rows.length > 0 && rows.every(rowComplete);

  const setRow = (i: number, patch: Partial<QuoteRow>) => setRows((s) => s.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const applyPreset = (i: number, id: string) => {
    const p = presets.data?.find((x) => x.id === id);
    if (!p) return;
    const { width, height, depth, weight } = rowFromPreset(p);
    setRow(i, { width, height, depth, weight });
  };
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast({ title: t("Copied") }); }
    catch { toast({ title: t("qe.copyFail"), variant: "destructive" }); }
  };
  const fields = [
    ["qty", t("qe.qty")], ["width", t("imp.box.width")], ["height", t("imp.box.height")], ["depth", t("imp.box.depth")], ["weight", t("qe.weight")],
  ] as const;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("qe.title")}</DialogTitle>
          <DialogDescription>{t("qe.hint")}</DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-col gap-4">
            <Field label={t("qe.lang")}>
              <select className={SELECT} value={lang} onChange={(e) => setLang(e.target.value as QuoteLang)}>
                <option value="it">Italiano</option>
                <option value="pt">Português</option>
              </select>
            </Field>
          </div>

          {hasAddress ? (
            <Field label={t("qe.address")}>
              <select className={SELECT} value={addressId} onChange={(e) => setAddressId(e.target.value)}>
                {addresses.map((a) => <option key={a.id} value={a.id}>{[a.label, formatAddress(a)].filter(Boolean).join(" · ")}</option>)}
                {showBilling && <option value={BILLING}>{`${t("qe.billing")} · ${formatAddress(customer)}`}</option>}
              </select>
            </Field>
          ) : <p role="alert" className="text-sm font-semibold text-destructive">{t("qe.noAddress")}</p>}

          <div className="flex flex-col gap-3">
            <span className="eyebrow">{t("qe.parcels")}</span>
            {rows.map((r, i) => (
              <div key={i} className="flex flex-col gap-3 rounded-lg border border-border p-3">
                <div className="flex gap-2">
                  <select className={SELECT} aria-label={t("qe.kind")} value={r.kind} onChange={(e) => setRow(i, { kind: e.target.value as QuoteRow["kind"] })}>
                    <option value="box">{t("qe.box")}</option>
                    <option value="pallet">{t("qe.pallet")}</option>
                  </select>
                  {r.kind === "box" && !!presets.data?.length && (
                    <select className={SELECT} aria-label={t("pl.preset")} value="" onChange={(e) => applyPreset(i, e.target.value)}>
                      <option value="">{t("pl.preset")}</option>
                      {presets.data.map((p) => <option key={p.id} value={p.id}>{`${p.name} · ${p.width}×${p.height}×${p.depth}`}</option>)}
                    </select>
                  )}
                  <button type="button" aria-label={t("Delete")} className="shrink-0 p-3 text-muted-foreground hover:text-destructive"
                    onClick={() => setRows((s) => s.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
                </div>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {fields.map(([k, label]) => (
                    <Field key={k} label={label}>
                      <Input inputMode={k === "qty" ? "numeric" : "decimal"} value={r[k]} onChange={(e) => setRow(i, { [k]: e.target.value })} />
                    </Field>
                  ))}
                </div>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setRows((s) => [...s, emptyRow("box")])}><Plus /> {t("qe.addBox")}</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setRows((s) => [...s, emptyRow("pallet")])}><Plus /> {t("qe.addPallet")}</Button>
              <BoxPresetsButton />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("qe.goods")}><Input value={goodsValue} onChange={(e) => setGoods(e.target.value)} /></Field>
            <Field label={t("qe.insurance")}><Input value={insuranceValue} onChange={(e) => setInsurance(e.target.value)} /></Field>
          </div>

          {hasAddress && !ready && <p className="text-sm text-muted-foreground">{t("qe.incomplete")}</p>}
          {([["qe.subject", "qe.copySubject", mail.subject], ["qe.body", "qe.copyBody", mail.body]] as const).map(([label, action, text]) => (
            <div key={label} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow">{t(label)}</span>
                <Button type="button" size="sm" disabled={!ready} onClick={() => copy(text)}><Copy /> {t(action)}</Button>
              </div>
              <p className="select-text whitespace-pre-line break-words rounded-lg bg-secondary p-4 text-sm">{text}</p>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
