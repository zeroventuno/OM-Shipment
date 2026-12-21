import { Navigate } from "react-router-dom";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Copy, Link2, Loader2, ShieldCheck, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { PageHeader } from "../common/PageHeader";
import { ACCESS_LIST_KEY, FERIE_LEVELS, MY_ACCESS_KEY, TEAM_LEVELS, createLogin, listAccess, myAccessQuery, setAccess, setArea, setTeam, type FerieLevel, type TeamLevel } from "./api";
import { AREA_KEYS } from "./areas";

/** Painel de acessos: quem vê e quem aprova em Ferie. Só para o administrador. */
export default function AccessPage() {
  const { data: me, isLoading } = useQuery(myAccessQuery);
  if (isLoading) return <p className="py-16 text-center text-muted-foreground">…</p>;
  return me?.admin ? <AccessPanel /> : <Navigate to="/shipments" replace />;
}

function AccessPanel() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const users = useQuery({ queryKey: ACCESS_LIST_KEY, queryFn: listAccess });
  const save = useMutation({
    mutationFn: ({ id, level }: { id: string; level: FerieLevel }) => setAccess(id, level),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ACCESS_LIST_KEY });
      qc.invalidateQueries({ queryKey: MY_ACCESS_KEY });
      qc.invalidateQueries({ queryKey: ["ferie"] });
      toast({ title: t("Saved") });
    },
    onError: (e: Error) => toast({ title: t("Error"), description: e.message, variant: "destructive" }),
  });
  const team = useMutation({
    mutationFn: ({ id, level }: { id: string; level: TeamLevel }) => setTeam(id, level),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ACCESS_LIST_KEY });
      qc.invalidateQueries({ queryKey: MY_ACCESS_KEY });
      qc.invalidateQueries({ queryKey: ["team"] });
      toast({ title: t("Saved") });
    },
    onError: (e: Error) => toast({ title: t("Error"), description: e.message, variant: "destructive" }),
  });
  const area = useMutation({
    mutationFn: ({ id, key, on }: { id: string; key: string; on: boolean }) => setArea(id, key, on),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ACCESS_LIST_KEY });
      qc.invalidateQueries({ queryKey: MY_ACCESS_KEY });
      toast({ title: t("Saved") });
    },
    onError: (e: Error) => toast({ title: t("Error"), description: e.message, variant: "destructive" }),
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow={t("acc.eyebrow")} title={t("acc.title")} />
      <p className="max-w-3xl text-sm text-muted-foreground">{t("acc.intro")}</p>
      <p className="max-w-3xl text-sm text-muted-foreground">{t("acc.areasHint")}</p>
      <ul className="max-w-3xl text-sm flex flex-col gap-1">
        {FERIE_LEVELS.map((l) => <li key={l}><span className="font-semibold">{t(`acc.level.${l}`)}</span>: {t(`acc.levelHint.${l}`)}</li>)}
      </ul>
      <ul className="max-w-3xl text-sm flex flex-col gap-1">
        {TEAM_LEVELS.map((l) => <li key={l}><span className="font-semibold">{t("tm.menu")} · {t(`acc.team.${l}`)}</span>: {t(`acc.teamHint.${l}`)}</li>)}
      </ul>

      {users.isLoading ? <p className="py-12 text-center text-muted-foreground">…</p>
        : users.error ? <p className="py-12 text-center text-destructive">{(users.error as Error).message}</p> : (
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
            {users.data!.map((u) => (
              <li key={u.user_id} className="flex flex-col gap-3 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 font-semibold">
                    {u.email}
                    {u.admin && <span title={t("acc.admin")} className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold"><ShieldCheck className="h-3 w-3" />{t("acc.admin")}</span>}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {u.last_sign_in_at ? t("acc.lastSignIn", { date: new Date(u.last_sign_in_at).toLocaleDateString(i18n.language) }) : t("acc.neverSignedIn")}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <span className="eyebrow">{t("nav.ferie")}</span>
                  <span role="radiogroup" aria-label={`${t("nav.ferie")} · ${u.email}`} className="inline-flex rounded-full border border-border bg-background p-0.5">
                    {FERIE_LEVELS.map((l) => (
                      <button key={l} type="button" role="radio" aria-checked={u.ferie === l} disabled={save.isPending}
                        onClick={() => u.ferie !== l && save.mutate({ id: u.user_id, level: l })}
                        className={cn("h-8 rounded-full px-3 text-xs font-semibold", u.ferie === l ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                        {t(`acc.level.${l}`)}
                      </button>
                    ))}
                  </span>
                  {save.isPending && save.variables?.id === u.user_id && <Loader2 className="h-4 w-4 animate-spin" />}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <span className="eyebrow">{t("tm.menu")}</span>
                  <span role="radiogroup" aria-label={`${t("tm.menu")} · ${u.email}`} className="inline-flex rounded-full border border-border bg-background p-0.5">
                    {TEAM_LEVELS.map((l) => {
                      const cur = u.team ?? "none";
                      return (
                        <button key={l} type="button" role="radio" aria-checked={cur === l} disabled={team.isPending}
                          onClick={() => cur !== l && team.mutate({ id: u.user_id, level: l })}
                          className={cn("h-8 rounded-full px-3 text-xs font-semibold", cur === l ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                          {t(`acc.team.${l}`)}
                        </button>
                      );
                    })}
                  </span>
                  {team.isPending && team.variables?.id === u.user_id && <Loader2 className="h-4 w-4 animate-spin" />}
                </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`${t("acc.areas")} · ${u.email}`}>
                  <span className="eyebrow mr-1">{t("acc.areas")}</span>
                  {AREA_KEYS.map((k) => {
                    const on = u.areas?.[k] !== false;
                    return (
                      <button key={k} type="button" role="switch" aria-checked={on} disabled={area.isPending}
                        onClick={() => area.mutate({ id: u.user_id, key: k, on: !on })}
                        className={cn("h-8 rounded-full border px-3 text-xs font-semibold",
                          on ? "border-foreground bg-foreground text-background" : "border-border bg-card text-muted-foreground line-through")}>
                        {t(`acc.area.${k}`)}
                      </button>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
        )}
      <NewLogin />
    </div>
  );
}

/** Convite de um login novo: a pessoa recebe o e-mail e cria a própria senha. */
function NewLogin() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [ferie, setFerie] = useState<FerieLevel>("none");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const invite = useMutation({
    mutationFn: (mode: "email" | "link") => createLogin(email, ferie, mode),
    onSuccess: (r, mode) => {
      const who = email.trim();
      if (mode === "link" && r.link) { setLink(r.link); setMsg({ ok: true, text: t(r.kind === "recovery" ? "acc.linkRecovery" : "acc.linkReady", { email: who }) }); }
      else setMsg({ ok: true, text: t("acc.invited", { email: who }) });
      setEmail(""); setFerie("none");
      qc.invalidateQueries({ queryKey: ACCESS_LIST_KEY });
    },
    onError: (e: { code?: string }) => setMsg({ ok: false, text: t(`acc.err.${e.code ?? "unexpected"}`, { defaultValue: t("acc.err.unexpected") }) }),
  });
  const start = (mode: "email" | "link") => { setMsg(null); setLink(null); setCopied(false); if (email.trim()) invite.mutate(mode); };
  const onSubmit = (e: FormEvent) => { e.preventDefault(); start("email"); };
  const copy = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(link); setCopied(true); } catch { setCopied(false); }
  };
  return (
    <form onSubmit={onSubmit} className="max-w-3xl flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-xs font-bold uppercase tracking-[0.12em]">{t("acc.new")}</h2>
      <p className="text-sm text-muted-foreground">{t("acc.newHint")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[16rem] flex-1 flex-col gap-1.5">
          <span className="eyebrow">E-mail</span>
          <Input type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nome@officinemattio.it" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="eyebrow">{t("nav.ferie")}</span>
          <select value={ferie} onChange={(e) => setFerie(e.target.value as FerieLevel)} className="h-11 rounded-md border border-input bg-card px-3 text-sm">
            {FERIE_LEVELS.map((l) => <option key={l} value={l}>{t(`acc.level.${l}`)}</option>)}
          </select>
        </label>
        <Button type="submit" disabled={!email.trim() || invite.isPending}>
          {invite.isPending && invite.variables === "email" ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}{t("acc.invite")}
        </Button>
        <Button type="button" variant="outline" disabled={!email.trim() || invite.isPending} onClick={() => start("link")}>
          {invite.isPending && invite.variables === "link" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}{t("acc.makeLink")}
        </Button>
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={cn("text-sm font-medium", !msg.ok && "text-destructive")}>{msg.text}</p>}
      {link && (
        <div className="flex flex-wrap items-center gap-2">
          <Input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="min-w-[16rem] flex-1 font-mono text-xs" aria-label={t("acc.copy")} />
          <Button type="button" onClick={copy}><Copy className="h-4 w-4" />{copied ? t("acc.copied") : t("acc.copy")}</Button>
        </div>
      )}
    </form>
  );
}
