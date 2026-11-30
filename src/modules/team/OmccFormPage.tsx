import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/modules/customers/fields";
import { cn } from "@/lib/utils";
import { byYear, omccFormCancel, omccFormData, omccFormResult, omccFormSubmit, type FormRace } from "./api";

/*
 * Link pessoal do atleta OM.CC (/omcc/<token>), sem login: o calendário de
 * provas dele, a proposta de provas novas (o responsável aprova no
 * Gestionale) e a colocação depois da prova. Só fala com as funções omcc_form_*.
 */

const todayIso = () => new Date().toISOString().slice(0, 10);
const num = (v: string) => Number(String(v).replace(",", ".")) || 0;
const empty = () => ({ race_date: "", name: "", location: "", category: "", entry_cost: "", notes: "" });

export default function OmccFormPage() {
  const { token = "" } = useParams();
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const key = ["omcc-form", token];
  const data = useQuery({ queryKey: key, queryFn: () => omccFormData(token), retry: false });
  const [draft, setDraft] = useState(empty);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: key });

  useEffect(() => { document.title = "OM.CC – Officine Mattio"; }, []);

  const submit = useMutation({
    mutationFn: () => omccFormSubmit(token, { ...draft, name: draft.name.trim(), entry_cost: num(draft.entry_cost) }),
    onSuccess: () => { setDraft(empty()); setSent(true); setError(""); refresh(); },
    onError: () => setError(t("tm.f.invalid")),
  });
  const cancel = useMutation({ mutationFn: (id: string) => omccFormCancel(token, id), onSuccess: refresh });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSent(false);
    if (!draft.name.trim() || !draft.race_date) return setError(t("tm.needRace"));
    if (draft.race_date < todayIso()) return setError(t("tm.f.past"));
    submit.mutate();
  };

  if (data.isLoading) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (data.error || !data.data) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
        <AlertTriangle className="h-8 w-8 text-destructive" />
        <h1 className="text-xl font-bold">{t("tm.f.invalidLink")}</h1>
        <p className="text-sm text-muted-foreground">{t("tm.f.invalidLinkHint")}</p>
      </div>
    );
  }
  const d = data.data;
  const today = todayIso();
  const upcoming = d.races.filter((r) => r.race_date >= today);
  const past = d.races.filter((r) => r.race_date < today && r.status === "approved").reverse();
  const fmt = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString(i18n.language, { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
  const first = d.athlete.name.trim().split(/\s+/)[0];

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-primary text-primary-foreground pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-5 md:px-8">
          <div className="flex shrink-0 flex-col gap-2">
            <img src="/logo.png" alt="Officine Mattio" className="h-6 w-auto self-start invert" />
            <span className="tricolor h-0.5 w-12" aria-hidden="true" />
          </div>
          <span className="text-right text-sm"><span className="block font-semibold">{d.athlete.name}</span><span className="block text-white/70">OM.CC{d.athlete.discipline ? ` · ${d.athlete.discipline}` : ""}</span></span>
        </div>
      </header>

      <main className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-8 md:px-8">
        <div className="flex flex-col gap-2">
          <h1 className="page-title">{t("tm.f.hello", { name: first })}</h1>
          <p className="max-w-xl text-sm text-muted-foreground">{t("tm.f.intro")}</p>
        </div>

        <section className="flex flex-col gap-3">
          <h2 className="text-xs font-bold uppercase tracking-[0.12em]">{t("tm.f.upcoming")}</h2>
          {!upcoming.length ? <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{t("tm.f.noUpcoming")}</p> : (
            <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
              {upcoming.map((r) => (
                <li key={r.id} className={cn("flex items-start justify-between gap-3 p-4 text-sm", r.status === "rejected" && "text-muted-foreground")}>
                  <div className="min-w-0">
                    <p className={cn("font-semibold", r.status === "rejected" && "line-through")}>{r.name}</p>
                    <p className="text-xs text-muted-foreground">{[fmt(r.race_date), r.location, r.category].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <StatusChip status={r.status} />
                    {r.status === "requested" && (
                      <button type="button" disabled={cancel.isPending} onClick={() => window.confirm(t("tm.f.confirmCancel")) && cancel.mutate(r.id)}
                        className="text-xs font-semibold underline underline-offset-4">{t("tm.f.cancel")}</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xs font-bold uppercase tracking-[0.12em]">{t("tm.f.propose")}</h2>
          <form onSubmit={onSubmit} className="grid grid-cols-2 gap-4 rounded-lg border border-border bg-card p-4 sm:p-6">
            <div className="col-span-2"><Field label={`${t("tm.raceName")} *`}><Input value={draft.name} placeholder={t("tm.raceNamePh")} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field></div>
            <div className="col-span-2 sm:col-span-1"><Field label={`${t("tm.date")} *`}><Input type="date" min={today} value={draft.race_date} onChange={(e) => setDraft({ ...draft, race_date: e.target.value })} /></Field></div>
            <div className="col-span-2 sm:col-span-1"><Field label={t("tm.location")}><Input value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} /></Field></div>
            <div className="col-span-2 sm:col-span-1"><Field label={t("tm.category")}><Input value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} /></Field></div>
            <div className="col-span-2 sm:col-span-1"><Field label={t("tm.f.entry")}><Input inputMode="decimal" placeholder="€" value={draft.entry_cost} onChange={(e) => setDraft({ ...draft, entry_cost: e.target.value })} /></Field></div>
            <div className="col-span-2"><Field label={t("tm.notes")}><Textarea rows={2} placeholder={t("tm.f.notesPh")} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></Field></div>
            {error && <p role="alert" className="col-span-2 text-sm font-semibold text-destructive">{error}</p>}
            {sent && <p role="status" className="col-span-2 flex items-center gap-2 text-sm font-semibold"><CheckCircle2 className="h-4 w-4" />{t("tm.f.sent")}</p>}
            <div className="col-span-2 flex justify-end">
              <Button type="submit" disabled={submit.isPending}>{submit.isPending && <Loader2 className="animate-spin" />}{t("tm.f.send")}</Button>
            </div>
          </form>
        </section>

        {!!past.length && (
          <section className="flex flex-col gap-3">
            <h2 className="text-xs font-bold uppercase tracking-[0.12em]">{t("tm.f.past")}</h2>
            <p className="-mt-1 text-xs text-muted-foreground">{t("tm.f.pastHint")}</p>
            <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
              {byYear(past, (r) => r.race_date).flatMap((g) => [
                <li key={`y${g.year}`} className="bg-secondary/60 px-4 py-1.5 text-xs font-bold tabular-nums tracking-[0.12em]">{g.year}</li>,
                ...[...g.items].reverse().map((r) => <PastRace key={r.id} race={r} token={token} fmt={fmt} onSaved={refresh} />),
              ])}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}

function StatusChip({ status }: { status: FormRace["status"] }) {
  const { t } = useTranslation();
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase",
      status === "approved" ? "bg-foreground text-background" : status === "requested" ? "border border-border" : "bg-secondary")}>
      {t(`tm.st.${status}`)}
    </span>
  );
}

/** Prova aprovada que já aconteceu: mostra o resultado ou deixa informar. */
function PastRace({ race, token, fmt, onSaved }: { race: FormRace; token: string; fmt: (s: string) => string; onSaved: () => void }) {
  const { t } = useTranslation();
  const done = race.dnf || race.position != null;
  const [editing, setEditing] = useState(false);
  const [pos, setPos] = useState(race.position ? String(race.position) : "");
  const [tot, setTot] = useState(race.participants ? String(race.participants) : "");
  const [dnf, setDnf] = useState(race.dnf);
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () => omccFormResult(token, race.id, {
      position: dnf ? null : Math.round(num(pos)) || null, participants: Math.round(num(tot)) || null, dnf,
    }),
    onSuccess: () => { setEditing(false); setError(""); onSaved(); },
    onError: () => setError(t("tm.f.invalidResult")),
  });
  const open = editing || !done;
  return (
    <li className="flex flex-col gap-3 p-4 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{race.name}</p>
          <p className="text-xs text-muted-foreground">{[fmt(race.race_date), race.location, race.category].filter(Boolean).join(" · ")}</p>
        </div>
        {done && !editing && (
          <button type="button" onClick={() => setEditing(true)} className="flex shrink-0 items-center gap-2">
            <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold tabular-nums", !race.dnf && race.position! <= 3 ? "bg-foreground text-background" : "bg-secondary")}>
              {race.dnf ? "DNF" : `${race.position}°`}{!race.dnf && race.participants ? <span className="font-normal opacity-70">/{race.participants}</span> : null}
            </span>
            <span className="text-xs underline underline-offset-4">{t("Edit")}</span>
          </button>
        )}
      </div>
      {open && (
        <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold">{t("tm.position")}
            <Input className="w-24" inputMode="numeric" disabled={dnf} value={dnf ? "" : pos} onChange={(e) => setPos(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold">{t("tm.participants")}
            <Input className="w-24" inputMode="numeric" value={tot} onChange={(e) => setTot(e.target.value)} />
          </label>
          <label className="flex h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={dnf} onChange={(e) => setDnf(e.target.checked)} />DNF</label>
          <Button type="submit" size="sm" disabled={save.isPending || (!dnf && !pos.trim())}>{save.isPending && <Loader2 className="animate-spin" />}{t("Save")}</Button>
          {error && <p role="alert" className="w-full text-sm font-semibold text-destructive">{error}</p>}
        </form>
      )}
    </li>
  );
}
