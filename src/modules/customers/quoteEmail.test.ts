import { describe, expect, it } from "vitest";
import { buildQuoteEmail, emptyRow, rowComplete, type QuoteInput } from "./quoteEmail";

const base: QuoteInput = {
  lang: "pt", customer: { name: "Bike & Co", email: "a@b.it" },
  address: { address_line1: "Rue 1", postal_code: "75001", city: "Paris", country: "França", phone: "+33 1" },
  rows: [
    { kind: "box", qty: "2", width: "140", height: "25,5", depth: "80", weight: "14,5" },
    { kind: "pallet", qty: "1", width: "120", height: "80", depth: "150", weight: "90" },
  ],
  goodsValue: "€ 5.000", insuranceValue: "nenhum",
};

describe("e-mail de tarifa", () => {
  it("traz remetente, cliente, caixas, total e valores", () => {
    const { body, subject } = buildQuoteEmail(base);
    for (const s of ["De: OFFICINE MATTIO SRL", "Via Renzo Gandolfo 6/A", "Para: Bike & Co", "75001 Paris", "França", "Telefone: +33 1", "Email: a@b.it",
      "- 2 caixas: 140 × 25,5 × 80 cm (C × L × A), 14,5 kg cada", "- 1 pallet: 120 × 80 × 150 cm", "Total: 3 volumes, 119 kg",
      "Valor da mercadoria: € 5.000", "Valor do seguro: nenhum"]) expect(body).toContain(s);
    expect(body).not.toMatch(/EORI|undefined|null/);
    expect(subject).toContain("Bike & Co, França");
  });
  it("em italiano não sobra português", () => {
    const { body } = buildQuoteEmail({ ...base, lang: "it" });
    expect(body).toContain("2 scatole");
    expect(body).toContain("Francia");
    expect(body).not.toMatch(/Precisamos|Telefone|caixa/);
  });
  it("só aceita linha completa e quantidade inteira", () => {
    expect(rowComplete(emptyRow())).toBe(false);
    expect(rowComplete({ ...base.rows[0], qty: "1,5" })).toBe(false);
    expect(rowComplete(base.rows[0])).toBe(true);
  });
});
