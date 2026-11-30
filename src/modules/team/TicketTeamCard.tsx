import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { DetailCard } from "@/modules/common/Detail";
import { formatMoney } from "@/modules/requests/api";
import { TEAM_KEY, athletesForClient, listAthletes, listTicketCosts } from "./api";
import { CostDialog, SELECT } from "./dialogs";
import { useTeamLevel } from "./useTeamLevel";

/**
 * Na pratica di assistenza de um atleta do time: os gastos que a oficina
 * registrou para ela e o botão para registrar mais. Aparece quando a pratica
 * é da categoria OM.CC, quando o cliente é um atleta (pelo nome) ou quando
 * já tem gastos. Na categoria OM.CC sem atleta reconhecido, dá para escolher.
 */
export function TicketTeamCard({ ticketId, clientName, team = false }: { ticketId: string; clientName: string; team?: boolean }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState("");
  const { level, canEdit } = useTeamLevel();
  const athletes = useQuery({ queryKey: [...TEAM_KEY, "athletes"], queryFn: listAthletes, staleTime: 5 * 60_000, enabled: level !== "none" });
  const costs = useQuery({ queryKey: [...TEAM_KEY, "ticket", ticketId], queryFn: () => listTicketCosts(ticketId), enabled: level !== "none" });
  const all = athletes.data ?? [];
  const linked = costs.data?.[0] ? all.find((a) => a.id === costs.data![0].athlete_id) : undefined;
  const athlete = linked ?? athletesForClient(all.filter((a) => a.active), clientName)[0] ?? all.find((a) => a.id === picked);
  if (level === "none") return null;
  if (!athlete) {
    if (!team || !canEdit || !all.some((a) => a.active)) return null;
    return (
      <DetailCard title={t("tm.ticketCard")}>
        <p className="text-sm text-muted-foreground">{t("tm.pickAthlete")}</p>
        <select aria-label={t("tm.col.athlete")} className={SELECT} value={picked} onChange={(e) => setPicked(e.target.value)}>
          <option value="">—</option>
          {all.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </DetailCard>
    );
  }
  const total = (costs.data ?? []).reduce((s, c) => s + c.total, 0);

  return (
    <DetailCard title={t("tm.ticketCard")}
      action={canEdit && <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.12em] hover:underline underline-offset-4"><Plus className="h-3.5 w-3.5" />{t("tm.addCost")}</button>}>
      <p className="text-sm text-muted-foreground">{t("tm.ticketHint", { name: athlete.name })}</p>
      {!!costs.data?.length && (
        <ul className="flex flex-col divide-y divide-muted text-sm">
          {costs.data.map((c) => (
            <li key={c.id} className="flex justify-between gap-3 py-2"><span className="min-w-0 break-words">{c.description}</span><span className="shrink-0 tabular-nums">{formatMoney(c.total, i18n.language)}</span></li>
          ))}
          <li className="flex justify-between gap-3 py-2 font-semibold"><span>{t("tm.ticketTotal")}</span><span className="tabular-nums">{formatMoney(total, i18n.language)}</span></li>
        </ul>
      )}
      <Link to={`/team/${athlete.id}`} className="tap-target self-start text-[11px] font-semibold uppercase tracking-[0.12em] underline-offset-4 hover:underline">{athlete.name}</Link>
      <CostDialog open={open} onClose={() => setOpen(false)} athlete={athlete} ticketId={ticketId} />
    </DetailCard>
  );
}
