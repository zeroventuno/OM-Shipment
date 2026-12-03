import { requireSupabase } from "@/lib/supabase";
import type { BoxPreset } from "@/modules/requests/api";

/** Caixas padrão: a mesma lista do envio, do e-mail de tarifa e dos formulários. */
export const BOX_PRESETS_KEY = ["box_presets"];
export type BoxPresetRow = BoxPreset & { active: boolean; sort_order: number };
export type BoxDraft = { name: string; width: string; height: string; depth: string; avg_weight: string };
export type BoxValues = Omit<BoxPreset, "id">;

export const emptyBoxDraft: BoxDraft = { name: "", width: "", height: "", depth: "", avg_weight: "" };
const str = (v: number | null) => (v == null ? "" : String(v).replace(".", ","));
export const toBoxDraft = (p: BoxPreset): BoxDraft => ({
  name: p.name, width: str(p.width), height: str(p.height), depth: str(p.depth), avg_weight: str(p.avg_weight),
});

const num = (v: string) => Number(v.trim().replace(",", "."));
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Confere o que foi digitado. Devolve os valores prontos ou a chave do erro. */
export function checkBox(d: BoxDraft, list: BoxPresetRow[], id?: string): { values: BoxValues } | { error: string } {
  const name = d.name.replace(/\s+/g, " ").trim();
  if (!name) return { error: "bx.needName" };
  if (![d.width, d.height, d.depth].every((v) => num(v) > 0 && Number.isFinite(num(v)))) return { error: "bx.needSize" };
  const weight = d.avg_weight.trim() ? num(d.avg_weight) : null;
  if (weight !== null && !(weight > 0 && Number.isFinite(weight))) return { error: "bx.badWeight" };
  if (list.some((p) => p.id !== id && sameName(p.name, name))) return { error: "bx.sameName" };
  return { values: { name, width: num(d.width), height: num(d.height), depth: num(d.depth), avg_weight: weight } };
}

/** Todas, também as tiradas da lista. */
export async function listBoxPresets(): Promise<BoxPresetRow[]> {
  const { data, error } = await requireSupabase().from("box_presets")
    .select("id, name, width, height, depth, avg_weight, active, sort_order").order("sort_order").order("name");
  if (error) throw error;
  return data as BoxPresetRow[];
}

export async function saveBoxPreset(values: BoxValues, list: BoxPresetRow[], id?: string) {
  const db = requireSupabase().from("box_presets");
  const next = Math.max(0, ...list.map((p) => p.sort_order)) + 10; // nova: no fim da lista
  const { error } = id ? await db.update(values).eq("id", id) : await db.insert({ ...values, sort_order: next });
  if (error) throw error;
}

/** Tirar da lista não apaga: dá para pôr de volta. */
export async function setBoxActive(id: string, active: boolean) {
  const { error } = await requireSupabase().from("box_presets").update({ active }).eq("id", id);
  if (error) throw error;
}
