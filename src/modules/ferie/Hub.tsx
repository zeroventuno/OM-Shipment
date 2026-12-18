import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CalendarDays, LayoutDashboard, LifeBuoy, ListChecks, Loader2, Search, Truck, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import { CustomerCard } from "@/modules/customers/CustomerCard";
import type { CardCustomer } from "@/modules/customers/cardHtml";
import { requireSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import RequestFormPage from "@/modules/requests/RequestFormPage";
import PickupFormPage from "@/modules/pickups/PickupFormPage";
import ServiceFormPage from "@/modules/service/ServiceFormPage";
import { TrackingInfo } from "@/modules/requests/TrackingInfo";
import { formList, sameAgent, type PublicRequest } from "@/modules/requests/api";
import { RequestCard, ShipmentDetails, type CardTone } from "@/modules/requests/RequestCard";
import { LIVE } from "@/lib/live";

/*
 * O link pessoal (/ferie/<token>) como ponto de entrada de tudo: além de férias
 * e agenda, a pessoa pede envio ou retirada, assistência/garantia para um
 * cliente e acompanha os próprios pedidos. Os formulários são os mesmos dos
 * links de cada serviço; o banco reconhece o token pessoal neles
 * (migration 20261126130000_hub_link_pessoal) e marca a pessoa como agente.
 */

export type HubSection = "agenda" | "ferie" | "logistica" | "assistenza" | "richieste" | "clienti";
export const HUB_SECTIONS: HubSection[] = ["agenda", "ferie", "logistica", "assistenza", "richieste", "clienti"];
const ICONS = { agenda: LayoutDashboard, ferie: CalendarDays, logistica: Truck, assistenza: LifeBuoy, richieste: ListChecks, clienti: Users };

export function HubNav({ value, onChange, sections }: { value: HubSection; onChange: (s: HubSection) => void; sections: HubSection[] }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t("hub.nav")} className={cn("grid grid-cols-2 gap-2", sections.length === 6 ? "sm:grid-cols-3 lg:grid-cols-6" : "sm:grid-cols-5")}>
      {sections.map((s, i) => {
        const Icon = ICONS[s];
        return (
          <button key={s} type="button" aria-current={value === s ? "page" : undefined} onClick={() => onChange(s)}
            className={cn("flex min-h-16 items-center gap-3 rounded-lg border px-4 py-3 text-left transition-colors", i === 0 && sections.length % 2 === 1 && "col-span-2 sm:col-span-1",
              value === s ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-foreground")}>
            <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="text-sm font-semibold leading-tight">{t(`hub.s.${s}`)}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** Envio ou retirada: um formulário só, com a escolha no começo. */
export function HubLogistics({ token, agent }: { token: string; agent: string }) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<"spedizione" | "ritiro">("spedizione");
  return (
    <div className="flex flex-col gap-5">
      <div role="radiogroup" aria-label={t("hub.log.what")} className="grid grid-cols-2 gap-2">
        {(["spedizione", "ritiro"] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
            className={cn("rounded-lg border px-4 py-3 text-left", kind === k ? "border-primary ring-1 ring-primary bg-card" : "border-border bg-card hover:border-foreground")}>
            <span className="block text-sm font-semibold">{t(`hub.log.${k}`)}</span>
            <span className="block text-xs text-muted-foreground">{t(`hub.log.${k}Hint`)}</span>
          </button>
        ))}
      </div>
      {kind === "spedizione"
        ? <RequestFormPage key="s" token={token} embedded agent={agent} />
        : <PickupFormPage key="r" token={token} embedded agent={agent} />}
    </div>
  );
}

export function HubService({ token, agent }: { token: string; agent: string }) {
  return <ServiceFormPage token={token} embedded agent={agent} />;
}

interface MyPickup { id: string; code: string | null; created_at: string; status: "new" | "converted" | "rejected"; reason: string; shop_name: string; city: string; tracking_code: string | null; carrier: string | null }
interface MyService { id: string; code: string | null; created_at: string; status: "new" | "converted" | "rejected"; kind: "warranty" | "assistance"; customer_name: string; product: string }

const hubMyRequests = async (token: string) => {
  const { data, error } = await requireSupabase().rpc("hub_my_requests", { token });
  if (error) throw error;
  return data as { pickups: MyPickup[]; services: MyService[] };
};

type Item = { id: string; at: string; tag: string; title: string; sub: string; status: string; tone: CardTone; ship?: PublicRequest; carrier?: string | null; tracking?: string | null; shipped?: boolean };

/** Tudo o que a pessoa pediu: envios (os dela, também os feitos à mão), retiradas e assistências. */
export function HubMyRequests({ token, agent }: { token: string; agent: string }) {
  const { t } = useTranslation();
  const mine = useQuery({ queryKey: ["hub-mine", token], queryFn: () => hubMyRequests(token), ...LIVE });
  const ships = useQuery({ queryKey: ["request-form", token, "list"], queryFn: () => formList(token), ...LIVE });

  if (mine.isLoading || ships.isLoading) return <div className="py-12 flex justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (mine.isError && ships.isError) return <p className="text-sm text-destructive">{t("hub.mine.error")}</p>;

  const tone = (done: boolean, off: boolean): CardTone => (done ? "done" : off ? "off" : "open");
  const items: Item[] = [
    ...(ships.data ?? []).filter((r) => r.mine || sameAgent(r.requested_by, agent)).map((r): Item => ({
      id: `s-${r.id}`, at: r.created_at, tag: r.is_pickup ? t("hub.kind.pickupShipment") : t("hub.kind.shipment"),
      title: r.customer, sub: "", status: t(`hub.st.ship.${r.status}`), tone: tone(r.status === "shipped", r.status === "cancelled"), ship: r,
    })),
    ...(mine.data?.pickups ?? []).map((p): Item => ({
      id: `p-${p.id}`, at: p.created_at, tag: t("hub.kind.pickup"), title: p.shop_name, sub: [p.code, p.city].filter(Boolean).join(" · "),
      status: t(`hub.st.pickup.${p.status}`), tone: tone(p.status === "converted", p.status === "rejected"),
      carrier: p.carrier, tracking: p.tracking_code, shipped: p.status === "converted" && !!p.tracking_code,
    })),
    ...(mine.data?.services ?? []).map((s): Item => ({
      id: `a-${s.id}`, at: s.created_at, tag: t(`hub.kind.${s.kind}`), title: s.customer_name, sub: [s.code, s.product].filter(Boolean).join(" · "),
      status: t(`hub.st.service.${s.status}`), tone: tone(s.status === "converted", s.status === "rejected"),
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <section className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{t("hub.mine.hint")}</p>
      {items.length === 0 && <p className="text-muted-foreground">{t("hub.mine.none")}</p>}
      {items.map((it) => (
        <RequestCard key={it.id} at={it.at} tag={it.tag} title={it.title} status={it.status} tone={it.tone}>
          {it.ship ? <ShipmentDetails r={it.ship} /> : (
            <>
              {it.sub && <p className="text-sm">{it.sub}</p>}
              {it.shipped && <TrackingInfo carrier={it.carrier ?? null} code={it.tracking ?? null} />}
            </>
          )}
        </RequestCard>
      ))}
    </section>
  );
}

// ---------------------------------------------------------------- Clienti

/** Só para os comerciais (e o dono): o banco diz se a aba aparece. */
export async function hubCustomersAllowed(token: string): Promise<boolean> {
  const { data, error } = await requireSupabase().rpc("hub_customers_allowed", { token });
  if (error) return false;
  return data === true;
}

/** Aba "Clienti": busca qualquer cliente e mostra o cartão (ligar, WhatsApp, mapa, enviar). */
export function HubCustomers({ token }: { token: string }) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => { const id = setTimeout(() => setTerm(q.trim()), 300); return () => clearTimeout(id); }, [q]);
  const res = useQuery({
    queryKey: ["hub-customers", token, term],
    enabled: term.length >= 2,
    queryFn: async () => {
      const { data, error } = await requireSupabase().rpc("hub_customers", { token, q: term });
      if (error) throw error;
      return (data ?? []) as (CardCustomer & { id: string })[];
    },
  });
  return (
    <div className="flex flex-col gap-4">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("hub.cl.search")} aria-label={t("hub.cl.search")} className="h-12 pl-9 text-base" autoFocus />
      </label>
      {term.length < 2 ? <p className="text-sm text-muted-foreground">{t("hub.cl.min")}</p>
        : res.isLoading ? <Loader2 className="h-5 w-5 animate-spin" />
        : res.isError ? <p role="alert" className="text-sm text-destructive">{t("fe.err.send")}</p>
        : !res.data?.length ? <p className="text-sm text-muted-foreground">{t("hub.cl.none")}</p>
        : (<>
          <div className="grid gap-3 md:grid-cols-2">{res.data.map((c) => <CustomerCard key={c.id} c={c} />)}</div>
          {res.data.length >= 50 && <p className="text-sm text-muted-foreground">{t("hub.cl.many")}</p>}
        </>)}
    </div>
  );
}
