import { requireSupabase } from "@/lib/supabase";
import type { ShipmentDoc } from "./shipmentEmail";

export interface Distributor { has_distributor: boolean; distributor_name: string | null; distributor_email: string | null }
export interface MailCustomer extends Distributor { id: string; name: string; email: string | null }

const COLS = "has_distributor, distributor_name, distributor_email";

export const isEmail = (v: string) => /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(v.trim());

export async function getDistributor(id: string): Promise<Distributor> {
  const { data, error } = await requireSupabase().from("customers").select(COLS).eq("id", id).single();
  if (error) throw new Error(error.message);
  return data as Distributor;
}

export async function saveDistributor(id: string, d: Partial<Distributor>) {
  const { error } = await requireSupabase().from("customers").update(d).eq("id", id);
  if (error) throw new Error(error.message);
}

/**
 * Ficha do cliente pelo nome do envio. Um erro sobe em vez de virar "sem
 * ficha": sem saber do distribuidor, a fatura iria para o cliente.
 */
export async function findMailCustomer(name: string): Promise<MailCustomer | null> {
  const clean = name.trim();
  if (!clean) return null;
  const { data, error } = await requireSupabase().from("customers").select(`id, name, email, ${COLS}`)
    .ilike("name", clean.replace(/[\\%_]/g, (c) => `\\${c}`)).limit(1);
  if (error) throw new Error(error.message);
  return (data?.[0] as MailCustomer | undefined) ?? null;
}

/** Os PDFs já baixados: o navegador só aceita compartilhar logo após o clique. */
export async function loadDocFiles(docs: ShipmentDoc[]): Promise<Record<string, File>> {
  const pairs = await Promise.all(docs.map(async (d) => {
    const { data, error } = await requireSupabase().storage.from("shipment-pods").download(d.path);
    if (error) throw error;
    return [d.path, new File([data], d.name, { type: "application/pdf" })] as const;
  }));
  return Object.fromEntries(pairs);
}
