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
  RACE_COSTS, TEAM_KEY, athleteTickets, laborTotal, lastLaborRate, parseMoney, partsTotal, saveAthlete, saveBike, saveCost, saveRace, saveSocial,
  type Athlete, type CostKind, type Part, type Race, type RaceCostKey, type SocialReading, type TeamBike, type TeamCost,
} from "./api";

export const SELECT = "flex h-11 w-full rounded-md border border-input bg-card px-3 text-sm";
const today = () => new Date().toISOString().slice(0, 10);
const n = (v: string) => Number(String(v).replace(",", ".")) || 0;
const str = (v: number) => (v ? String(v).replace(".", ",") : "");

/* ---------------------------------------------------------------- atleta */

export function AthleteDialog({ open, onClose, athlete, onSaved }: { open: boolean; onClose: () => void; athlete?: Athlete; onSaved?: (a: Athlete) => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const blank = { name: "", discipline: "", joined_on: "", notes: "", social: "", active: true, customer_id: null as string | null, customerName: "" };
  const [v, setV] = useState(blank);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    setError("");
    setV(athlete ? {
      name: athlete.name, discipline: athlete.discipline ?? "", joined_on: athlete.joined_on ?? "", notes: athlete.notes ?? "", social: athlete.social_profile ?? "",
      active: athlete.active, customer_id: athlete.customer_id, customerName: athlete.customer?.name ?? "",
    } : blank);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, athlete]);
  const save = useMutation({
    mutationFn: () => saveAthlete({
      name: v.name.trim(), discipline: v.discipline.trim() || null, joined_on: v.joined_on || null, notes: v.notes.trim() || null,
      social_profile: v.social.trim() || null, active: v.active, customer_id: v.customerName.trim() ? v.customer_id : null,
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
          <div className="col-span-2"><Field label={t("tm.socialProfile")}><Input value={v.social} placeholder={t("tm.socialPh")} onChange={(e) => setV({ ...v, social: e.target.value })} /></Field></div>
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

/* ------------------------------------------------------------------- bici */

export function BikeDialog({ open, onClose, athlete, bike }: { open: boolean; onClose: () => void; athlete: Athlete; bike?: TeamBike }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [v, setV] = useState({ model: "", serial: "", size: "", delivered_on: "", returned_on: "", value: "", cost: "", notes: "" });
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    setError("");
    setV({
      model: bike?.model ?? "", serial: bike?.serial ?? "", size: bike?.size ?? "", delivered_on: bike?.delivered_on ?? today(),
      returned_on: bike?.returned_on ?? "", value: bike?.bike_value != null ? String(bike.bike_value).replace(".", ",") : "", cost: str(bike?.team_cost ?? 0), notes: bike?.notes ?? "",
    });
  }, [open, bike]);
  const save = useMutation({
    mutationFn: () => saveBike({
      athlete_id: athlete.id, model: v.model.trim(), serial: v.serial.trim() || null, size: v.size.trim() || null,
      delivered_on: v.delivered_on, returned_on: v.returned_on || null, bike_value: parseMoney(v.value), team_cost: parseMoney(v.cost) ?? 0,
      notes: v.notes.trim() || null,
    }, bike?.id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: TEAM_KEY }); onClose(); },
    onError: (e: Error) => setError(e.message),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!v.model.trim() || !v.delivered_on) return setError(t("tm.needBike"));
    if (v.returned_on && v.returned_on < v.delivered_on) return setError(t("tm.bike.badDates"));
    if ([v.value, v.cost].some((x) => Number.isNaN(parseMoney(x)))) return setError(t("tm.bike.badMoney"));
    setError("");
    save.mutate();
  };
  const set = (k: keyof typeof v, val: string) => setV((s) => ({ ...s, [k]: val }));
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{bike ? t("tm.editBike") : t("tm.addBike")}</DialogTitle>
          <DialogDescription>{athlete.name}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid grid-cols-2 gap-4">
          <div className="col-span-2"><Field label={`${t("tm.bike.model")} *`}><Input autoFocus={!bike} value={v.model} placeholder={t("tm.bike.modelPh")} onChange={(e) => set("model", e.target.value)} /></Field></div>
          <div className="col-span-1"><Field label={t("tm.bike.serial")}><Input value={v.serial} onChange={(e) => set("serial", e.target.value)} /></Field></div>
          <div className="col-span-1"><Field label={t("tm.bike.size")}><Input value={v.size} onChange={(e) => set("size", e.target.value)} /></Field></div>
          <div className="col-span-2 sm:col-span-1"><Field label={`${t("tm.bike.delivered")} *`}><Input type="date" value={v.delivered_on} onChange={(e) => set("delivered_on", e.target.value)} /></Field></div>
          <div className="col-span-2 sm:col-span-1"><Field label={t("tm.bike.returned")}><Input type="date" value={v.returned_on} onChange={(e) => set("returned_on", e.target.value)} /></Field></div>
          <div className="col-span-2 sm:col-span-1"><Field label={`${t("tm.bike.value")} €`} hint={t("tm.bike.valueHint")}><Input inputMode="decimal" placeholder="€" value={v.value} onChange={(e) => set("value", e.target.value)} /></Field></div>
          <div className="col-span-2 sm:col-span-1"><Field label={`${t("tm.bike.cost")} €`} hint={t("tm.bike.costHint")}><Input inputMode="decimal" placeholder="€" value={v.cost} onChange={(e) => set("cost", e.target.value)} /></Field></div>
          <div className="col-span-2"><Field label={t("tm.notes")}><Textarea rows={2} value={v.notes} onChange={(e) => set("notes", e.target.value)} /></Field></div>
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

/* ------------------------------------------------------------------ prova */

const int = (v: string) => (v.trim() ? Math.max(0, Math.round(n(v))) || null : null);

export function RaceDialog({ open, onClose, athlete, race }: { open: boolean; onClose: () => void; athlete: Athlete; race?: Race }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const blank = {
    race_date: "", name: "", location: "", category: "", position: "", participants: "", dnf: false, other_note: "", notes: "",
    ...Object.fromEntries(RACE_COSTS.map((k) => [k, ""])) as Record<RaceCostKey, string>,
  };
  const [v, setV] = useState(blank);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    setError("");
    setV(race ? {
      race_date: race.race_date, name: race.name, location: race.location ?? "", category: race.category ?? "",
      position: race.position ? String(race.position) : "", participants: race.participants ? String(race.participants) : "",
      dnf: race.dnf, other_note: race.other_note ?? "", notes: race.notes ?? "",
      ...Object.fromEntries(RACE_COSTS.map((k) => [k, str(race[k])])) as Record<RaceCostKey, string>,
    } : blank);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, race]);
  const total = RACE_COSTS.reduce((s, k) => s + n(v[k]), 0);
  const save = useMutation({
    mutationFn: () => saveRace({
      athlete_id: athlete.id, race_date: v.race_date, name: v.name.trim(), location: v.location.trim() || null, category: v.category.trim() || null,
      position: v.dnf ? null : int(v.position), participants: int(v.participants), dnf: v.dnf,
      other_note: v.other_note.trim() || null, notes: v.notes.trim() || null,
      ...Object.fromEntries(RACE_COSTS.map((k) => [k, n(v[k])])) as Record<RaceCostKey, number>,
    }, race?.id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: TEAM_KEY }); onClose(); },
    onError: (e: Error) => setError(e.message),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!v.name.trim() || !v.race_date) return setError(t("tm.needRace"));
    save.mutate();
  };
  const set = (k: keyof typeof blank, val: string | boolean) => setV((s) => ({ ...s, [k]: val }));
  const legend = "mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground";
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{race ? t("tm.editRace") : t("tm.addRace")}</DialogTitle>
          <DialogDescription>{athlete.name}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid grid-cols-2 gap-4">
          <div className="col-span-2"><Field label={`${t("tm.raceName")} *`}><Input autoFocus={!race} value={v.name} placeholder={t("tm.raceNamePh")} onChange={(e) => set("name", e.target.value)} /></Field></div>
          <div className="col-span-2 sm:col-span-1"><Field label={`${t("tm.date")} *`}><Input type="date" value={v.race_date} onChange={(e) => set("race_date", e.target.value)} /></Field></div>
          <div className="col-span-2 sm:col-span-1"><Field label={t("tm.location")}><Input value={v.location} onChange={(e) => set("location", e.target.value)} /></Field></div>
          <div className="col-span-2"><Field label={t("tm.category")}><Input value={v.category} onChange={(e) => set("category", e.target.value)} /></Field></div>

          <fieldset className="col-span-2 grid grid-cols-2 gap-3">
            <legend className={legend}>{t("tm.raceCosts")}</legend>
            {RACE_COSTS.map((k) => (
              <div key={k} className={k === "travel_cost" ? "col-span-2" : "col-span-1"}>
                <Field label={t(`tm.rc.${k}`)}><Input inputMode="decimal" placeholder="€" value={v[k]} onChange={(e) => set(k, e.target.value)} /></Field>
              </div>
            ))}
            {n(v.other_cost) > 0 && <div className="col-span-2"><Field label={t("tm.otherNote")}><Input value={v.other_note} onChange={(e) => set("other_note", e.target.value)} /></Field></div>}
          </fieldset>

          <fieldset className="col-span-2 grid grid-cols-2 gap-3">
            <legend className={legend}>{t("tm.result")}</legend>
            <p className="col-span-2 -mt-1 text-xs text-muted-foreground">{t("tm.resultHint")}</p>
            <div className="col-span-1"><Field label={t("tm.position")}><Input inputMode="numeric" disabled={v.dnf} value={v.dnf ? "" : v.position} onChange={(e) => set("position", e.target.value)} /></Field></div>
            <div className="col-span-1"><Field label={t("tm.participants")}><Input inputMode="numeric" value={v.participants} onChange={(e) => set("participants", e.target.value)} /></Field></div>
            <label className="col-span-2 flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4" checked={v.dnf} onChange={(e) => set("dnf", e.target.checked)} />{t("tm.dnf")}
            </label>
          </fieldset>
          <div className="col-span-2"><Field label={t("tm.notes")}><Textarea rows={2} value={v.notes} onChange={(e) => set("notes", e.target.value)} /></Field></div>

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

/* ---------------------------------------------------------------- social */

/** Dia 1 do mês corrente. */
const firstOfMonth = () => `${today().slice(0, 8)}01`;

export function SocialDialog({ open, onClose, athlete, reading }: { open: boolean; onClose: () => void; athlete: Athlete; reading?: SocialReading }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [v, setV] = useState({ taken_on: "", followers: "", posts: "", last_post_on: "", notes: "" });
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    setError("");
    setV(reading ? {
      taken_on: reading.taken_on, followers: String(reading.followers), posts: reading.posts != null ? String(reading.posts) : "",
      last_post_on: reading.last_post_on ?? "", notes: reading.notes ?? "",
    } : { taken_on: firstOfMonth(), followers: "", posts: "", last_post_on: "", notes: "" });
  }, [open, reading]);
  const save = useMutation({
    mutationFn: () => saveSocial({
      athlete_id: athlete.id, taken_on: v.taken_on, followers: Math.round(n(v.followers.replace(/\./g, ""))),
      posts: v.posts.trim() ? Math.round(n(v.posts.replace(/\./g, ""))) : null, last_post_on: v.last_post_on || null, notes: v.notes.trim() || null,
    }, reading?.id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: TEAM_KEY }); onClose(); },
    onError: (e: Error) => setError(e.message === "duplicate" ? t("tm.dupReading") : e.message),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!v.taken_on || !v.followers.trim()) return setError(`${t("tm.takenOn")} · ${t("tm.followers")}`);
    save.mutate();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{reading ? t("tm.editReading") : t("tm.addReading")}</DialogTitle>
          <DialogDescription>{[athlete.name, athlete.social_profile].filter(Boolean).join(" · ")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid grid-cols-2 gap-4">
          <p className="col-span-2 text-xs text-muted-foreground">{t("tm.readingHint")}</p>
          <div className="col-span-1"><Field label={`${t("tm.takenOn")} *`}><Input type="date" value={v.taken_on} onChange={(e) => setV({ ...v, taken_on: e.target.value })} /></Field></div>
          <div className="col-span-1"><Field label={`${t("tm.followers")} *`}><Input autoFocus inputMode="numeric" value={v.followers} onChange={(e) => setV({ ...v, followers: e.target.value })} /></Field></div>
          <div className="col-span-1"><Field label={t("tm.posts")}><Input inputMode="numeric" value={v.posts} onChange={(e) => setV({ ...v, posts: e.target.value })} /></Field></div>
          <div className="col-span-1"><Field label={t("tm.lastPost")}><Input type="date" value={v.last_post_on} onChange={(e) => setV({ ...v, last_post_on: e.target.value })} /></Field></div>
          <p className="col-span-2 -mt-2 text-xs text-muted-foreground">{t("tm.postsHint")}</p>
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
