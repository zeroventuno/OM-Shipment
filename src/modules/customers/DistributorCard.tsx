import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { getDistributor, isEmail, saveDistributor, type Distributor } from "@/modules/shipments/email/api";
import { DetailCard } from "../common/Detail";
import { customerKey } from "./api";
import { Field } from "./fields";

/** Distribuidor ligado ao cliente: é ele quem recebe a fatura do envio. */
export function DistributorCard({ customerId }: { customerId: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const key = [...customerKey(customerId), "distributor"];
  const saved = useQuery({ queryKey: key, queryFn: () => getDistributor(customerId) });
  const [on, setOn] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  useEffect(() => {
    if (!saved.data) return;
    setOn(saved.data.has_distributor);
    setName(saved.data.distributor_name ?? "");
    setEmail(saved.data.distributor_email ?? "");
  }, [saved.data]);
  const save = useMutation({
    mutationFn: (d: Partial<Distributor>) => saveDistributor(customerId, d),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: key }); toast({ title: t("Saved") }); },
    onError: (e: Error) => toast({ title: t("Error"), description: e.message, variant: "destructive" }),
  });
  if (!saved.data) return null;
  const valid = !!name.trim() && isEmail(email);
  const changed = !saved.data.has_distributor || name.trim() !== (saved.data.distributor_name ?? "") || email.trim() !== (saved.data.distributor_email ?? "");

  return (
    <DetailCard title={t("ds.title")}>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={on} disabled={save.isPending}
          onChange={(e) => {
            setOn(e.target.checked);
            // ligar só vale com nome e e-mail salvos; desligar vale na hora
            if (!e.target.checked && saved.data.has_distributor) save.mutate({ has_distributor: false });
          }} />
        <span><span className="font-semibold">{t("ds.has")}</span><span className="block text-muted-foreground">{t("ds.hint")}</span></span>
      </label>
      {on && (
        <form className="flex flex-col gap-3" onSubmit={(e) => {
          e.preventDefault();
          if (valid) save.mutate({ has_distributor: true, distributor_name: name.trim(), distributor_email: email.trim() });
        }}>
          <Field label={t("ds.name")}><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label={t("ds.email")}><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          {!valid && <p className="text-sm text-muted-foreground">{t("ds.invalid")}</p>}
          <Button type="submit" size="sm" className="self-start" disabled={!valid || !changed || save.isPending}>{t("Save")}</Button>
        </form>
      )}
    </DetailCard>
  );
}
