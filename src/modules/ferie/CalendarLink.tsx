import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CalendarPlus, Copy, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { publicOrigin } from "@/lib/publicOrigin";
import { ferieCalendarToken } from "./api";

/** Assinar o mapa no Google ou na Apple. formToken = link pessoal; sem ele, o login. */
export function CalendarLink({ formToken }: { formToken?: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const token = useMutation({ mutationFn: (renew: boolean) => ferieCalendarToken(formToken, renew), onSuccess: () => setCopied(false) });
  const url = token.data ? `${publicOrigin(window.location.origin)}/api/calendar?t=${token.data}` : "";
  const webcal = url.replace(/^https?:/, "webcal:");
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { window.prompt(t("fe.copyHint"), url); }
  };
  return (
    <>
      <Button variant="outline" onClick={() => { setOpen(true); if (!token.data) token.mutate(false); }}><CalendarPlus className="h-4 w-4" />{t("fe.cal.button")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="text-2xl font-bold tracking-tight">{t("fe.cal.title")}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">{t("fe.cal.intro")}</p>
          {token.isPending && <Loader2 className="h-5 w-5 animate-spin" />}
          {token.isError && <p role="alert" className="text-sm text-destructive">{t("fe.cal.error")}</p>}
          {url && !token.isPending && (
            <div className="flex flex-col gap-3">
              <Button asChild><a href={webcal}>{t("fe.cal.apple")}</a></Button>
              <Button asChild variant="outline"><a href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`} target="_blank" rel="noopener noreferrer">{t("fe.cal.google")}</a></Button>
              <p className="text-xs text-muted-foreground">{t("fe.cal.googleHint")}</p>
              <Button variant="outline" onClick={copy}><Copy className="h-4 w-4" />{t(copied ? "Copied" : "fe.cal.copy")}</Button>
              <p className="text-xs text-muted-foreground">{t("fe.cal.private")}</p>
              <button type="button" className="self-start text-xs underline underline-offset-4"
                onClick={() => { if (window.confirm(t("fe.cal.confirmRenew"))) token.mutate(true); }}>{t("fe.cal.renew")}</button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
