import { COMPANY } from "@/modules/shipments/services/exportDocs";
import { countryLabel } from "@/modules/shipments/data/countries";

/** E-mail que pede uma tarifa melhor à transportadora (botão na ficha do cliente). */
export type QuoteLang = "it" | "pt";
export type QuoteRow = { kind: "box" | "pallet"; qty: string; width: string; height: string; depth: string; weight: string };
export interface QuoteInput {
  lang: QuoteLang;
  customer: { name: string; email?: string | null };
  address: {
    address_line1?: string | null; address_line2?: string | null; address_line3?: string | null;
    postal_code?: string | null; city?: string | null; region?: string | null; country?: string | null;
    contact_name?: string | null; phone?: string | null;
  };
  rows: QuoteRow[];
  goodsValue: string;
  insuranceValue: string;
}

const TEXT = {
  it: {
    subject: "Richiesta tariffa spedizione", hello: "Buongiorno,",
    intro: "dobbiamo effettuare una spedizione con i dati indicati di seguito e vorremmo sapere se è possibile verificare una tariffa più bassa.",
    from: "Da", to: "A", contact: "Riferimento", phone: "Telefono", parcels: "Colli", box: ["scatola", "scatole"], pallet: ["pallet", "pallet"],
    dims: "L × P × H", each: "cad.", total: "Totale", pieces: ["collo", "colli"], goods: "Valore della merce", insurance: "Valore dell'assicurazione",
    thanks: "Ringraziamo in anticipo per l'aiuto.", bye: "Cordiali saluti,",
  },
  pt: {
    subject: "Pedido de tarifa de envio", hello: "Bom dia,",
    intro: "Precisamos fazer um envio com os seguintes dados abaixo, e precisamos saber se seria possível verificar se conseguimos alguma tarifa mais baixa.",
    from: "De", to: "Para", contact: "Contato", phone: "Telefone", parcels: "Caixas / pallets", box: ["caixa", "caixas"], pallet: ["pallet", "pallets"],
    dims: "C × L × A", each: "cada", total: "Total", pieces: ["volume", "volumes"], goods: "Valor da mercadoria", insurance: "Valor do seguro",
    thanks: "Agradecemos antecipadamente pela ajuda.", bye: "Saudações,",
  },
} as const;

const num = (v: string) => Number(v.trim().replace(",", "."));
const show = (v: number) => String(Math.round(v * 100) / 100).replace(".", ",");
export const emptyRow = (kind: QuoteRow["kind"] = "box"): QuoteRow => ({ kind, qty: "1", width: "", height: "", depth: "", weight: "" });
export const rowComplete = (r: QuoteRow) =>
  Number.isInteger(num(r.qty)) && [r.qty, r.width, r.height, r.depth, r.weight].every((v) => num(v) > 0);

export function buildQuoteEmail({ lang, customer, address, rows, goodsValue, insuranceValue }: QuoteInput) {
  const x = TEXT[lang];
  const ok = rows.filter(rowComplete);
  const pieces = ok.reduce((n, r) => n + num(r.qty), 0);
  const weight = ok.reduce((n, r) => n + num(r.qty) * num(r.weight), 0);
  const country = address.country ? countryLabel(address.country, lang) : "";
  // sem código fiscal e EORI: a transportadora só precisa de endereço e contatos
  const company = COMPANY.lines.filter((l) => !/TAX CODE|EORI/.test(l))
    .map((l) => l.replace(/^Phone /, `${x.phone}: `).replace(/^Email /, "Email: ").replace("ITALY", lang === "it" ? "ITALIA" : "ITÁLIA"));
  const to = [
    customer.name, address.address_line1, address.address_line2, address.address_line3,
    [address.postal_code, address.city, address.region && `(${address.region})`].filter(Boolean).join(" "), country,
    address.contact_name && address.contact_name !== customer.name && `${x.contact}: ${address.contact_name}`,
    address.phone && `${x.phone}: ${address.phone}`,
    customer.email && `Email: ${customer.email}`,
  ].filter((l): l is string => !!l && !!l.trim());
  const body = [
    x.hello, "", x.intro, "",
    `${x.from}: ${COMPANY.name}`, ...company, "",
    `${x.to}: ${to[0] ?? ""}`, ...to.slice(1), "",
    `${x.parcels}:`,
    ...ok.map((r) => `- ${num(r.qty)} ${x[r.kind][num(r.qty) === 1 ? 0 : 1]}: ${[r.width, r.height, r.depth].map((v) => show(num(v))).join(" × ")} cm (${x.dims}), ${show(num(r.weight))} kg${num(r.qty) > 1 ? ` ${x.each}` : ""}`),
    ...(pieces > 1 ? [`${x.total}: ${pieces} ${x.pieces[1]}, ${show(weight)} kg`] : []), "",
    `${x.goods}: ${goodsValue.trim()}`, `${x.insurance}: ${insuranceValue.trim()}`, "",
    x.thanks, "", x.bye, "Officine Mattio",
  ].join("\n");
  return { subject: `${x.subject} – ${[customer.name, country].filter(Boolean).join(", ")}`, body };
}
