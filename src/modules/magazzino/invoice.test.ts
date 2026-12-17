import { describe, expect, it } from "vitest";
import { parseInput, checkInvoice, controlGroups, controlRows, groupOf, familyPrefix, mexalRows, parseAmount, parseDate, parseSram, toEur } from "./invoice";

// Trecho de uma fatura SRAM como o pdf.js devolve (linhas), sem os dados bancários.
const SRAM = `Page
1 / 4
SRAM Corporation Europe
Bill to address Invoice
OFFICINE MATTIO SRL
VIE RENZO GANDOLDO 6, A No. / Date
12100 MADONNA DELL#OLMO CN 47236763 / 02.07.2026
ITALY Your order / Date
Parti mancanti / 01.06.2026
Delivery Note / Date
370747100 / 02.07.2026
Our order / Date
251835309 / 02.06.2026
Customer No
Ship to address 9004830
Payment terms
Up to 01.08.2026 without deduction
Delivery
FCA Free carrier TAIPEI
Gross weight 67,27 KG
Net weight 42,77 KG Shipping units : 14
Currency USD
Item product Qty/pcs Price Amount
00010 00.6118.680.021 4 496,77 1.987,08
FC RED 1 SPRPM E1 XPLR DUB WIDE 170 40
HS# 871496
Country of Origin TW
No. / Date Page
47236763 / 02.07.2026 2 / 4
00100 00.7018.534.010 15 243,87 3.658,05
ED RED AXS E1 SJD FRT/LFT F20 1300
HS# 871499
Country of Origin TW
00110 00.7018.534.010 5 243,87 1.219,35
ED RED AXS E1 SJD FRT/LFT F20 1300
HS# 871499
Country of Origin TW
00120 00.7018.534.010 4 240,00 960,00
ED RED AXS E1 SJD FRT/LFT F20 1300
HS# 871499
Country of Origin TW
Item total 7.824,48 USD
Final amount 7.824,48 USD`.split("\n");

describe("números e datas", () => {
  it("lê valores no formato europeu e americano", () => {
    expect(parseAmount("1.987,08")).toBe(1987.08);
    expect(parseAmount("57,90")).toBe(57.9);
    expect(parseAmount("1,987.08")).toBe(1987.08);
    expect(parseAmount("23.825,47")).toBe(23825.47);
    expect(parseAmount("4")).toBe(4);
    expect(parseAmount("")).toBeNull();
    expect(parseDate("02.07.2026")).toBe("2026-07-02");
  });
  it("família é a primeira palavra da descrição", () => {
    expect(familyPrefix("FC RED 1 SPRPM")).toBe("FC");
    expect(familyPrefix("00.123 abc")).toBe("");
  });
});

describe("fatura SRAM digital", () => {
  const inv = parseSram(SRAM)!;
  it("lê o cabeçalho", () => {
    expect(inv.supplier).toBe("SRAM Corporation Europe");
    expect(inv.invoice_number).toBe("47236763");
    expect(inv.invoice_date).toBe("2026-07-02");
    expect(inv.currency).toBe("USD");
    expect(inv.total).toBe(7824.48);
    expect(inv.meta).toMatchObject({
      order_ref: "Parti mancanti", order_date: "2026-06-01", delivery_note: "370747100", supplier_order: "251835309",
      customer_no: "9004830", packages: 14, gross_weight: 67.27, net_weight: 42.77, incoterm: "FCA Free carrier TAIPEI",
    });
  });
  it("lê cada linha como está, inclusive as repetidas", () => {
    expect(inv.lines).toHaveLength(4);
    expect(inv.lines[0]).toEqual({
      pos: "00010", code: "00.6118.680.021", description: "FC RED 1 SPRPM E1 XPLR DUB WIDE 170 40", family: "FC",
      qty: 4, unit_price: 496.77, amount: 1987.08, hs: "871496", origin: "TW",
    });
    expect(inv.lines.filter((l) => l.code === "00.7018.534.010").map((l) => l.qty)).toEqual([15, 5, 4]);
  });
  it("confere os totais", () => {
    expect(checkInvoice(inv)).toEqual({ linesTotal: 7824.48, diff: 0, badLines: [] });
  });
  it("conferência: soma as linhas iguais e agrupa por família", () => {
    const label = (p: string) => ({ FC: "Guarniture", ED: "Kit freno" })[p] ?? p;
    const groups = controlRows(inv.lines, label);
    expect(groups.map((g) => g.family)).toEqual(["Guarniture", "Kit freno"]);
    expect(groups[1].rows).toEqual([{ family: "Kit freno", code: "00.7018.534.010", description: "ED RED AXS E1 SJD FRT/LFT F20 1300", qty: 24 }]);
  });
  it("conferência: grupo RED, RED XPLR, FORCE… e dentro o tipo de item", () => {
    expect(groupOf("FC RED 1 E1 XPLR DUB WIDE 170 DM 42")).toBe("RED XPLR");
    expect(groupOf("ED FORCE AXS E1 SJD FRT/LFT F20 1300")).toBe("FORCE");
    expect(groupOf("CN 12V")).toBe("");
    const mk = (code: string, description: string) => ({ pos: "", code, description, family: description.split(" ")[0], qty: 1, unit_price: 1, amount: 1, hs: null, origin: null });
    const g = controlGroups([
      mk("5", "FC RIVAL 1 E1 XPLR DUB"), mk("4", "ED FORCE AXS"), mk("1", "FC RED PM E1"), mk("3", "FC RED 1 E1 XPLR"), mk("2", "ED RED AXS"), mk("6", "XX 12V"),
    ], (p) => p);
    expect(g.map((x) => x.group)).toEqual(["RED", "RED XPLR", "FORCE", "RIVAL XPLR", ""]);
    expect(g[0].families.map((f) => f.family)).toEqual(["ED", "FC"]);
  });
  it("Mexal: uma linha por linha da fatura, com o valor em € pelo câmbio", () => {
    const rows = mexalRows({ ...inv, exchange_rate: 1.17 }, (p) => p);
    expect(rows).toHaveLength(4);
    expect(rows[3]).toMatchObject({ "Codice articolo": "00.7018.534.010", "Quantità": 4, "Prezzo unitario": 240, Importo: 960, Valuta: "USD", "Importo €": 820.51, "Data fattura": "02/07/2026" });
    expect(toEur(100, "EUR", null)).toBe(100);
    expect(toEur(100, "USD", null)).toBeNull();
  });
});

it("não reconhece fatura de outro fornecedor", () => {
  expect(parseSram(["ACME srl", "Fattura 12"])).toBeNull();
});

it("número digitado: vírgula é sempre decimal (câmbio com 4–6 casas)", () => {
  expect(parseInput("1,1734")).toBe(1.1734);
  expect(parseInput("1,173456")).toBe(1.173456);
  expect(parseInput("1,17")).toBe(1.17);
  expect(parseInput("1.987,08")).toBe(1987.08);
  expect(parseInput("1.1734")).toBe(1.1734);
  expect(parseInput("57.9")).toBe(57.9);
  expect(parseInput("23825")).toBe(23825);
  expect(parseInput("")).toBeNull();
});
