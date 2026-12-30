import { describe, expect, it } from "vitest";
import { customerMail, defaultAttachments, defaultLang, distributorMail, type MailShipment, type ShipmentDoc } from "./shipmentEmail";

const ship: MailShipment = {
  orderId: "7800", customerName: "Bike Shop", destinationCountry: "Itália", trackingCode: "ABC 123", carrier: "UPS",
  parcels: [{ width: 140, height: 80, depth: 25, weight: 18.5 }, { width: 60, height: 40, depth: 30, weight: 4 }],
};
const invoice: ShipmentDoc = { path: "docs/a.pdf", name: "FT 1.pdf", kind: "invoice" };
const exported: ShipmentDoc = { path: "docs/b.pdf", name: "Export_FT1.pdf", kind: "export" };

describe("e-mails do envio", () => {
  it("cliente: tracking com link, caixas, peso total e fatura", () => {
    const m = customerMail(ship, "it", [invoice]);
    expect(m.subject).toBe("La sua spedizione Officine Mattio – 7800");
    expect(m.body).toContain("Codice di tracking: ABC 123");
    expect(m.body).toContain("https://www.ups.com/track?loc=it_IT&tracknum=ABC123");
    expect(m.body).toContain("Collo 1: 140×80×25 cm · 18,5 kg");
    expect(m.body).toContain("Peso totale: 22,5 kg");
    expect(m.body).toContain("In allegato trova la fattura.");
  });
  it("sem anexo não fala de fatura", () => {
    expect(customerMail(ship, "it", []).body).not.toMatch(/allegato|fattura/i);
    expect(customerMail(ship, "en", []).body).not.toMatch(/attached|invoice/i);
  });
  it("sem tracking, caixas e referência não deixa linhas vazias", () => {
    const { subject, body } = customerMail({ ...ship, orderId: "", trackingCode: "", carrier: null, parcels: null }, "en", []);
    expect(subject).toBe("Your Officine Mattio shipment");
    expect(body).not.toMatch(/Tracking|Parcel|undefined|null|\n{3}/);
  });
  it("distribuidor: cita o cliente e o documento", () => {
    expect(distributorMail(ship, "it", [invoice]).body).toContain("in allegato la fattura della spedizione con riferimento 7800 per il cliente Bike Shop.");
    expect(distributorMail(ship, "en", [exported]).body).toContain("the export documents, including the invoice, for the shipment");
  });
  it("PDF de exportação substitui a fatura solta", () => {
    expect(defaultAttachments([invoice, exported])).toEqual(["docs/b.pdf"]);
    expect(defaultAttachments([invoice])).toEqual(["docs/a.pdf"]);
    expect(defaultAttachments([])).toEqual([]);
  });
  it("idioma pelo país", () => {
    expect(defaultLang("Itália")).toBe("it");
    expect(defaultLang("Singapura")).toBe("en");
  });
});
