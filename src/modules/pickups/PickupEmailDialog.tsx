import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Copy, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Field } from "@/modules/customers/fields";
import { CONTACTS_KEY, listContacts } from "@/modules/contacts/api";
import type { PickupRequest } from "./api";
import { mailtoLink, mbeEmail, pickupEmail } from "./email";

/** Texto pronto do e-mail para a MBE: conferir, ajustar e abrir no e-mail ou copiar. */
export function PickupEmailDialog({ request, onClose }: { request: PickupRequest; onClose: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [draft, setDraft] = useState(() => pickupEmail(request));
  const [typedTo, setTypedTo] = useState<string | null>(null);
  const contacts = useQuery({ queryKey: CONTACTS_KEY, queryFn: listContacts });
  const to = typedTo ?? mbeEmail(contacts.data ?? []);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: t("Copied") });
    } catch {
      toast({ title: t("pk.mail.copyFail"), variant: "destructive" });
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold tracking-tight">{t("pk.mail.title")}</DialogTitle>
          <DialogDescription>{t("pk.mail.hint")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label={t("pk.mail.to")} hint={!to && !contacts.isLoading ? t("pk.mail.noContact") : undefined}>
            <Input type="email" value={to} onChange={(e) => setTypedTo(e.target.value)} />
          </Field>
          <Field label={t("pk.mail.subject")}>
            <div className="flex gap-2">
              <Input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
              <Button type="button" variant="outline" size="icon" aria-label={t("pk.mail.copySubject")} title={t("pk.mail.copySubject")} onClick={() => copy(draft.subject)}><Copy /></Button>
            </div>
          </Field>
          <Field label={t("pk.mail.body")}>
            <Textarea rows={13} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
          </Field>
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => copy(draft.body)}><Copy />{t("pk.mail.copy")}</Button>
          <Button asChild><a href={mailtoLink(to, draft.subject, draft.body)}><Mail />{t("pk.mail.open")}</a></Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
