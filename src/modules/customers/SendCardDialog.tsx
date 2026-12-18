import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { MessageCircle, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FERIE_KEY, listEmployees, type StaffEmployee } from "@/modules/ferie/api";
import { displayName } from "@/modules/ferie/logic";
import { waNumber, waUrl } from "@/modules/ferie/whatsapp";
import { customerCardText, type CardCustomer } from "./cardHtml";

/*
 * "Invia su WhatsApp": escolhe a pessoa (comerciais primeiro) e abre o
 * WhatsApp com a ficha do cliente já escrita para ela. O wa.me não leva
 * arquivo, então a ficha vai como texto (com o link do mapa).
 */

const isCommercial = (e: StaffEmployee) => e.primary_sector === "commerciali" || e.secondary_sector === "commerciali";

export function SendCardDialog({ customer, open, onOpenChange }: { customer: CardCustomer; open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const staff = useQuery({ queryKey: [...FERIE_KEY, "employees"], queryFn: listEmployees, enabled: open });
  const term = q.trim().toLowerCase();
  const people = (staff.data ?? [])
    .filter((e) => e.active && waNumber(e.phone))
    .map((e) => ({ e, name: displayName(e, "first_last") }))
    .filter((p) => !term || p.name.toLowerCase().includes(term))
    .sort((a, b) => Number(isCommercial(b.e)) - Number(isCommercial(a.e)) || a.name.localeCompare(b.name, "it"));

  const send = (e: StaffEmployee) => {
    const text = customerCardText(customer, (e.first_name || e.name.split(" ")[0] || "").trim(), { inHub: isCommercial(e) && !!e.link_token });
    window.open(waUrl(waNumber(e.phone)!, text), "_blank", "noopener");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) setQ(""); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("cc.waTitle")}</DialogTitle>
          <DialogDescription>{t("cc.waHint", { name: customer.name })}</DialogDescription>
        </DialogHeader>
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("cc.waSearch")} aria-label={t("cc.waSearch")} className="pl-9" autoFocus />
        </label>
        {staff.isError ? <p role="alert" className="text-sm text-destructive">{(staff.error as Error).message}</p>
          : staff.isLoading ? <p className="text-sm text-muted-foreground">…</p>
          : !people.length ? <p className="text-sm text-muted-foreground">{t("cc.waNone")}</p>
          : (
            <ul className="-mx-2 max-h-80 overflow-y-auto">
              {people.map(({ e, name }) => (
                <li key={e.id}>
                  <button type="button" onClick={() => send(e)} className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-muted">
                    <span className="min-w-0">
                      <span className="block font-medium">{name}</span>
                      <span className="block text-xs text-muted-foreground">{isCommercial(e) ? t("cc.waAgent") : e.phone}</span>
                    </span>
                    <MessageCircle className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
      </DialogContent>
    </Dialog>
  );
}
