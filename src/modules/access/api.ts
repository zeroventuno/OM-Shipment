import { requireSupabase } from "@/lib/supabase";

/*
 * Acessos por login às áreas restritas (por ora Ferie). O painel é só de
 * quem está em app_admins; o banco confere em cada função e nas tabelas.
 */

export type FerieLevel = "none" | "view" | "approve";
export const FERIE_LEVELS: FerieLevel[] = ["none", "view", "approve"];

/** OM.CC (time de atletas): ninguém vê, só vê, responsável (vê e altera). */
export type TeamLevel = "none" | "view" | "manage";
export const TEAM_LEVELS: TeamLevel[] = ["none", "view", "manage"];

export interface MyAccess { admin: boolean; ferie: FerieLevel; team?: TeamLevel; areas: Record<string, boolean> }
export interface UserAccess { user_id: string; email: string; last_sign_in_at: string | null; admin: boolean; ferie: FerieLevel; team?: TeamLevel; areas: Record<string, boolean> }

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await requireSupabase().rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const MY_ACCESS_KEY = ["my_access"];
export const myAccessQuery = { queryKey: MY_ACCESS_KEY, queryFn: () => rpc<MyAccess>("my_access"), staleTime: 60_000 };

export const ACCESS_LIST_KEY = ["access_list"];
export const listAccess = () => rpc<UserAccess[]>("access_admin_list");
/** Convida um login novo (função no servidor; confere se quem chama é administrador). */
export async function createLogin(email: string, ferie: FerieLevel, mode: "email" | "link" = "email"): Promise<{ ok: boolean; user_id: string | null; link?: string; kind?: "invite" | "recovery" }> {
  const { data } = await requireSupabase().auth.getSession();
  const r = await fetch("/api/create-login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: JSON.stringify({ email, ferie, mode }),
  });
  const body = await r.json().catch(() => ({ error: "unexpected" }));
  if (!r.ok) throw Object.assign(new Error(body.error ?? "unexpected"), { code: body.error });
  return body;
}

export const setAccess = (target: string, level: FerieLevel) => rpc("access_admin_set", { target, area: "ferie", level });
export const setTeam = (target: string, level: TeamLevel) => rpc("access_admin_set", { target, area: "team", level });
export const setArea = (target: string, area: string, on: boolean) => rpc("access_admin_set", { target, area, level: on ? "on" : "off" });
