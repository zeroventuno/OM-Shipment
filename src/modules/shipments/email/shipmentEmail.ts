import { boxSummary, splitCarrier, totalWeight, trackingUrl, type Box } from "@/modules/requests/api";
import { countryCode } from "../data/countries";

/*
 * E-mails do envio. É só o texto e a escolha dos anexos: quem confere e envia
 * é a pessoa, no próprio programa de e-mail.
 *
 * Cliente sem distribuidor: um e-mail, com os dados do envio e a fatura (ou o
 * PDF de exportação, que já traz a fatura dentro).
 * Cliente com distribuidor: dois. O do cliente leva só os dados do envio e
 * nunca um anexo; a fatura vai no do distribuidor.
 */

export type MailLang = "it" | "en";
export interface ShipmentDoc { path: string; name: string; kind: "invoice" | "export" }
export interface MailShipment {
  orderId: string;
  customerName: string;
  destinationCountry: string;
  trackingCode?: string | null;
  carrier?: string | null;
  parcels?: Box[] | null;
}

const TEXT = {
  it: {
    hello: "Buongiorno,", bye: "Cordiali saluti,",
    subject: "La sua spedizione Officine Mattio",
    intro: (ref: string) => `le comunichiamo che la spedizione${ref && ` con riferimento ${ref}`} è stata affidata al corriere.`,
    carrier: "Corriere", tracking: "Codice di tracking", link: "Segui la spedizione",
    parcels: "Colli", parcel: "Collo", total: "Peso totale",
    invoice: "In allegato trova la fattura.", export: "In allegato trova i documenti di esportazione, con la fattura.",
    distSubject: "Fattura spedizione Officine Mattio",
    distIntro: (kind: string, ref: string, customer: string) => `in allegato ${kind} della spedizione${ref && ` con riferimento ${ref}`} per il cliente ${customer}.`,
    distInvoice: "la fattura", distExport: "i documenti di esportazione, con la fattura,",
  },
  en: {
    hello: "Hello,", bye: "Kind regards,",
    subject: "Your Officine Mattio shipment",
    intro: (ref: string) => `your shipment${ref && ` with reference ${ref}`} has been handed over to the carrier.`,
    carrier: "Carrier", tracking: "Tracking code", link: "Track your shipment",
    parcels: "Parcels", parcel: "Parcel", total: "Total weight",
    invoice: "Please find the invoice attached.", export: "Please find the export documents attached, including the invoice.",
    distSubject: "Invoice for Officine Mattio shipment",
    distIntro: (kind: string, ref: string, customer: string) => `please find attached ${kind} for the shipment${ref && ` with reference ${ref}`} to our customer ${customer}.`,
    distInvoice: "the invoice", distExport: "the export documents, including the invoice,",
  },
} as const;

/** Itália em italiano; o resto em inglês (dá para trocar na janela). */
export const defaultLang = (country: string): MailLang => (countryCode(country) === "IT" ? "it" : "en");

/** O PDF de exportação já contém a fatura: com ele, a fatura solta não vai marcada. */
export function defaultAttachments(docs: ShipmentDoc[]): string[] {
  const exported = docs.filter((d) => d.kind === "export");
  return (exported.length ? exported : docs).map((d) => d.path);
}

const subjectOf = (title: string, ref: string) => (ref ? `${title} – ${ref}` : title);
const join = (blocks: (string | null | undefined | false)[][]) =>
  blocks.map((b) => b.filter(Boolean).join("\n")).filter(Boolean).join("\n\n");
const hasExport = (docs: ShipmentDoc[]) => docs.some((d) => d.kind === "export");

export function customerMail(s: MailShipment, lang: MailLang, attached: ShipmentDoc[]) {
  const x = TEXT[lang];
  const ref = s.orderId?.trim() || "";
  const { courier } = splitCarrier(s.carrier);
  const code = s.trackingCode?.trim();
  const url = trackingUrl(courier, code);
  const boxes = s.parcels ?? [];
  const local = (v: string) => (lang === "it" ? v.replace(/(\d)\.(\d)/g, "$1,$2") : v);
  return {
    subject: subjectOf(x.subject, ref),
    body: join([
      [x.hello],
      [x.intro(ref)],
      [courier && `${x.carrier}: ${courier}`, code && `${x.tracking}: ${code}`, url && `${x.link}: ${url}`],
      boxes.length > 0 ? [
        `${x.parcels}: ${boxes.length}`,
        ...boxes.map((b, i) => `${x.parcel} ${i + 1}: ${local(boxSummary(b))}`),
        boxes.length > 1 && `${x.total}: ${local(String(Math.round(totalWeight(boxes) * 100) / 100))} kg`,
      ] : [],
      [attached.length > 0 && (hasExport(attached) ? x.export : x.invoice)],
      [x.bye, "Officine Mattio"],
    ]),
  };
}

export function distributorMail(s: MailShipment, lang: MailLang, attached: ShipmentDoc[]) {
  const x = TEXT[lang];
  const ref = s.orderId?.trim() || "";
  return {
    subject: subjectOf(x.distSubject, ref),
    body: join([
      [x.hello],
      [x.distIntro(hasExport(attached) ? x.distExport : x.distInvoice, ref, s.customerName.trim())],
      [x.bye, "Officine Mattio"],
    ]),
  };
}
