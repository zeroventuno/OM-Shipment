import { countryCode, countryLabel } from "@/modules/shipments/data/countries";
import { totalWeight } from "../requests/api";
import type { PickupRequest } from "./api";

/*
 * E-mail em italiano para pedir a retirada ao centro MBE. É só o texto: quem
 * confere e envia é a pessoa, no próprio programa de e-mail.
 */

// FX é como a lista de países grava a França
const EU = new Set(["FX", "AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GR", "HR", "HU", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO", "SE", "SI", "SK"]);
const REASON: Record<PickupRequest["reason"], string> = { warranty: "Garanzia", repair: "Riparazione", return: "Reso", other: "" };

const num = (n: number | string) => String(n).replace(".", ",");
const date = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const line = (label: string, value: string | null | undefined) => (value?.trim() ? `${label}: ${value.trim()}` : null);

export type PickupEmailData = Omit<PickupRequest, "id" | "status" | "language" | "shipment_id" | "created_at">;

export function pickupEmail(r: PickupEmailData): { subject: string; body: string } {
  const country = countryLabel(r.country, "it") || r.country;
  const code = countryCode(r.country);
  const boxes = r.boxes.length === 0
    ? ["Colli, misure e peso: da definire, ve li comunichiamo appena possibile."]
    : [
      ...r.boxes.map((b, i) => `Collo ${i + 1}: ${num(b.width)} × ${num(b.height)} × ${num(b.depth)} cm (L × A × P), ${num(b.weight)} kg`),
      `Totale: ${r.boxes.length} ${r.boxes.length === 1 ? "collo" : "colli"}, ${num(Math.round(totalWeight(r.boxes) * 100) / 100)} kg`,
    ];
  const blocks: (string | null)[][] = [
    ["Buongiorno,"],
    ["vi chiediamo di organizzare il seguente ritiro, con consegna presso la nostra sede."],
    [
      "RITIRO PRESSO", r.shop_name.trim(), r.address_line1.trim(), r.address_line2?.trim() || null,
      `${[r.postal_code, r.city].map((x) => x.trim()).filter(Boolean).join(" ")} – ${country}`,
      line("Contatto", r.contact_name), line("Telefono", r.phone), line("E-mail", r.email),
      `Merce pronta dal: ${date(r.ready_from)}`, line("Orari di apertura", r.opening_hours),
    ],
    ["CONSEGNA PRESSO", "Officine Mattio Srl", "Via Renzo Gandolfo 6/A, Fraz. Madonna dell’Olmo", "12100 Cuneo (CN) – Italia"],
    ["MERCE", r.description.trim(), ...boxes, line("Motivo", REASON[r.reason]), line("Note", r.notes)],
    [line("Riferimento cliente", r.reference), line("Nostro riferimento", r.code)],
    // país não reconhecido: não afirma nada sobre alfândega
    [code && !EU.has(code) ? "Il ritiro è fuori dall'Unione Europea: vi chiediamo di indicarci anche i documenti necessari per la dogana." : null],
    ["Vi chiediamo di confermarci il corriere, il costo e la data prevista per il ritiro."],
    ["Grazie e cordiali saluti,", "Officine Mattio Srl"],
  ];
  return {
    subject: `Richiesta di ritiro – ${r.shop_name.trim()}, ${r.city.trim()} (${country})${r.code ? ` – ${r.code}` : ""}`,
    body: blocks.map((b) => b.filter(Boolean).join("\n")).filter(Boolean).join("\n\n"),
  };
}

/** Link que abre o programa de e-mail já preenchido. */
export const mailtoLink = (to: string, subject: string, body: string) =>
  `mailto:${encodeURIComponent(to.trim()).replace(/%40/g, "@").replace(/%2C/g, ",")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\r?\n/g, "\r\n"))}`;

/** E-mail do centro MBE cadastrado em Referenti (o primeiro que tiver). */
export const mbeEmail = (contacts: { company: string; email: string | null }[]) =>
  contacts.find((c) => c.email && /\bMBE\b|mail\s*boxes/i.test(c.company))?.email ?? "";
