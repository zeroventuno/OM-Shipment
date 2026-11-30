import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BackLink } from "@/modules/common/Detail";
import { formatMoney } from "@/modules/requests/api";
import { Tile } from "@/modules/agents/AgentNumbers";
import { yearChoices } from "@/modules/agents/api";
import { TEAM_KEY, athleteKey, deleteAthlete, deleteCost, getAthlete, laborTotal, listCosts, summarize, type TeamCost } from "./api";
import { AthleteDialog, CostDialog, SELECT } from "./dialogs";
import { shortDate } from "./TeamPage";

/** Ficha do atleta: os gastos do ano, um por linha, e o registro de uma intervenção. */
export default function AthletePage() {
  const { id = "" } = useParams();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [year, setYear] = useState(yearChoices()[0]);
  const [editing, setEditing] = useState(false);
  const [costOpen, setCostOpen] = useState(false);
  const [cost, setCost] = useState<TeamCost | undefined>();
  const athlete = useQuery({ queryKey: [...athleteKey(id)], queryFn: () => getAthlete(id) });
  const costs = useQuery({ queryKey: [...TEAM_KEY, "costs", year, id], queryFn: () => listCosts(year, id) });

  const remove = useMutation({
    mutationFn: () => deleteAthlete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: TEAM_KEY }); navigate("/team"); },
  });
  const removeCost = useMutation({ mutationFn: deleteCost, onSuccess: () => qc.invalidateQueries({ queryKey: TEAM_KEY }) });

  if (athlete.isLoading) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (athlete.error || !athlete.data) return <p className="py-16 text-center text-destructive">{(athlete.error as Error)?.message}</p>;
  const a = athlete.data;
  const s = summarize([a], costs.data ?? [])[0];
  const openCost = (c?: TeamCost) => { setCost(c); setCostOpen(true); };

  return (
    <div className="flex flex-col gap-6">
      <BackLink to="/team">{t("tm.title")}</BackLink>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="eyebrow">{[t("tm.eyebrow"), a.discipline, !a.active ? t("tm.inactive") : null].filter(Boolean).join(" · ")}</p>
          <h1 className="text-3xl font-bold tracking-tight">{a.name}</h1>
          {a.customer && <Link to={`/customers/${a.customer.id}`} className="text-sm underline underline-offset-4">{a.customer.name}</Link>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label={t("tm.year")} className={cn(SELECT, "h-10 w-auto")} value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {yearChoices().map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <Button variant="outline" onClick={() => setEditing(true)}><Pencil className="mr-2 h-4 w-4" />{t("Edit")}</Button>
          <Button onClick={() => openCost()}><Plus className="mr-2 h-4 w-4" />{t("tm.addCost")}</Button>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label={t("tm.kpi.total")} value={formatMoney(s.total, lang)} hint={String(year)} />
        <Tile label={t("tm.kpi.visits")} value={String(s.n)} />
        <Tile label={t("tm.kpi.parts")} value={formatMoney(s.parts, lang)} />
        <Tile label={t("tm.kpi.labor")} value={formatMoney(s.labor, lang)} hint={s.other ? `${t("tm.kpi.other")} ${formatMoney(s.other, lang)}` : undefined} />
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-xs font-bold uppercase tracking-[0.12em]">{t("tm.costs")}</h2>
        {costs.isLoading ? <Loader2 className="h-5 w-5 animate-spin" />
          : !costs.data?.length ? <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{t("tm.noCosts")}</p>
          : (
            <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
              {costs.data.map((c) => (
                <li key={c.id} className="flex items-start gap-3 p-4 text-sm">
                  <span className="hidden w-14 shrink-0 pt-0.5 text-xs font-semibold uppercase text-muted-foreground sm:block">{shortDate(c.cost_date, lang)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{c.description}</p>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-semibold uppercase sm:hidden">{shortDate(c.cost_date, lang)} · </span>
                      {[
                        t(`tm.k.${c.kind}`),
                        c.parts.length ? c.parts.map((p) => (p.qty > 1 ? `${p.qty}× ${p.name}` : p.name)).filter(Boolean).join(", ") : null,
                        c.labor_hours ? `${String(c.labor_hours).replace(".", ",")} h × ${formatMoney(c.labor_rate, lang)} = ${formatMoney(laborTotal(c.labor_hours, c.labor_rate), lang)}` : null,
                      ].filter(Boolean).join(" · ")}
                    </p>
                    {c.ticket && <Link to={`/assistance/${c.ticket.id}`} className="text-xs underline underline-offset-4">{c.ticket.code ?? `#${c.ticket.id.slice(0, 8)}`}</Link>}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-start sm:gap-3">
                  <span className="font-semibold tabular-nums sm:pt-1.5">{formatMoney(c.total, lang)}</span>
                  <div className="flex">
                    <button type="button" aria-label={t("Edit")} title={t("Edit")} onClick={() => openCost(c)} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-secondary"><Pencil className="h-3.5 w-3.5" /></button>
                    <button type="button" aria-label={t("Delete")} title={t("Delete")} onClick={() => window.confirm(t("tm.confirmDeleteCost")) && removeCost.mutate(c.id)} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-secondary"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
      </section>

      {a.notes && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{a.notes}</p>}
      <button type="button" onClick={() => window.confirm(t("tm.confirmDeleteAthlete", { name: a.name })) && remove.mutate()}
        className="self-start text-xs font-semibold text-destructive underline underline-offset-4">{t("tm.deleteAthlete")}</button>

      <AthleteDialog open={editing} onClose={() => setEditing(false)} athlete={a} />
      <CostDialog open={costOpen} onClose={() => setCostOpen(false)} athlete={a} cost={cost} />
    </div>
  );
}
