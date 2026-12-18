import { describe, expect, it } from "vitest";
import { cardAddress, cardFileName, cardLinks, customerCardHtml } from "./cardHtml";

const c = { name: "Bici <Rossi> & C. Srl", address_line1: "Via Roma 1", postal_code: "12100", city: "Cuneo", region: "CN", country: "IT", contact_name: "Mario", phone: "0171 123456", email: "info@rossi.it", tax_id: "IT01234567890" };
const labels = { eyebrow: "Scheda cliente", contact: "Referente", taxId: "P.IVA", phone: "Telefono", call: "Chiama", whatsapp: "WhatsApp", email: "Email", map: "Mappa", footer: "Officine Mattio" };

describe("cartão do cliente para os agentes", () => {
  it("monta o endereço em linhas", () => {
    expect(cardAddress(c)).toEqual(["Via Roma 1", "12100 Cuneo (CN)", "Italia"]);
  });

  it("links para ligar, WhatsApp (com +39 quando falta), e-mail e mapa", () => {
    const l = cardLinks(c);
    expect(l.tel).toBe("tel:0171123456");
    expect(l.whatsapp).toBe("https://wa.me/390171123456");
    expect(cardLinks({ name: "X", phone: "+39 347 1234567" }).whatsapp).toBe("https://wa.me/393471234567");
    expect(cardLinks({ name: "X", phone: "347 1234567" }).whatsapp).toBe("https://wa.me/393471234567");
    expect(l.mail).toBe("mailto:info@rossi.it");
    expect(l.map).toContain("google.com/maps/search");
    expect(cardLinks({ name: "X", email: "nao-e-email" })).toEqual({ tel: null, whatsapp: null, mail: null, map: null });
  });

  it("HTML sozinho, com o texto escapado e sem as notas", () => {
    const html = customerCardHtml({ ...c, notes: "segredo interno" } as typeof c, labels);
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("Bici &lt;Rossi&gt; &amp; C. Srl");
    expect(html).not.toContain("<Rossi>");
    expect(html).not.toContain("segredo");
    expect(html).toContain('href="tel:0171123456"');
  });

  it("nome do arquivo sem acentos nem espaços", () => {
    expect(cardFileName("Ciclì Bianchi & Figli")).toBe("Scheda-Cicli-Bianchi-Figli.html");
    expect(cardFileName("***")).toBe("Scheda-cliente.html");
  });
});

describe("cartão como mensagem de WhatsApp", () => {
  it("texto com nome em negrito, endereço, contatos e mapa", async () => {
    const { customerCardText } = await import("./cardHtml");
    const txt = customerCardText(c, "Luca", { inHub: true });
    expect(txt.startsWith("Ciao Luca,\necco la scheda del cliente:\n\n*Bici <Rossi> & C. Srl*\nVia Roma 1\n12100 Cuneo (CN)\nItalia\n\nReferente: Mario")).toBe(true);
    expect(txt).toContain("Tel: 0171 123456");
    expect(txt).toContain("Mappa: https://www.google.com/maps/search/");
    expect(txt).toContain("sezione Clienti");
    expect(txt.endsWith("Officine Mattio")).toBe(true);
    const bare = customerCardText({ name: "Solo Nome" }, "");
    expect(bare).toBe("Ciao,\necco la scheda del cliente:\n\n*Solo Nome*\n\nOfficine Mattio");
    expect(customerCardText({ name: "X", phone: "1" }, "A")).toBe("Ciao A,\necco la scheda del cliente:\n\n*X*\n\nTel: 1\n\nOfficine Mattio");
  });
});
