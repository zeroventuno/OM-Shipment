import { describe, expect, it } from "vitest";
import { MEXAL_RIGHE, MEXAL_TESTATE } from "./mexalHeaders";
import { mexalCsv, type InvoiceLine } from "./invoice";
import { crankInfo, lineProblem, matchLine, mexalRowsFor, parseMexalInventory, resolveLine, type MexalItem } from "./mexalMatch";

const items: MexalItem[] = [
  { code: "00.6118.674.003", description: "SRAM-RED 2024 170 W/O CHAINRING CRANKSET" },
  { code: "00.6118.674.004", description: "SRAM-RED 2024 172,5 W/O CHAINRING CRANKSET" },
  { code: "00.6118.674.007", description: "SRAM-RED 2024 48-35T 12S CHAINRING" },
  { code: "00.6118.674.013", description: "SRAM-RED 2024 48-35T QUARQ POWER 12S CHAINRING" },
  { code: "00.6118.674.014", description: "SRAM-RED 2024 50-37T QUARQ POWER 12S CHAINRING" },
  { code: "00.6118.728.009", description: "SRAM-FORCE E1 2025 170 W/O CHAINRING CRANKSET" },
  { code: "00.6118.728.002", description: "SRAM-FORCE E1 2025 48-35T 12S CHAINRING" },
  { code: "00.6118.680.021", description: "SRAM-RED-FORCE E1 2025 40T QUARC POWER X-SYNC ROAD CHAINRING" },
  { code: "00.6118.514.056", description: "SRAM-RED AXS XPLR 170 40 CRANKSET" },
  { code: "00.6118.595.009", description: "SRAM-RIVAL AXS XPLR 170 40 CRANKSET" },
  { code: "00.6118.595.010", description: "SRAM-RIVAL AXS XPLR 172,5 40 CRANKSET" },
  { code: "00.7018.534.010", description: "SRAM-RED 2024 AXS 12S FRONT-LEFT BRAKE KIT L" },
];
const line = (code: string, description: string, qty: number, unit: number): InvoiceLine =>
  ({ pos: "00010", code, description, family: description.split(" ")[0], qty, unit_price: unit, amount: Math.round(qty * unit * 100) / 100 });

describe("Mexal: códigos e pedivelas", () => {
  it("lê grupo, medida, coroas e potenciômetro da descrição", () => {
    expect(crankInfo("FC RED PM E1 DUB 1725 5037")).toMatchObject({ group: "RED", length: "172,5", teeth: "50-37", power: true, xplr: false });
    expect(crankInfo("FC FORCE E1 DUB 170 4835")).toMatchObject({ group: "FORCE", length: "170", teeth: "48-35", power: false });
    expect(crankInfo("FC RIVAL 1 E1 XPLR DUB WIDE 1725 DM 40")).toMatchObject({ group: "RIVAL", length: "172,5", teeth: "40T", xplr: true });
    expect(crankInfo("ED RED AXS E1 SJD FRT/LFT F20 1300")).toBeNull();
  });

  it("RED PM vira braço pela medida + coroa power; sem PM, coroa normal", () => {
    expect(matchLine(line("00.6118.679.009", "FC RED PM E1 DUB 170 4835", 5, 1), items)).toEqual({
      status: "split", parts: [{ code: "00.6118.674.003", role: "arm" }, { code: "00.6118.674.013", role: "ring" }],
    });
    expect(matchLine(line("X", "FC RED E1 DUB 170 4835", 1, 1), items).parts[1].code).toBe("00.6118.674.007");
  });

  it("FORCE também divide, mesmo quando o código da fatura é o do braço no Mexal", () => {
    expect(matchLine(line("00.6118.728.009", "FC FORCE E1 DUB 170 4835", 6, 1), items).parts).toEqual([
      { code: "00.6118.728.009", role: "arm" }, { code: "00.6118.728.002", role: "ring" },
    ]);
  });

  it("RIVAL não divide: sugere o pedivela inteiro mais parecido", () => {
    const m = matchLine(line("00.6118.732.018", "FC RIVAL 1 E1 XPLR DUB WIDE 1725 DM 40", 4, 1), items);
    expect(m).toEqual({ status: "suggested", parts: [{ code: "00.6118.595.010", role: "item" }] });
  });

  it("mesmo código, mas no Mexal é coroa: não usa direto", () => {
    const m = matchLine(line("00.6118.680.021", "FC RED 1 SPRPM E1 XPLR DUB WIDE 170 40", 4, 1), items);
    expect(m.note).toBe("same_code_other_item");
    expect(m.parts[0].code).toBe("00.6118.514.056");
  });

  it("código igual passa direto; o lembrado e o confirmado vencem", () => {
    const ed = line("00.7018.534.010", "ED RED AXS E1 SJD FRT/LFT F20 1300", 15, 243.87);
    expect(matchLine(ed, items).status).toBe("exact");
    expect(matchLine(ed, items, [{ code: "00.6118.514.056", role: "item" }]).status).toBe("saved");
    expect(resolveLine({ ...ed, mexal: { ok: true, parts: [{ code: "Z", role: "item" }] } }, items).status).toBe("confirmed");
  });

  it("braço com preço fixo (RED 180, FORCE 120) e coroa com o resto; a soma bate", () => {
    const inv = { supplier: "S", invoice_number: "1", invoice_date: "2026-07-02", currency: "USD", total: null, meta: {}, exchange_rate: 1.1734,
      lines: [line("00.6118.679.003", "FC RED PM E1 DUB 170 5037", 8, 529.35), line("00.7018.534.010", "ED RED AXS E1 SJD FRT/LFT F20 1300", 2, 243.87)] };
    const ms = inv.lines.map((l) => matchLine(l, items));
    const rows = mexalRowsFor(inv, (_l, i) => ms[i].parts);
    expect(rows.map((r) => [r.code, r.role, r.unit_eur, r.amount_eur])).toEqual([
      ["00.6118.674.003", "arm", 180, 1440],
      ["00.6118.674.014", "ring", 271.125, 2169],
      ["00.7018.534.010", "item", 207.832, 415.66],
    ]);
    expect(rows[0].amount_eur + rows[1].amount_eur).toBeCloseTo(3609, 2);
    const { righe } = mexalCsv(inv, { account: "60100358", number: "1" }, { testate: MEXAL_TESTATE, righe: MEXAL_RIGHE }, rows);
    expect(righe.trim().split("\r\n")).toHaveLength(4);
  });

  it("aponta o que bloqueia o CSV", () => {
    const known = new Set(items.map((i) => i.code));
    const cheap = line("00.6118.728.009", "FC FORCE E1 DUB 170 4835", 1, 100);
    const m = matchLine(cheap, items);
    expect(lineProblem(cheap, m, known, 1, "USD")).toBe("ring_negative");
    expect(lineProblem({ ...cheap, mexal: { parts: m.parts, arm_price: 60 } }, m, known, 1, "USD")).toBeNull();
    expect(lineProblem(cheap, { status: "confirmed", parts: [{ code: "NOPE", role: "item" }] }, known, 1, "USD")).toBe("unknown");
    expect(lineProblem(cheap, { status: "missing", parts: [{ code: "", role: "item" }] }, known, 1, "USD")).toBe("missing");
  });

  it("lê o Inventario Articoli do Mexal salvo em Excel (XML)", () => {
    const xml = `<Workbook><Worksheet><Table>
      <Row><Cell><Data ss:Type="String">Codice e Descrizione articolo</Data></Cell></Row>
      <Row><Cell><Data ss:Type="String">00.6118.674.003</Data></Cell><Cell><Data ss:Type="String">SRAM-RED 2024 170 W/O CHAINRING CRANKSET</Data></Cell><Cell/><Cell><Data ss:Type="String">PZ</Data></Cell><Cell><Data>1</Data></Cell><Cell><Data>0</Data></Cell><Cell><Data>0</Data></Cell><Cell><Data>1</Data></Cell></Row>
      <Row><Cell><Data ss:Type="String">A&amp;B</Data></Cell><Cell><Data ss:Type="String">ATTREZZO &lt;X&gt;</Data></Cell><Cell ss:Index="4"><Data ss:Type="String">NR</Data></Cell><Cell><Data>0</Data></Cell><Cell><Data>0</Data></Cell><Cell><Data>0</Data></Cell><Cell><Data>0</Data></Cell></Row>
    </Table></Worksheet></Workbook>`;
    expect(parseMexalInventory(xml)).toEqual([
      { code: "00.6118.674.003", description: "SRAM-RED 2024 170 W/O CHAINRING CRANKSET" },
      { code: "A&B", description: "ATTREZZO <X>" },
    ]);
  });
});

describe("busca de artigo do Mexal", () => {
  it("acha pelo código ou por palavras da descrição, em qualquer ordem", async () => {
    const { searchItems } = await import("./ItemPicker");
    expect(searchItems(items, "674.013").map((i) => i.code)).toEqual(["00.6118.674.013"]);
    expect(searchItems(items, "red 170 w/o").map((i) => i.code)).toEqual(["00.6118.674.003"]);
    expect(searchItems(items, "power 48-35").map((i) => i.code)).toEqual(["00.6118.674.013"]);
    expect(searchItems(items, "  ")).toEqual([]);
  });
});
