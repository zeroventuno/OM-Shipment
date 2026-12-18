import { useTranslation } from "react-i18next";
import { Mail, MapPin, MessageCircle, Phone, Share2 } from "lucide-react";
import { cardAddress, cardFileName, cardLinks, customerCardHtml, type CardCustomer } from "./cardHtml";

type T = (k: string, o?: Record<string, unknown>) => string;

async function logoDataUrl(): Promise<string | null> {
  try {
    const blob = await (await fetch("/logo.png")).blob();
    return await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ok(null); r.readAsDataURL(blob); });
  } catch {
    return null;
  }
}

/**
 * Gera o arquivo HTML do cartão. No celular abre o "Compartilhar" (WhatsApp,
 * e-mail…); no computador baixa o arquivo. Devolve o nome do arquivo.
 */
export async function shareCustomerCard(c: CardCustomer, t: T, lang: string): Promise<string> {
  const date = new Date().toLocaleDateString(lang === "pt" ? "pt-BR" : "it-IT");
  const html = customerCardHtml(c, {
    eyebrow: t("cc.eyebrow"), contact: t("cc.contact"), taxId: t("cc.taxId"), phone: t("cc.phone"), call: t("cc.call"),
    whatsapp: t("cc.whatsapp"), email: t("cc.email"), map: t("cc.map"), footer: t("cc.footer", { date }),
  }, { lang, logo: await logoDataUrl() });
  const name = cardFileName(c.name);
  const file = new File([html], name, { type: "text/html" });
  const touch = window.matchMedia?.("(pointer: coarse)").matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: c.name });
      return name;
    } catch (e) {
      if ((e as Error).name === "AbortError") return name;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return name;
}

/** O cartão na tela (aba "Clienti" do link pessoal). */
export function CustomerCard({ c }: { c: CardCustomer }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith("pt") ? "pt" : "it";
  const addr = cardAddress(c, lang);
  const l = cardLinks(c, lang);
  const action = (href: string | null, Icon: typeof Phone, label: string) => href && (
    <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noopener"
      className="flex min-h-10 items-center justify-center gap-1.5 rounded-full border border-border px-3 text-sm font-semibold hover:border-foreground">
      <Icon className="h-4 w-4" aria-hidden="true" />{label}
    </a>
  );
  return (
    <article className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold leading-tight break-words">{c.name}</h3>
          {addr.length > 0 && <p className="mt-1 text-sm text-muted-foreground">{addr.join(", ")}</p>}
        </div>
        <button type="button" aria-label={t("cc.share")} title={t("cc.share")} onClick={() => shareCustomerCard(c, t, lang)}
          className="shrink-0 rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-foreground"><Share2 className="h-4 w-4" /></button>
      </div>
      <dl className="grid gap-1 text-sm">
        {c.contact_name && <div className="flex gap-2"><dt className="text-muted-foreground">{t("cc.contact")}</dt><dd className="font-medium">{c.contact_name}</dd></div>}
        {c.phone && <div className="flex gap-2"><dt className="text-muted-foreground">{t("cc.phone")}</dt><dd className="font-medium">{c.phone}</dd></div>}
        {c.email && <div className="flex gap-2 min-w-0"><dt className="text-muted-foreground">{t("cc.email")}</dt><dd className="truncate font-medium">{c.email}</dd></div>}
        {c.tax_id && <div className="flex gap-2"><dt className="text-muted-foreground">{t("cc.taxId")}</dt><dd className="font-medium">{c.tax_id}</dd></div>}
      </dl>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {action(l.tel, Phone, t("cc.call"))}
        {action(l.whatsapp, MessageCircle, t("cc.whatsapp"))}
        {action(l.mail, Mail, t("cc.email"))}
        {action(l.map, MapPin, t("cc.map"))}
      </div>
    </article>
  );
}
