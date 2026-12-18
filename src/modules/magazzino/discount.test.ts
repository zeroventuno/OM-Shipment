import { describe, expect, it } from "vitest";
import { netUnitPrice, normalize } from "./api";
import { checkInvoice } from "./invoice";

// Linhas como na fatura CeramicSpeed IN40101723 (preço de lista + desconto %, frete à parte).
describe("desconto de linha e despesas", () => {
  it("preço líquido: aplica o desconto, ou total ÷ quantidade quando a conta não fecha", () => {
    expect(netUnitPrice(80, 156, 8112, 35)).toBe(101.4);
    expect(netUnitPrice(1, 156, 109.2, 30)).toBe(109.2);
    expect(netUnitPrice(20, 232, 3248, null)).toBe(162.4);
    expect(netUnitPrice(3, 10, 30, null)).toBe(10);
    expect(netUnitPrice(3, 10, 0, null)).toBe(10);
  });

  it("normalize deixa o preço líquido e as despesas, e a conferência fecha", () => {
    const inv = normalize({
      supplier: "CeramicSpeed Sport A/S", invoice_number: "IN40101723", invoice_date: "2026-12-16", currency: "EUR", total: 27721.2,
      meta: { charges: 20 },
      lines: [
        { pos: "00010", code: "116075", description: "BB ALPHA for BSA Shimano Road OEM", qty: 80, unit_price: 156, discount: 35, amount: 8112 },
        { pos: "00020", code: "116076", description: "BB ALPHA for BSA SRAM DUB Road OEM", qty: 80, unit_price: 156, discount: 35, amount: 8112 },
        { pos: "00030", code: "114112", description: "OSPW RS ALPHA Shimano TEAM OEM", qty: 20, unit_price: 232, discount: 30, amount: 3248 },
        { pos: "00040", code: "117436", description: "OSPW RS ALPHA SRAM TEAM", qty: 10, unit_price: 232, discount: 30, amount: 1624 },
        { pos: "00050", code: "114795", description: "OSPW RS ALPHA Shimano OEM", qty: 30, unit_price: 232, discount: 30, amount: 4872 },
        { pos: "00060", code: "117451", description: "OSPW RS ALPHA SRAM OEM", qty: 10, unit_price: 232, discount: 30, amount: 1624 },
        { pos: "00070", code: "115435", description: "BB ALPHA for EVO386 30mm Road", qty: 1, unit_price: 156, discount: 30, amount: 109.2 },
      ] as never,
    });
    expect(inv.lines.map((l) => l.unit_price)).toEqual([101.4, 101.4, 162.4, 162.4, 162.4, 162.4, 109.2]);
    expect(inv.meta.charges).toBe(20);
    expect(checkInvoice(inv)).toEqual({ linesTotal: 27721.2, diff: 0, badLines: [] });
  });

  it("sem despesas a conferência é a de antes", () => {
    const lines = [{ pos: "1", code: "A", description: "x", family: "", qty: 2, unit_price: 5, amount: 10 }];
    expect(checkInvoice({ total: 30, lines, meta: { charges: null } })).toEqual({ linesTotal: 10, diff: 20, badLines: [] });
  });
});
