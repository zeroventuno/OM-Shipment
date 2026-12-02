import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check, Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/modules/common/PageHeader";
import { formatMoney } from "@/modules/requests/api";
import { Tile } from "@/modules/agents/AgentNumbers";
import { yearChoices } from "@/modules/agents/api";
import { TEAM_KEY, bikesOfYear, decideRace, listAthletes, listBikes, listCosts, listRaces, listRequestedRaces, listSocial, socialSummary, summarize } from "./api";
import { AthleteDialog, SELECT } from "./dialogs";
import { useTeamLevel } from "./useTeamLevel";

/*
 * Team atleti (Strumenti → /team): quanto custa cada atleta do time no ano,
 * com o que a oficina faz sem cobrar (peças, mão de obra) e o material dado.
 * mais as provas (inscrição, viagem, hospedagem, alimentação). Retorno:
 * provas corridas, pódios e seguidores. Ordem: quem custou mais primeiro.
 */

export const shortDate = (d: string | null, lang: string) =>
  d ? new Date(`${d}T12:00:00`).toLocaleDateString(lang === "pt" ? "pt-BR" : "it-IT", { day: "2-digit", month: "short" }) : "—";

export default function TeamPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const [year, setYear] = useState(yearChoices()[0]);
  const [adding, setAdding] = useState(false);
  const { canEdit } = useTeamLevel();
  const athletes = useQuery({ queryKey: [...TEAM_KEY, "athletes"], queryFn: listAthletes });
  const costs = useQuery({ queryKey: [...TEAM_KEY, "costs", year], queryFn: () => listCosts(year) });

  const races = useQuery({ queryKey: [...TEAM_KEY, "races", year], queryFn: () => listRaces(year) });
  const requested = useQuery({ queryKey: [...TEAM_KEY, "requested"], queryFn: listRequestedRaces });
  const qc = useQueryClient();
  const decide = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "approved" | "rejected" }) => decideRace(id, status),
    onSuccess: () => qc.invalidateQueries({ queryKey: TEAM_KEY }),
  });
  const social = useQuery({ queryKey: [...TEAM_KEY, "social", year], queryFn: () => listSocial(year) });

  const bikes = useQuery({ queryKey: [...TEAM_KEY, "bikes"], queryFn: () => listBikes() });

  const rows = summarize(athletes.data ?? [], costs.data ?? [], races.data ?? [], bikesOfYear(bikes.data ?? [], year));
  const active = (athletes.data ?? []).filter((a) => a.active).length;
  const sum = (k: "total" | "workshop" | "bikeCost" | "raceCost" | "races" | "podiums" | "wins" | "n") => rows.reduce((s, r) => s + r[k], 0);
  const total = sum("total");
  const soc = (id: string) => socialSummary((social.data ?? []).filter((x) => x.athlete_id === id), year);
  const fmt = (x: number) => x.toLocaleString(lang === "pt" ? "pt-BR" : "it-IT");
  const loading = athletes.isLoading || costs.isLoading || races.isLoading || bikes.isLoading;
  const error = athletes.error ?? costs.error ?? races.error ?? bikes.error ?? social.error;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow={t("tm.eyebrow")} title={t("tm.title")}
        actions={
          <div className="flex items-center gap-2">
            <select aria-label={t("tm.year")} className={cn(SELECT, "h-10 w-auto")} value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {yearChoices().map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            {canEdit && <Button onClick={() => setAdding(true)}><Plus className="mr-2 h-4 w-4" />{t("tm.newAthlete")}</Button>}
          </div>
        } />

      {!!requested.data?.length && (
        <section className="flex flex-col gap-3 rounded-lg border border-foreground bg-card p-4">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-[0.12em]">{t("tm.requests")} · {requested.data.length}</h2>
            <p className="text-xs text-muted-foreground">{t("tm.requestsHint")}</p>
          </div>
          <ul className="flex flex-col divide-y divide-border">
            {requested.data.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold">{r.name}{r.athlete && <> · <Link to={`/team/${r.athlete.id}`} className="underline underline-offset-4">{r.athlete.name}</Link></>}</p>
                  <p className="text-xs text-muted-foreground">{[shortDate(r.race_date, lang) + " " + r.race_date.slice(0, 4), r.location, r.category, r.entry_cost ? `${t("tm.rc.entry_cost")} ${formatMoney(r.entry_cost, lang)}` : null, r.notes].filter(Boolean).join(" · ")}</p>
                </div>
                {canEdit && (
                  <div className="flex gap-1">
                    <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, status: "approved" })}><Check className="mr-1 h-3.5 w-3.5" />{t("tm.approve")}</Button>
                    <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, status: "rejected" })}><X className="mr-1 h-3.5 w-3.5" />{t("tm.reject")}</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>
        : error ? <p className="py-16 text-center text-destructive">{(error as Error).message}</p>
        : !rows.length ? <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{t("tm.empty")}</p>
        : (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Tile label={t("tm.kpi.total")} value={formatMoney(total, lang)} hint={`${t("tm.workshop")} ${formatMoney(sum("workshop"), lang)} · ${t("tm.bikes")} ${formatMoney(sum("bikeCost"), lang)} · ${t("tm.col.races")} ${formatMoney(sum("raceCost"), lang)}`} />
              <Tile label={t("tm.kpi.races")} value={String(sum("races"))} hint={`${t("tm.kpi.visits")} ${sum("n")}`} />
              <Tile label={t("tm.kpi.podiums")} value={String(sum("podiums"))} hint={t("tm.kpi.wins", { count: sum("wins") })} />
              <Tile label={t("tm.kpi.avg")} value={formatMoney(active ? total / active : 0, lang)} hint={`${t("tm.kpi.athletes")} ${active}`} />
            </div>

            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full text-sm">
                <thead className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="px-4 py-3">{t("tm.col.athlete")}</th>
                    <th className="hidden px-3 py-3 text-right sm:table-cell">{t("tm.col.workshop")}</th>
                    <th className="hidden px-3 py-3 text-right sm:table-cell">{t("tm.col.bikes")}</th>
                    <th className="hidden px-3 py-3 text-right sm:table-cell">{t("tm.col.raceCost")}</th>
                    <th className="px-3 py-3 text-right">{t("tm.col.total")}</th>
                    <th className="px-3 py-3 text-right">{t("tm.col.races")}</th>
                    <th className="hidden px-3 py-3 text-right md:table-cell">{t("tm.col.podiums")}</th>
                    <th className="hidden px-4 py-3 text-right md:table-cell">{t("tm.col.followers")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => { const so = soc(r.athlete.id); return (
                    <tr key={r.athlete.id} onClick={() => navigate(`/team/${r.athlete.id}`)}
                      className={cn("cursor-pointer border-b border-border last:border-0 hover:bg-secondary/60", !r.athlete.active && "text-muted-foreground")}>
                      <td className="px-4 py-3">
                        <Link to={`/team/${r.athlete.id}`} className="font-semibold hover:underline" onClick={(e) => e.stopPropagation()}>{r.athlete.name}</Link>
                        <span className="block text-xs text-muted-foreground">{[r.athlete.discipline, !r.athlete.active ? t("tm.inactive") : null].filter(Boolean).join(" · ")}</span>
                      </td>
                      <td className="hidden px-3 py-3 text-right tabular-nums sm:table-cell">{formatMoney(r.workshop, lang)}<span className="block text-xs text-muted-foreground">{r.n} · {shortDate(r.last, lang)}</span></td>
                      <td className="hidden px-3 py-3 text-right tabular-nums sm:table-cell">{formatMoney(r.bikeCost, lang)}</td>
                      <td className="hidden px-3 py-3 text-right tabular-nums sm:table-cell">{formatMoney(r.raceCost, lang)}</td>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums">{formatMoney(r.total, lang)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{r.races}</td>
                      <td className="hidden px-3 py-3 text-right tabular-nums md:table-cell">{r.podiums}{r.wins ? <span className="block text-xs text-muted-foreground">{t("tm.kpi.wins", { count: r.wins })}</span> : null}</td>
                      <td className="hidden px-4 py-3 text-right tabular-nums md:table-cell">
                        {so.followers != null ? fmt(so.followers) : "—"}
                        {so.growth != null && <span className={cn("block text-xs", so.growth < 0 ? "text-destructive" : "text-muted-foreground")}>{so.growth > 0 ? "+" : ""}{fmt(so.growth)}</span>}
                      </td>
                    </tr>
                  ); })}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">{t("tm.note")}</p>
          </>
        )}
      <AthleteDialog open={adding} onClose={() => setAdding(false)} onSaved={(a) => navigate(`/team/${a.id}`)} />
    </div>
  );
}
