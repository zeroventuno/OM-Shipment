import { useQuery } from "@tanstack/react-query";
import { requireSupabase } from "@/lib/supabase";
import { SOLUTION_LABELS } from "@/modules/labels";

/*
 * Listas de escolha editáveis (tabela list_options). O valor salvo no envio ou
 * na garantia é o próprio texto: tirar um item da lista não muda o que já existe.
 */
export type ListName = "producer" | "solution" | "carrier" | "portal" | "order_type";
export type OptionRow = { id: string; list: ListName; value: string; active: boolean; sort_order: number };

export const LIST_OPTIONS_KEY = ["list_options"];

/** Usadas enquanto o banco não responde (as mesmas com que a tabela nasceu). */
export const DEFAULTS: Record<ListName, string[]> = {
  producer: ["Barra", "Pedemonte", "Barra + Pedemonte", "Univer", "Univer + Barra", "Sita", "Sita + Barra", "Carbon Tech", "Carbon Tech + Barra", "Barco", "Barco + Barra"],
  solution: ["Pintura", "Reparação + Pintura", "Substituição"],
  carrier: ["TNT", "Fedex", "DHL", "BRT", "SDA", "UPS"],
  // Pallet/caminhão e tarifas spot são cotados por e-mail: entram como "portal"
  // para poderem ser comparados com os outros.
  portal: ["MBE", "My Parcel", "My DHL", "BRT", "Pallet / Truck", "Spot / Last minute"],
  order_type: ["Bicycle", "Frame Kit", "Components", "Warranty", "Clothing/Accessories", "Gift", "Rental", "Other"],
};

/** Como o item aparece: os de fábrica têm tradução, os novos aparecem como foram escritos. */
export function optionLabel(list: ListName, value: string, t: (k: string) => string): string {
  if (!DEFAULTS[list].includes(value)) return value;
  if (list === "solution") return t(SOLUTION_LABELS[value]);
  return list === "order_type" ? t(value) : value;
}

/** Itens ativos, mais o já escolhido se ele saiu da lista. */
export function withCurrent(options: string[], current?: string | null): string[] {
  return current && !options.includes(current) ? [...options, current] : options;
}

/** Confere um item novo. Devolve o texto pronto ou a chave do erro. */
export function checkOption(list: ListName, raw: string, rows: OptionRow[], t: (k: string) => string): { value: string } | { error: string } {
  const value = raw.replace(/\s+/g, " ").trim();
  if (!value) return { error: "lo.needName" };
  // ":" confunde a tradução; "/" separa portal e transportadora no rastreio
  if (value.includes(":") || (list === "carrier" && value.includes("/"))) return { error: "lo.badChar" };
  const same = (s: string) => s.trim().toLowerCase() === value.toLowerCase();
  const found = rows.find((r) => same(r.value) || same(optionLabel(list, r.value, t)));
  if (found) return { error: found.active ? "lo.sameName" : "lo.sameRemoved" };
  return { value };
}

export async function listOptions(): Promise<OptionRow[]> {
  const { data, error } = await requireSupabase().from("list_options").select("id, list, value, active, sort_order").order("sort_order").order("value");
  if (error) throw error;
  return data as OptionRow[];
}

export async function addOption(list: ListName, value: string, rows: OptionRow[]) {
  const sort_order = Math.max(0, ...rows.map((r) => r.sort_order)) + 10;
  const { error } = await requireSupabase().from("list_options").insert({ list, value, sort_order });
  if (error) throw error;
}

export async function setOptionActive(id: string, active: boolean) {
  const { error } = await requireSupabase().from("list_options").update({ active }).eq("id", id);
  if (error) throw error;
}

export function useListOptions() {
  const { data } = useQuery({ queryKey: LIST_OPTIONS_KEY, queryFn: listOptions });
  return (list: ListName) => {
    const rows = data?.filter((r) => r.list === list && r.active).map((r) => r.value);
    return rows?.length ? rows : DEFAULTS[list];
  };
}

/** Transportadoras de cada portal. My DHL e BRT só têm a própria. */
export function carriersFor(portal: string, carriers: string[]): string[] {
  if (portal === "My DHL") return ["DHL"];
  if (portal === "BRT") return ["BRT"];
  if (portal === "Pallet / Truck" || portal === "Spot / Last minute") return withCurrent(carriers, "Other");
  return carriers;
}

/** Linhas com que um envio novo começa, sem os portais tirados da lista. */
export function startQuotes(portals: string[], carriers: string[]) {
  const ids = ["MBE", "My Parcel", "My DHL", "BRT"];
  return ids.map((portal, i) => ({ id: i + 1, portal, carrier: carriersFor(portal, carriers)[0], price: "" })).filter((q) => portals.includes(q.portal));
}
