import { countryLabel } from "@/modules/shipments/data/countries";

/*
 * Cartão do cliente para os agentes comerciais: os mesmos dados na aba
 * "Clienti" do link pessoal e no arquivo HTML que se manda pelo WhatsApp/e-mail.
 * Só dados de contato (nada de notas internas).
 */

export interface CardCustomer {
  name: string;
  address_line1?: string | null; address_line2?: string | null; address_line3?: string | null;
  postal_code?: string | null; city?: string | null; region?: string | null; country?: string | null;
  contact_name?: string | null; phone?: string | null; email?: string | null; tax_id?: string | null;
}

export interface CardLinks { tel: string | null; whatsapp: string | null; mail: string | null; map: string | null }

const clean = (s?: string | null) => (s ?? "").trim();

/** Linhas do endereço: ruas, "CAP Cidade (Região)", país. */
export function cardAddress(c: CardCustomer, lang = "it"): string[] {
  const city = [clean(c.postal_code), clean(c.city), clean(c.region) && `(${clean(c.region)})`].filter(Boolean).join(" ");
  return [clean(c.address_line1), clean(c.address_line2), clean(c.address_line3), city, c.country ? countryLabel(c.country, lang) : ""].filter(Boolean);
}

export function cardLinks(c: CardCustomer, lang = "it"): CardLinks {
  const phone = clean(c.phone);
  const digits = phone.replace(/[^\d+]/g, "");
  // WhatsApp precisa do número internacional; sem prefixo, assume Itália
  const intl = digits.startsWith("+") ? digits.slice(1) : digits.startsWith("00") ? digits.slice(2) : digits ? `39${digits.replace(/^0(?=3)/, "")}` : "";
  const addr = cardAddress(c, lang);
  return {
    tel: digits.length >= 6 ? `tel:${digits}` : null,
    whatsapp: intl.length >= 8 ? `https://wa.me/${intl}` : null,
    mail: /\S+@\S+\.\S+/.test(clean(c.email)) ? `mailto:${clean(c.email)}` : null,
    map: addr.length ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([c.name, ...addr].join(", "))}` : null,
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

export interface CardLabels { eyebrow: string; contact: string; taxId: string; phone: string; call: string; whatsapp: string; email: string; map: string; footer: string }

/** Página HTML sozinha (sem nada externo além dos links), pronta para celular. */
export function customerCardHtml(c: CardCustomer, labels: CardLabels, opts: { lang?: string; logo?: string | null } = {}): string {
  const lang = opts.lang ?? "it";
  const addr = cardAddress(c, lang);
  const l = cardLinks(c, lang);
  const btn = (href: string | null, text: string, primary = false) =>
    href ? `<a class="btn${primary ? " primary" : ""}" href="${esc(href)}"${href.startsWith("http") ? ' target="_blank" rel="noopener"' : ""}>${esc(text)}</a>` : "";
  const row = (label: string, value: string, href?: string | null) =>
    value ? `<div class="row"><span>${esc(label)}</span>${href ? `<a href="${esc(href)}">${esc(value)}</a>` : `<b>${esc(value)}</b>`}</div>` : "";
  return `<!doctype html>
<html lang="${esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(c.name)}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f2f1ee;font:16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#111;display:flex;justify-content:center;padding:24px 14px}
.card{width:100%;max-width:440px;background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 10px 30px rgba(0,0,0,.08)}
.top{background:#111;color:#fff;padding:22px 24px 20px}.top img{height:22px;filter:invert(1);display:block}
.flag{height:3px;width:48px;margin:12px 0 16px;background:linear-gradient(90deg,#009246 33%,#fff 33% 66%,#ce2b37 66%)}
.eyebrow{font-size:11px;letter-spacing:.14em;text-transform:uppercase;opacity:.7}h1{font-size:24px;line-height:1.2;margin:4px 0 0}
.body{padding:20px 24px 24px}.addr{margin:0 0 18px;color:#333}.row{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid #eee;font-size:15px}
.row span{color:#777}.row a,.row b{font-weight:600;color:#111;text-align:right;word-break:break-word;text-decoration:none}
.btns{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:20px}.btn{display:block;text-align:center;padding:13px 10px;border-radius:999px;border:1px solid #111;color:#111;text-decoration:none;font-weight:600;font-size:14px}
.btn.primary{background:#111;color:#fff}.foot{text-align:center;font-size:12px;color:#888;padding:0 24px 20px}
</style></head><body><div class="card">
<div class="top">${opts.logo ? `<img src="${esc(opts.logo)}" alt="Officine Mattio">` : "<b>OFFICINE MATTIO</b>"}<div class="flag"></div>
<div class="eyebrow">${esc(labels.eyebrow)}</div><h1>${esc(c.name)}</h1></div>
<div class="body">${addr.length ? `<p class="addr">${addr.map(esc).join("<br>")}</p>` : ""}
${row(labels.contact, clean(c.contact_name))}${row(labels.phone, clean(c.phone), l.tel)}${row(labels.email, clean(c.email), l.mail)}${row(labels.taxId, clean(c.tax_id))}
<div class="btns">${btn(l.tel, labels.call, true)}${btn(l.whatsapp, labels.whatsapp)}${btn(l.mail, labels.email)}${btn(l.map, labels.map)}</div></div>
<div class="foot">${esc(labels.footer)}</div></div></body></html>
`;
}

/** Nome do arquivo: "Scheda-Bici-Rossi-Srl.html". */
export function cardFileName(name: string): string {
  const slug = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  return `Scheda-${slug || "cliente"}.html`;
}

/**
 * O cartão como mensagem de WhatsApp (o wa.me não leva arquivo): dados em
 * texto, com *negrito* do WhatsApp e o link do mapa. Em italiano, como a equipe.
 */
export function customerCardText(c: CardCustomer, firstName: string, opts: { inHub?: boolean } = {}): string {
  const addr = cardAddress(c, "it");
  const l = cardLinks(c, "it");
  const blocks = [
    [`Ciao ${firstName.trim()},`.replace(" ,", ","), "ecco la scheda del cliente:"],
    [`*${clean(c.name)}*`, ...addr],
    [
      clean(c.contact_name) && `Referente: ${clean(c.contact_name)}`,
      clean(c.phone) && `Tel: ${clean(c.phone)}`,
      clean(c.email) && `Email: ${clean(c.email)}`,
      clean(c.tax_id) && `P.IVA: ${clean(c.tax_id)}`,
      l.map && `Mappa: ${l.map}`,
    ].filter((x): x is string => !!x),
    opts.inHub ? ["La trovi anche nella sezione Clienti del tuo link."] : [],
    ["Officine Mattio"],
  ];
  return blocks.filter((b) => b.length).map((b) => b.join("\n")).join("\n\n");
}
