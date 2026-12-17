import type { MyAccess } from "./api";

/*
 * Áreas que o administrador liga e desliga por login (painel Accessi).
 * O que não está desligado fica ligado. Ferie tem níveis à parte.
 */

export const AREA_KEYS = ["spedizioni", "assistenza", "garanzie", "richieste", "clienti", "referenti", "magazzino", "report"] as const;
export type AreaKey = (typeof AREA_KEYS)[number];

/** Começo do endereço de cada área. */
export const AREA_PATHS: Record<AreaKey, string> = {
  spedizioni: "/shipments",
  assistenza: "/assistance",
  garanzie: "/warranties",
  richieste: "/service-requests",
  clienti: "/customers",
  referenti: "/contacts",
  magazzino: "/magazzino",
  report: "/report",
};

/** Áreas que ficam em Strumenti, não no menu: não servem de página inicial. */
const TOOL_AREAS: AreaKey[] = ["report"];

export const isAreaOn = (access: Pick<MyAccess, "areas"> | undefined, key: AreaKey) => access?.areas?.[key] !== false;

/** OM.CC (/team): só quem foi autorizado no painel Accessi. */
export const teamLevel = (access: Pick<MyAccess, "team"> | undefined) => access?.team ?? "none";
export const canSeeTeam = (access: Pick<MyAccess, "team"> | undefined) => teamLevel(access) !== "none";
export const isTeamPath = (pathname: string) => pathname === "/team" || pathname.startsWith("/team/");

/** Área a que um endereço pertence (ou null se não for uma delas). */
export function areaForPath(pathname: string): AreaKey | null {
  return AREA_KEYS.find((k) => pathname === AREA_PATHS[k] || pathname.startsWith(`${AREA_PATHS[k]}/`)) ?? null;
}

/** Primeira página que o login pode abrir (para o início e para redirecionar). */
export function firstAllowedPath(access: MyAccess | undefined): string {
  const key = AREA_KEYS.find((k) => !TOOL_AREAS.includes(k) && isAreaOn(access, k));
  if (key) return AREA_PATHS[key];
  if (access && access.ferie !== "none") return "/ferie";
  return "/no-access";
}
