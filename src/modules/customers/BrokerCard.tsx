import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useToast } from "@/hooks/use-toast";
import { formatAddress, type CustomerAddress } from "@/modules/requests/api";
import { looksLikeBroker } from "@/modules/shipments/services/broker";
import { sameAddress } from "@/modules/quick/address";
import { DetailCard } from "../common/Detail";
import { CUSTOMERS_KEY, customerKey, getAddressRoles, saveAddressRoles, type BrokerSetting, type CustomerRow } from "./api";

export const rolesKey = (id: string) => [...customerKey(id), "roles"];

/** Broker intermediário do cliente: qual endereço é o dele e se a entrega é lá. */
export function BrokerCard({ customer, addresses }: { customer: CustomerRow; addresses: CustomerAddress[] }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const broker = useQuery({ queryKey: rolesKey(customer.id), queryFn: () => getAddressRoles(customer.id) });
  const save = useMutation({
    mutationFn: (b: BrokerSetting) => saveAddressRoles(customer.id, b),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: CUSTOMERS_KEY }); toast({ title: t("Saved") }); },
    onError: (e: Error) => toast({ title: t("Error"), description: e.message, variant: "destructive" }),
  });
  if (!broker.data) return null;
  const { broker_address_id: id, broker_delivery: delivery } = broker.data;
  const address = addresses.find((a) => a.id === id);
  // o endereço marcado para a fatura; sem marca, o principal
  const billing = addresses.find((a) => a.id === broker.data.billing_address_id) ?? customer;
  // sugestão ao ligar: o endereço de envio preferido, se não for o da fatura
  const suggested = addresses.find((a) => a.is_default && !sameAddress(a, billing)) ?? addresses.find((a) => !sameAddress(a, billing)) ?? addresses[0];

  return (
    <DetailCard title={t("bk.title")}>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={!!address} disabled={save.isPending || !addresses.length}
          onChange={(e) => save.mutate({ broker_address_id: e.target.checked ? suggested.id : null, broker_delivery: true })} />
        <span><span className="font-semibold">{t("bk.uses")}</span><span className="block text-muted-foreground">{t(addresses.length ? "bk.usesHint" : "bk.noAddress")}</span></span>
      </label>
      {address && (
        <>
          <label className="flex flex-col gap-1.5">
            <span className="eyebrow">{t("bk.address")}</span>
            <select value={address.id} disabled={save.isPending} onChange={(e) => save.mutate({ broker_address_id: e.target.value, broker_delivery: delivery })}
              className="h-11 w-full rounded-md border border-input bg-card px-3 text-base sm:text-sm">
              {addresses.map((a) => <option key={a.id} value={a.id}>{[a.label, formatAddress(a)].filter(Boolean).join(" · ")}</option>)}
            </select>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={delivery} disabled={save.isPending}
              onChange={(e) => save.mutate({ broker_address_id: address.id, broker_delivery: e.target.checked })} />
            <span><span className="font-semibold">{t("bk.delivery")}</span><span className="block text-muted-foreground">{t(delivery ? "bk.deliveryOn" : "bk.deliveryOff")}</span></span>
          </label>
          {!address.label?.trim() && <p role="alert" className="text-sm text-destructive">{t("bk.noName")}</p>}
          {(sameAddress(address, billing) || looksLikeBroker(billing, address)) && <p role="alert" className="text-sm text-destructive">{t("bk.billingIsBroker")}</p>}
        </>
      )}
    </DetailCard>
  );
}
