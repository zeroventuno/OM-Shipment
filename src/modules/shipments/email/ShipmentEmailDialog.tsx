import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check, Copy, Download, Loader2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Field } from "@/modules/customers/fields";
import { mailtoLink } from "@/modules/pickups/email";
import { findMailCustomer, loadDocFiles } from "./api";
import { customerMail, defaultAttachments, defaultLang, distributorMail, type MailLang, type MailShipment, type ShipmentDoc } from "./shipmentEmail";

type Build = (s: MailShipment, lang: MailLang, attached: ShipmentDoc[]) => { subject: string; body: string };

/** E-mails do envio: um para o cliente ou, se ele tem distribuidor, dois. */
export function ShipmentEmailDialog({ shipment, documents, onClose }: { shipment: MailShipment; documents: ShipmentDoc[]; onClose: () => void }) {
  const { t } = useTranslation();
  // sem cache: o distribuidor pode ter sido marcado agora mesmo
  const customer = useQuery({ queryKey: ["shipment-mail-customer", shipment.customerName], queryFn: () => findMailCustomer(shipment.customerName), staleTime: 0, gcTime: 0, refetchOnReconnect: false });
  const files = useQuery({ queryKey: ["shipment-mail-files", documents.map((d) => d.path)], queryFn: () => loadDocFiles(documents), staleTime: Infinity, gcTime: 0, refetchOnReconnect: false });
  const c = customer.data;
  const two = !!c?.has_distributor;
  const loading = customer.isLoading || files.isLoading;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold tracking-tight">{t("se.title")}</DialogTitle>
          <DialogDescription>{t(two ? "se.hintTwo" : "se.hint")}</DialogDescription>
        </DialogHeader>
        {loading ? <Loader2 className="h-5 w-5 animate-spin" />
          : customer.isError ? <Warn>{t("se.loadFail")}</Warn>
          : files.isError ? <Warn>{t("se.docsFail")}</Warn>
          : (
            <div className="flex min-w-0 flex-col gap-6">
              {!c && <Warn>{t("se.noCard")}</Warn>}
              {!shipment.trackingCode?.trim() && <Warn>{t("se.noTracking")}</Warn>}
              {!shipment.parcels?.length && <Warn>{t("se.noBoxes")}</Warn>}
              <MailPanel title={t("se.toCustomer")} name={c?.name ?? shipment.customerName} email={c?.email ?? ""}
                shipment={shipment} build={customerMail} documents={two ? null : documents} files={files.data ?? {}} />
              {two && (
                <MailPanel title={t("se.toDistributor")} name={c?.distributor_name ?? ""} email={c?.distributor_email ?? ""}
                  shipment={shipment} build={distributorMail} needsFile documents={documents} files={files.data ?? {}} />
              )}
            </div>
          )}
      </DialogContent>
    </Dialog>
  );
}

const Warn = ({ children }: { children: React.ReactNode }) => <p role="alert" className="text-sm font-semibold text-destructive">{children}</p>;

/** documents = null: este e-mail nunca leva anexo (cliente com distribuidor). */
function MailPanel({ title, name, email, shipment, build, documents, files, needsFile }: {
  title: string; name: string; email: string; shipment: MailShipment; build: Build; documents: ShipmentDoc[] | null; files: Record<string, File>;
  /** a fatura é o motivo deste e-mail: sem ela, não abre */
  needsFile?: boolean;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [lang, setLang] = useState<MailLang>(() => defaultLang(shipment.destinationCountry));
  const [to, setTo] = useState(email);
  const [picked, setPicked] = useState(() => defaultAttachments(documents ?? []));
  // null = o texto padrão, que acompanha idioma e anexos
  const [subject, setSubject] = useState<string | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [opened, setOpened] = useState<"mailto" | "share" | "download" | null>(null);

  const attached = (documents ?? []).filter((d) => picked.includes(d.path));
  const draft = build(shipment, lang, attached);
  const subjectText = subject ?? draft.subject;
  const bodyText = body ?? draft.body;
  const chosen = attached.map((d) => files[d.path]).filter(Boolean);
  const canShare = chosen.length > 0 && typeof navigator.share === "function" && !!navigator.canShare?.({ files: chosen });
  const href = mailtoLink(to, subjectText, bodyText);

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast({ title: t("Copied") }); }
    catch { toast({ title: t("pk.mail.copyFail"), variant: "destructive" }); }
  };
  const byDownload = () => {
    for (const f of chosen) {
      const url = URL.createObjectURL(f);
      const a = document.createElement("a");
      a.href = url;
      a.download = f.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
    setOpened("download");
    // um instante para o download começar antes de abrir o e-mail
    setTimeout(() => { window.location.href = href; }, 400);
  };
  const share = async () => {
    // o compartilhar leva anexo e texto, mas não destinatário nem assunto. Sem
    // await na cópia: uma pausa aqui faria o navegador recusar o compartilhar
    navigator.clipboard?.writeText(to.trim()).catch(() => { /* continua à vista, com o botão de copiar */ });
    setOpened("share");
    try {
      await navigator.share({ files: chosen, title: subjectText, text: bodyText });
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") setOpened(null); // fechou o menu sem escolher
      else byDownload();
    }
  };
  const copyBtn = (text: string, label: string) => (
    <Button type="button" variant="outline" size="icon" aria-label={`${t("se.copy")}: ${label}`} title={t("se.copy")} onClick={() => copy(text)}><Copy /></Button>
  );

  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-3 rounded-lg border border-border p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-bold">{title}</h3>
          <p className="break-words text-sm text-muted-foreground">{name}</p>
        </div>
        <select aria-label={t("se.lang")} value={lang} onChange={(e) => { setLang(e.target.value as MailLang); setSubject(null); setBody(null); }}
          className="h-10 rounded-md border border-input bg-card px-3 text-base sm:text-sm">
          <option value="it">Italiano</option>
          <option value="en">English</option>
        </select>
      </div>
      <Field label={t("se.to")} hint={!to.trim() ? t("se.noEmail") : undefined}>
        <div className="flex gap-2"><Input type="email" multiple value={to} onChange={(e) => setTo(e.target.value)} />{copyBtn(to.trim(), t("se.to"))}</div>
      </Field>
      <Field label={t("se.subject")}>
        <div className="flex gap-2"><Input value={subjectText} onChange={(e) => setSubject(e.target.value)} />{copyBtn(subjectText, t("se.subject"))}</div>
      </Field>
      <Field label={t("se.body")}><Textarea rows={10} value={bodyText} onChange={(e) => setBody(e.target.value)} /></Field>
      {documents && (
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="eyebrow mb-1.5">{t("se.attachments")}</legend>
          {documents.length === 0 && <Warn>{t("se.noDocs")}</Warn>}
          {documents.map((d) => (
            <label key={d.path} className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={picked.includes(d.path)}
                onChange={(e) => setPicked((p) => (e.target.checked ? [...p, d.path] : p.filter((x) => x !== d.path)))} />
              <span className="min-w-0 break-words">{d.name}<span className="text-muted-foreground"> · {t(`sd.kind.${d.kind}`)}</span></span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {chosen.length === 0
          ? (to.trim() && !needsFile
            ? <Button asChild><a href={href} onClick={() => setOpened("mailto")}><Mail />{t("se.open")}</a></Button>
            : <Button type="button" disabled><Mail />{t("se.open")}</Button>)
          : (
            <>
              {canShare && <Button type="button" disabled={!to.trim()} onClick={share}><Mail />{t("se.share")}</Button>}
              <Button type="button" variant={canShare ? "outline" : "default"} disabled={!to.trim()} onClick={byDownload}><Download />{t("se.download")}</Button>
            </>
          )}
        {opened && <span role="status" className="inline-flex items-center gap-1 text-sm font-semibold"><Check className="h-4 w-4" />{t("se.opened")}</span>}
      </div>
      {(opened === "share" || opened === "download") && <p className="text-sm text-muted-foreground">{t(opened === "share" ? "se.shareHint" : "se.downloadHint")}</p>}
    </section>
  );
}
