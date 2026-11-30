import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/modules/customers/fields";
import { formatMoney } from "@/modules/requests/api";
import { CustomerSearch } from "@/modules/shipments/components/shipments/CustomerSearch";
import {
  TEAM_KEY, athleteTickets, laborTotal, lastLaborRate, partsTotal, saveAthlete, saveCost,
  type Athlete, type CostKind, type Part, type TeamCost,
} from "./api";

export const SELECT = "flex h-11 w-full rounded-md border border-input bg-card px-3 text-sm";
const today = () => new Date().toISOString().slice(0, 10);
const n = (v: string) => Number(String(v).replace(",", ".")) || 0;
const str = (v: number) => (v ? String(v).replace(".", ",") : "");

/* ---------------------------------------------------------------- atleta */

export function AthleteDialog({ open, onClose, athlete, onSaved }: { open: boolean; onClose: () => void; athlete?: Athlete; onSaved?: (a: Athlete) => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const blank = { name: "", discipline: "", joined_on: "", notes: "", active: true, customer_id: null as string | null, customerName: "" };
  const [v, setV] = useState(blank);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    setError("");
    setV(athlete ? {
      name: athlete.name, discipline: athlete.discipline ?? "", joined_on: athlete.joined_on ?? "", notes: athlete.notes ?? "",
      active: athlete.active, customer_id: athlete.customer_id, customerName: athlete.customer?.name ?? "",
    } : blank);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, athlete]);
  const save = useMutation({
    mutationFn: () => saveAthlete({
      name: v.name.trim(), discipline: v.discipline.trim() || null, joined_on: v.joined_on || null, notes: v.notes.trim() || null,
      active: v.active, customer_id: v.customerName.trim() ? v.customer_id : null,
    }, athlete?.id),
    onSuccess: (a) => { qc.invalidateQueries({ queryKey: TEAM_KEY }); onSaved?.(a); onClose(); },
    onError: (e: Error) => setError(e.message),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!v.name.trim()) return setError(t("tm.needName"));
    save.mutate();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{athlete ? t("tm.editAthlete") : t("tm.newAthlete")}</DialogTitle>
          <DialogDescription className="sr-only">{t("tm.title")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid grid-cols-2 gap-4">
          <div className="col-span-2"><Field label={`${t("tm.name")} *`}><Input autoFocus value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field></div>
          <div className="col-span-2 sm:col-span-1"><Field label={t("tm.discipline")}><Input value={v.discipline} placeholder={t("tm.disciplinePh")} onChange={(e) => setV({ ...v, discipline: e.target.value })} /></Field></div>
          <div className="col-span-2 sm:col-span-1"><Field label={t("tm.joined")}><Input type="date" value={v.joined_on} onChange={(e) => setV({ ...v, joined_on: e.target.value })} /></Field></div>
          <div className="col-span-2"><Field label={t("tm.customer")} hint={t("tm.customerHint")}>
            <CustomerSearch value={v.customerName}
              onChange={(name: string) => setV((s) => ({ ...s, customerName: name, customer_id: null }))}
              onSelect={(c: { id: string; name: string }) => setV((s) => ({ ...s, customerName: c.name, customer_id: c.id, name: s.name || c.name }))} />
          </Field></div>
          <div className="col-span-2"><Field label={t("tm.notes")}><Textarea rows={2} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field></div>
          {athlete && (
            <label className="col-span-2 flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} />{t("tm.active")}
            </label>
          )}
          {error && <p role="alert" className="col-span-2 text-sm font-semibold text-destructive">{error}</p>}
          <div className="col-span-2 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>{t("Cancel")}</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />}{t("Save")}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ costo */

type PartRow = { name: string; qty: string; unit_cost: string };
const emptyPart = (): PartRow => ({ name: "", qty: "1", unit_cost: "" });

export function CostDialog({ open, onClose, athlete, cost, ticketId }: {
  open: boolean; onClose: () => void; athlete: Athlete; cost?: TeamCost; ticketId?: string;
}) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [kind, setKind] = useState<CostKind>("workshop");
  const [date, setDate] = useState(today());
  const [description, setDescription] = useState("");
  const [parts, setParts] = useState<PartRow[]>([emptyPart()]);
  const [hours, setHours] = useState("");
  const [rate, setRate] = useState("");
  const [other, setOther] = useState("");
  const [ticket, setTicket] = useState("");
  const [error, setError] = useState("");

  const lastRate = useQuery({ queryKey: [...TEAM_KEY, "rate"], queryFn: lastLaborRate, enabled: open });
  const tickets = useQuery({
    queryKey: [...TEAM_KEY, "tickets", athlete.id],
    queryFn: () => athleteTickets([athlete.name, athlete.customer?.name ?? ""]),
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    setError("");
    if (cost) {
      setKind(cost.kind); setDate(cost.cost_date); setDescription(cost.description);
      setParts(cost.parts.length ? cost.parts.map((p) => ({ name: p.name, qty: str(p.qty), unit_cost: str(p.unit_cost) })) : [emptyPart()]);
      setHours(str(cost.labor_hours)); setRate(str(cost.labor_rate)); setOther(str(cost.other_cost)); setTicket(cost.ticket_id ?? "");
    } else {
      setKind("workshop"); setDate(today()); setDescription(""); setParts([emptyPart()]);
      setHours(""); setRate(""); setOther(""); setTicket(ticketId ?? "");
    }
  }, [open, cost, ticketId]);
  // custo/hora: o último usado, quando ainda vazio
  useEffect(() => {
    if (open && !cost && !rate && lastRate.data) setRate(str(lastRate.data));
  }, [open, cost, rate, lastRate.data]);

  const partList: Part[] = parts.map((p) => ({ name: p.name.trim(), qty: n(p.qty) || 1, unit_cost: n(p.unit_cost) }));
  const showLabor = kind === "workshop";
  const total = partsTotal(partList) + (showLabor ? laborTotal(n(hours), n(rate)) : 0) + n(other);

  const save = useMutation({
    mutationFn: () => saveCost({
      athlete_id: athlete.id, cost_date: date, kind, description: description.trim(), parts: partList,
      labor_hours: showLabor ? n(hours) : 0, labor_rate: showLabor ? n(rate) : 0, other_cost: n(other), ticket_id: ticket || null,
    }, cost?.id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: TEAM_KEY }); onClose(); },
    onError: (e: Error) => setError(e.message),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!description.trim()) return setError(t("tm.needDescription"));
    save.mutate();
  };
  const setPart = (i: number, k: keyof PartRow, val: string) => setParts((ps) => ps.map((p, j) => (j === i ? { ...p, [k]: val } : p)));

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{cost ? t("tm.editCost") : t("tm.addCost")}</DialogTitle>
          <DialogDescription>{athlete.name}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid grid-cols-2 gap-4">
          <div className="col-span-2 sm:col-span-1"><Field label={t("tm.date")}><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field></div>
          <div className="col-span-2 sm:col-span-1"><Field label={t("tm.kind")}>
            <select className={SELECT} value={kind} onChange={(e) => setKind(e.target.value as CostKind)}>
              {(["workshop", "material", "other"] as const).map((k) => <option key={k} value={k}>{t(`tm.k.${k}`)}</option>)}
            </select>
          </Field></div>
          <div className="col-span-2"><Field label={`${t("tm.description")} *`}><Input value={description} placeholder={t("tm.descriptionPh")} onChange={(e) => setDescription(e.target.value)} /></Field></div>

          <fieldset className="col-span-2 flex flex-col gap-2">
            <legend className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{t("tm.parts")}</legend>
            {parts.map((p, i) => (
              <div key={i} className="grid grid-cols-[1fr_3.25rem_5rem_2.25rem] sm:grid-cols-[1fr_4rem_6.5rem_2.25rem] items-center gap-2">
                <Input aria-label={t("tm.part.name")} placeholder={t("tm.part.name")} value={p.name} onChange={(e) => setPart(i, "name", e.target.value)} />
                <Input aria-label={t("tm.part.qty")} inputMode="decimal" value={p.qty} onChange={(e) => setPart(i, "qty", e.target.value)} />
                <Input aria-label={t("tm.part.cost")} placeholder="€" inputMode="decimal" value={p.unit_cost} onChange={(e) => setPart(i, "unit_cost", e.target.value)} />
                <button type="button" aria-label={t("tm.removePart")} title={t("tm.removePart")} disabled={parts.length === 1 && !p.name && !p.unit_cost}
                  onClick={() => setParts((ps) => (ps.length === 1 ? [emptyPart()] : ps.filter((_, j) => j !== i)))}
                  className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-secondary disabled:opacity-30"><X className="h-4 w-4" /></button>
              </div>
            ))}
            <button type="button" onClick={() => setParts((ps) => [...ps, emptyPart()])} className="inline-flex items-center gap-1.5 self-start text-xs font-semibold underline underline-offset-4">
              <Plus className="h-3.5 w-3.5" />{t("tm.addPart")}
            </button>
          </fieldset>

          {showLabor && (
            <>
              <div className="col-span-1"><Field label={t("tm.hours")}><Input inputMode="decimal" placeholder="0,5" value={hours} onChange={(e) => setHours(e.target.value)} /></Field></div>
              <div className="col-span-1"><Field label={t("tm.rate")}><Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></Field></div>
            </>
          )}
          <div className="col-span-2 sm:col-span-1"><Field label={t("tm.otherCost")} hint={t("tm.otherHint")}><Input inputMode="decimal" placeholder="€" value={other} onChange={(e) => setOther(e.target.value)} /></Field></div>
          <div className="col-span-2 sm:col-span-1"><Field label={t("tm.ticket")}>
            <select className={SELECT} value={ticket} onChange={(e) => setTicket(e.target.value)}>
              <option value="">{t("tm.noTicket")}</option>
              {(tickets.data ?? []).map((tk) => (
                <option key={tk.id} value={tk.id}>{tk.code ?? `#${tk.id.slice(0, 8)}`} · {tk.component}</option>
              ))}
              {ticket && !(tickets.data ?? []).some((tk) => tk.id === ticket) && <option value={ticket}>{cost?.ticket?.code ?? `#${ticket.slice(0, 8)}`}</option>}
            </select>
          </Field></div>

          <div className="col-span-2 flex items-baseline justify-between border-t border-border pt-3">
            <span className="text-xs font-bold uppercase tracking-[0.12em]">{t("tm.total")}</span>
            <span className="text-xl font-semibold tabular-nums">{formatMoney(total, i18n.language)}</span>
          </div>
          {error && <p role="alert" className="col-span-2 text-sm font-semibold text-destructive">{error}</p>}
          <div className="col-span-2 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>{t("Cancel")}</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />}{t("Save")}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
