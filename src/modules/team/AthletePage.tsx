import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check, Copy, ExternalLink, Loader2, MessageCircle, Pencil, Plus, Trash2, X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { newLinkToken } from "@/modules/ferie/logic";
import { waShareUrl } from "@/modules/ferie/whatsapp";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BackLink } from "@/modules/common/Detail";
import { formatMoney } from "@/modules/requests/api";
import { Tile } from "@/modules/agents/AgentNumbers";
import { yearChoices } from "@/modules/agents/api";
import {
  TEAM_KEY, athleteKey, bikesOfYear, deleteAthlete, deleteBike, deleteCost, deleteRace, deleteSocial, getAthlete, laborTotal, listAthleteRaces, listBikes, listCosts, listSocial,
  RACE_COSTS, byYear, decideRace, omccLink, raceDone, raceStatus, setAthleteToken, socialRows, socialSummary, summarize,
  type Athlete, type Race, type SocialReading, type TeamBike, type TeamCost,
} from "./api";
import { AthleteDialog, BikeDialog, CostDialog, RaceDialog, SELECT, SocialDialog } from "./dialogs";
import { useTeamLevel } from "./useTeamLevel";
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
  const { canEdit } = useTeamLevel();
  const [costOpen, setCostOpen] = useState(false);
  const [cost, setCost] = useState<TeamCost | undefined>();
  const athlete = useQuery({ queryKey: [...athleteKey(id)], queryFn: () => getAthlete(id) });
  const costs = useQuery({ queryKey: [...TEAM_KEY, "costs", year, id], queryFn: () => listCosts(year, id) });
  // o calendário mostra todos os anos (com separador); os números, só o ano escolhido
  const races = useQuery({ queryKey: [...TEAM_KEY, "races", "all", id], queryFn: () => listAthleteRaces(id) });
  const yearRaces = (races.data ?? []).filter((r) => r.race_date.startsWith(String(year)));
  const social = useQuery({ queryKey: [...TEAM_KEY, "social", year, id], queryFn: () => listSocial(year, id) });
  const bikes = useQuery({ queryKey: [...TEAM_KEY, "bikes", id], queryFn: () => listBikes(id) });
  const [bikeOpen, setBikeOpen] = useState(false);
  const [bike, setBike] = useState<TeamBike | undefined>();
  const [raceOpen, setRaceOpen] = useState(false);
  const [race, setRace] = useState<Race | undefined>();
  const [readingOpen, setReadingOpen] = useState(false);
  const [reading, setReading] = useState<SocialReading | undefined>();

  const remove = useMutation({
    mutationFn: () => deleteAthlete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: TEAM_KEY }); navigate("/team"); },
  });
  const removeCost = useMutation({ mutationFn: deleteCost, onSuccess: () => qc.invalidateQueries({ queryKey: TEAM_KEY }) });
  const decide = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "approved" | "rejected" }) => decideRace(id, status),
    onSuccess: () => qc.invalidateQueries({ queryKey: TEAM_KEY }),
  });
  const removeRace = useMutation({ mutationFn: deleteRace, onSuccess: () => qc.invalidateQueries({ queryKey: TEAM_KEY }) });
  const removeBike = useMutation({ mutationFn: deleteBike, onSuccess: () => qc.invalidateQueries({ queryKey: TEAM_KEY }) });
  const removeReading = useMutation({ mutationFn: deleteSocial, onSuccess: () => qc.invalidateQueries({ queryKey: TEAM_KEY }) });

  if (athlete.isLoading) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (athlete.error || !athlete.data) return <p className="py-16 text-center text-destructive">{(athlete.error as Error)?.message}</p>;
  const a = athlete.data;
  const s = summarize([a], costs.data ?? [], yearRaces, bikesOfYear(bikes.data ?? [], year))[0];
  const soc = socialSummary(social.data ?? [], year);
  const rows = socialRows(social.data ?? [], year).reverse();
  const openCost = (c?: TeamCost) => { setCost(c); setCostOpen(true); };
  const openBike = (b?: TeamBike) => { setBike(b); setBikeOpen(true); };
  const openRace = (r?: Race) => { setRace(r); setRaceOpen(true); };
  const openReading = (r?: SocialReading) => { setReading(r); setReadingOpen(true); };
  const num = (x: number) => x.toLocaleString(lang === "pt" ? "pt-BR" : "it-IT");
  const signed = (x: number) => `${x > 0 ? "+" : ""}${num(x)}`;
  const profileUrl = socialUrl(a.social_profile);

  return (
    <div className="flex flex-col gap-6">
      <BackLink to="/team">{t("tm.title")}</BackLink>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="eyebrow">{[t("tm.eyebrow"), a.discipline, !a.active ? t("tm.inactive") : null].filter(Boolean).join(" · ")}</p>
          <h1 className="text-3xl font-bold tracking-tight">{a.name}</h1>
          <div className="flex flex-wrap gap-x-4 text-sm">
            {a.customer && <Link to={`/customers/${a.customer.id}`} className="underline underline-offset-4">{a.customer.name}</Link>}
            {a.social_profile && (profileUrl
              ? <a href={profileUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-4">{a.social_profile}<ExternalLink className="h-3 w-3" /></a>
              : <span>{a.social_profile}</span>)}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label={t("tm.year")} className={cn(SELECT, "h-10 w-auto")} value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {yearChoices().map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          {canEdit && <Button variant="outline" onClick={() => setEditing(true)}><Pencil className="mr-2 h-4 w-4" />{t("Edit")}</Button>}
        </div>
      </header>

      {canEdit && <LinkCard athlete={a} />}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label={t("tm.kpi.total")} value={formatMoney(s.total, lang)}
          hint={`${t("tm.workshop")} ${formatMoney(s.workshop, lang)} · ${t("tm.bikes")} ${formatMoney(s.bikeCost, lang)} · ${t("tm.col.races")} ${formatMoney(s.raceCost, lang)}`} />
        <Tile label={t("tm.kpi.races")} value={String(s.races)} hint={`${t("tm.kpi.podiums")} ${s.podiums} · ${t("tm.kpi.wins", { count: s.wins })}`} />
        <Tile label={t("tm.kpi.followers")} value={soc.followers != null ? num(soc.followers) : "—"}
          hint={[soc.growth != null ? t("tm.kpi.growth", { n: signed(soc.growth) }) : null, soc.posts != null ? t("tm.kpi.postsYear", { n: soc.posts }) : null].filter(Boolean).join(" · ") || undefined} />
        <Tile label={t("tm.kpi.visits")} value={String(s.n)} hint={`${t("tm.kpi.parts")} ${formatMoney(s.parts, lang)} · ${t("tm.kpi.labor")} ${formatMoney(s.labor, lang)}`} />
      </div>

      <section className="flex flex-col gap-3">
        <SectionHead title={t("tm.bikes")} action={canEdit ? t("tm.addBike") : undefined} onAdd={() => openBike()} />
        {bikes.isLoading ? <Loader2 className="h-5 w-5 animate-spin" />
          : bikes.error ? <p className="text-sm text-destructive">{(bikes.error as Error).message}</p>
          : !bikes.data?.length ? <Empty>{t("tm.noBikes")}</Empty>
          : (
            <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
              {bikes.data.map((b) => (
                <li key={b.id} className={cn("flex items-start gap-3 p-4 text-sm", b.returned_on && "text-muted-foreground")}>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{b.model}</p>
                    <p className="text-xs text-muted-foreground">
                      {[b.size ? `${t("tm.bike.size")} ${b.size}` : null, b.serial ? `${t("tm.bike.serial")} ${b.serial}` : null,
                        b.bike_value != null ? `${t("tm.bike.value")} ${formatMoney(b.bike_value, lang)}` : null, b.notes].filter(Boolean).join(" · ")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {`${t("tm.bike.from")} ${fullDate(b.delivered_on, lang)}`} · {b.returned_on ? `${t("tm.bike.back")} ${fullDate(b.returned_on, lang)}` : t("tm.bike.out")}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-start sm:gap-3">
                    <span className={cn("tabular-nums sm:pt-1.5", b.team_cost && "font-semibold")}>{b.team_cost ? formatMoney(b.team_cost, lang) : "—"}</span>
                    {canEdit && <RowActions onEdit={() => openBike(b)} onDelete={() => window.confirm(t("tm.confirmDeleteBike")) && removeBike.mutate(b.id)} />}
                  </div>
                </li>
              ))}
            </ul>
          )}
      </section>

      <section className="flex flex-col gap-3">
        <SectionHead title={t("tm.races")} action={canEdit ? t("tm.addRace") : undefined} onAdd={() => openRace()} />
        {races.isLoading ? <Loader2 className="h-5 w-5 animate-spin" />
          : !races.data?.length ? <Empty>{t("tm.noRaces")}</Empty>
          : (
            <div className="flex flex-col gap-5">
            {byYear(races.data, (r) => r.race_date).map((g) => {
              const ys = summarize([a], [], g.items)[0];
              return (
            <div key={g.year} className="flex flex-col gap-2">
              <div className="flex items-baseline gap-3 border-b-2 border-foreground pb-1.5">
                <span className="text-2xl font-bold tabular-nums">{g.year}</span>
                <span className="text-xs text-muted-foreground">{[t("tm.yearRaces", { count: ys.races }), `${t("tm.kpi.podiums")} ${ys.podiums}`, t("tm.kpi.wins", { count: ys.wins }), ys.raceCost ? formatMoney(ys.raceCost, lang) : null].filter(Boolean).join(" · ")}</span>
              </div>
            <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
              {g.items.map((r) => (
                <li key={r.id} className={cn("flex items-start gap-3 p-4 text-sm", raceStatus(r) === "rejected" && "text-muted-foreground", raceStatus(r) === "requested" && "bg-secondary/40")}>
                  <span className="hidden w-14 shrink-0 pt-0.5 text-xs font-semibold uppercase text-muted-foreground sm:block">{shortDate(r.race_date, lang)}</span>
                  <div className="min-w-0 flex-1">
                    {canEdit ? <button type="button" onClick={() => openRace(r)} className="text-left font-semibold hover:underline">{r.name}</button> : <p className="font-semibold">{r.name}</p>}
                    <p className="text-xs text-muted-foreground">
                      <span className="font-semibold uppercase sm:hidden">{shortDate(r.race_date, lang)} · </span>
                      {[r.location, r.category, r.total ? RACE_PARTS(r, t, lang) : null].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-start sm:gap-3">
                    {raceStatus(r) === "approved" ? <ResultBadge race={r} /> : <StatusChip race={r} />}
                    {canEdit && raceStatus(r) === "requested" && (
                      <div className="flex gap-1">
                        <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, status: "approved" })}><Check className="mr-1 h-3.5 w-3.5" />{t("tm.approve")}</Button>
                        <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, status: "rejected" })}><X className="mr-1 h-3.5 w-3.5" />{t("tm.reject")}</Button>
                      </div>
                    )}
                    <span className={cn("tabular-nums sm:pt-1", r.total ? "font-semibold" : "text-muted-foreground")}>{r.total ? formatMoney(r.total, lang) : "—"}</span>
                    {canEdit && <RowActions onEdit={() => openRace(r)} onDelete={() => window.confirm(t("tm.confirmDeleteRace")) && removeRace.mutate(r.id)} />}
                  </div>
                </li>
              ))}
            </ul>
            </div>
              );
            })}
            </div>
          )}
      </section>

      <section className="flex flex-col gap-3">
        <SectionHead title={t("tm.social")} action={canEdit ? t("tm.addReading") : undefined} onAdd={() => openReading()} />
        {social.isLoading ? <Loader2 className="h-5 w-5 animate-spin" />
          : !rows.length ? <Empty>{t("tm.noReadings")}</Empty>
          : (
            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full text-sm">
                <thead className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="px-4 py-3">{t("tm.date")}</th>
                    <th className="px-3 py-3 text-right">{t("tm.followers")}</th>
                    <th className="px-3 py-3 text-right">Δ</th>
                    <th className="hidden px-3 py-3 text-right sm:table-cell">{t("tm.posts")}</th>
                    <th className="hidden px-3 py-3 text-right sm:table-cell">{t("tm.lastPost")}</th>
                    <th className="w-20 px-2 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-border last:border-0">
                      <td className="px-4 py-2.5 font-semibold">{shortDate(r.taken_on, lang)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{num(r.followers)}</td>
                      <td className={cn("px-3 py-2.5 text-right tabular-nums", r.dFollowers != null && r.dFollowers < 0 && "text-destructive")}>{r.dFollowers != null ? signed(r.dFollowers) : "—"}</td>
                      <td className="hidden px-3 py-2.5 text-right tabular-nums sm:table-cell">{r.posts != null ? `${num(r.posts)}${r.dPosts != null ? ` (${signed(r.dPosts)})` : ""}` : "—"}</td>
                      <td className="hidden px-3 py-2.5 text-right text-muted-foreground sm:table-cell">{r.last_post_on ? `${shortDate(r.last_post_on, lang)} · ${t("tm.daysAgo", { n: daysBetween(r.last_post_on, r.taken_on) })}` : "—"}</td>
                      <td className="px-2 py-1.5">{canEdit && <RowActions onEdit={() => openReading(r)} onDelete={() => window.confirm(t("tm.confirmDeleteReading")) && removeReading.mutate(r.id)} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </section>

      <section className="flex flex-col gap-3">
        <SectionHead title={t("tm.costs")} action={canEdit ? t("tm.addCost") : undefined} onAdd={() => openCost()} />
        {costs.isLoading ? <Loader2 className="h-5 w-5 animate-spin" />
          : !costs.data?.length ? <Empty>{t("tm.noCosts")}</Empty>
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
                  {canEdit && <RowActions onEdit={() => openCost(c)} onDelete={() => window.confirm(t("tm.confirmDeleteCost")) && removeCost.mutate(c.id)} />}
                  </div>
                </li>
              ))}
            </ul>
          )}
      </section>

      {a.notes && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{a.notes}</p>}
      {canEdit && <button type="button" onClick={() => window.confirm(t("tm.confirmDeleteAthlete", { name: a.name })) && remove.mutate()}
        className="self-start text-xs font-semibold text-destructive underline underline-offset-4">{t("tm.deleteAthlete")}</button>}

      <AthleteDialog open={editing} onClose={() => setEditing(false)} athlete={a} />
      <CostDialog open={costOpen} onClose={() => setCostOpen(false)} athlete={a} cost={cost} />
      <BikeDialog open={bikeOpen} onClose={() => setBikeOpen(false)} athlete={a} bike={bike} />
      <RaceDialog open={raceOpen} onClose={() => setRaceOpen(false)} athlete={a} race={race} />
      <SocialDialog open={readingOpen} onClose={() => setReadingOpen(false)} athlete={a} reading={reading} />
    </div>
  );
}

/** @nome vira link do Instagram; link é usado como está. */
function socialUrl(profile: string | null): string | null {
  const p = profile?.trim();
  if (!p) return null;
  if (/^https?:\/\//i.test(p)) return p;
  if (/^[\w.]+\.[a-z]{2,}\//i.test(p)) return `https://${p}`;
  const handle = p.replace(/^@/, "");
  return /^[\w.]{1,30}$/.test(handle) ? `https://www.instagram.com/${handle}/` : null;
}

const fullDate = (d: string, lang: string) => `${shortDate(d, lang)} ${d.slice(0, 4)}`;
const daysBetween = (from: string, to: string) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000));

function RACE_PARTS(r: Race, t: (k: string) => string, lang: string) {
  return RACE_COSTS.filter((k) => r[k]).map((k) => `${t(`tm.rc.${k}`).split(" (")[0]} ${formatMoney(r[k], lang)}`).join(", ");
}

function StatusChip({ race }: { race: Race }) {
  const { t } = useTranslation();
  const st = raceStatus(race);
  return <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase", st === "requested" ? "border border-foreground" : "bg-secondary")}>{t(`tm.st.${st}`)}</span>;
}

/** Link pessoal do atleta: criar, copiar, mandar pelo WhatsApp, trocar. */
function LinkCard({ athlete }: { athlete: Athlete }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (token: string) => setAthleteToken(athlete.id, token),
    onSuccess: () => qc.invalidateQueries({ queryKey: TEAM_KEY }),
    onError: (e: Error) => toast({ title: t("Error"), description: e.message, variant: "destructive" }),
  });
  const token = athlete.link_token;
  const copy = async () => {
    if (!token) return;
    try { await navigator.clipboard.writeText(omccLink(token)); toast({ title: t("tm.linkCopied") }); } catch { window.prompt(t("tm.copyLink"), omccLink(token)); }
  };
  const first = athlete.name.trim().split(/\s+/)[0];
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3">
      <div className="min-w-0">
        <p className="text-xs font-bold uppercase tracking-[0.12em]">{t("tm.link")}</p>
        <p className="text-xs text-muted-foreground">{t("tm.linkHint")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {token ? (
          <>
            <Button size="sm" variant="outline" onClick={copy}><Copy className="mr-1.5 h-3.5 w-3.5" />{t("tm.copyLink")}</Button>
            <Button size="sm" variant="outline" asChild>
              <a href={waShareUrl(null, t("tm.waInvite", { name: first, link: omccLink(token) }))} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-1.5 h-3.5 w-3.5" />WhatsApp</a>
            </Button>
            <Button size="sm" variant="ghost" disabled={save.isPending} onClick={() => window.confirm(t("tm.confirmNewLink", { name: athlete.name })) && save.mutate(newLinkToken())}>{t("tm.newLink")}</Button>
          </>
        ) : (
          <Button size="sm" disabled={save.isPending} onClick={() => save.mutate(newLinkToken())}>{save.isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}{t("tm.createLink")}</Button>
        )}
      </div>
    </div>
  );
}

function ResultBadge({ race }: { race: Race }) {
  const { t } = useTranslation();
  if (!raceDone(race)) return <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold uppercase text-muted-foreground">{t("tm.upcoming")}</span>;
  if (race.dnf) return <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold uppercase">DNF</span>;
  const p = race.position!;
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold tabular-nums", p <= 3 ? "bg-foreground text-background" : "bg-secondary")}>
      {p}°{race.participants ? <span className="font-normal opacity-70">/{race.participants}</span> : null}
    </span>
  );
}

function SectionHead({ title, action, onAdd }: { title: string; action?: string; onAdd: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xs font-bold uppercase tracking-[0.12em]">{title}</h2>
      {action && <Button size="sm" variant="outline" onClick={onAdd}><Plus className="mr-1.5 h-3.5 w-3.5" />{action}</Button>}
    </div>
  );
}

const Empty = ({ children }: { children: ReactNode }) =>
  <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{children}</p>;

function RowActions({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  const { t } = useTranslation();
  const cls = "flex h-8 w-8 items-center justify-center rounded-full hover:bg-secondary";
  return (
    <div className="flex">
      <button type="button" aria-label={t("Edit")} title={t("Edit")} onClick={onEdit} className={cls}><Pencil className="h-3.5 w-3.5" /></button>
      <button type="button" aria-label={t("Delete")} title={t("Delete")} onClick={onDelete} className={cls}><Trash2 className="h-3.5 w-3.5" /></button>
    </div>
  );
}
