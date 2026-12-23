import { describe, expect, it } from "vitest";
import { mailtoLink, mbeEmail, pickupEmail, type PickupEmailData } from "./email";

const base: PickupEmailData = {
  code: "RIT-7", reason: "return", shop_name: "Cicli Prova", contact_name: "Anna Uno", email: "anna@example.com", phone: "+33 1 23",
  address_line1: "Rue Test 1", address_line2: null, postal_code: "75001", city: "Paris", country: "França",
  ready_from: "2026-12-28", opening_hours: null, reference: null, description: "1 telaio", notes: null,
  boxes: [{ width: 25, height: 20, depth: 10.5, weight: 1.5 }, { width: 30, height: 30, depth: 30, weight: 2 }],
};

describe("pickupEmail", () => {
  it("escreve em italiano, com país, volumes e total", () => {
    const { subject, body } = pickupEmail(base);
    expect(subject).toBe("Richiesta di ritiro – Cicli Prova, Paris (Francia) – RIT-7");
    expect(body).toContain("RITIRO PRESSO\nCicli Prova\nRue Test 1\n75001 Paris – Francia\nContatto: Anna Uno");
    expect(body).toContain("Merce pronta dal: 28/12/2026");
    expect(body).toContain("Collo 1: 25 × 20 × 10,5 cm (L × A × P), 1,5 kg");
    expect(body).toContain("Totale: 2 colli, 3,5 kg");
    expect(body).toContain("Motivo: Reso");
    expect(body).not.toMatch(/dogana|Orari|Note:|Riferimento cliente|null|undefined|\n\n\n/);
  });
  it("fora da UE pede os documentos; sem volumes avisa que faltam", () => {
    const { body } = pickupEmail({ ...base, country: "Reino Unido", boxes: [], reason: "other", reference: "W-1", opening_hours: "9–17", notes: "Suonare" });
    expect(body).toContain("documenti necessari per la dogana");
    expect(body).toContain("Colli, misure e peso: da definire");
    expect(body).toContain("Riferimento cliente: W-1");
    expect(body).toContain("Orari di apertura: 9–17");
    expect(body).not.toContain("Motivo");
  });
  it("mailto preserva acentos, & e linhas; destinatário vem dos contatos", () => {
    const url = new URL(mailtoLink("a@mbe.example", "A & B", "é\nriga 2"));
    expect(url.pathname).toBe("a@mbe.example");
    expect(url.searchParams.get("subject")).toBe("A & B");
    expect(url.searchParams.get("body")).toBe("é\r\nriga 2");
    expect(mbeEmail([{ company: "BRT", email: "x@brt.example" }, { company: "MBE Cuneo", email: null }, { company: "Mail Boxes Etc.", email: "m@mbe.example" }])).toBe("m@mbe.example");
    expect(mbeEmail([])).toBe("");
  });
});
