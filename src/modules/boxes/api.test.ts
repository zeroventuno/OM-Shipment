import { describe, expect, it } from "vitest";
import { checkBox, emptyBoxDraft, toBoxDraft, type BoxPresetRow } from "./api";

const row: BoxPresetRow = { id: "1", name: "Fork OM", width: 80, height: 15.5, depth: 7, avg_weight: null, active: false, sort_order: 10 };
const draft = { name: "  Nuova  scatola ", width: "80,5", height: "20", depth: "10", avg_weight: "" };

describe("caixas padrão", () => {
  it("aceita vírgula e peso vazio", () => {
    expect(checkBox(draft, [row])).toEqual({ values: { name: "Nuova scatola", width: 80.5, height: 20, depth: 10, avg_weight: null } });
  });
  it("recusa nome vazio, medida e peso inválidos", () => {
    expect(checkBox(emptyBoxDraft, [])).toEqual({ error: "bx.needName" });
    for (const width of ["", "0", "-1", "abc"]) expect(checkBox({ ...draft, width }, [])).toEqual({ error: "bx.needSize" });
    expect(checkBox({ ...draft, avg_weight: "x" }, [])).toEqual({ error: "bx.badWeight" });
  });
  it("recusa nome repetido, mas deixa salvar a própria caixa", () => {
    expect(checkBox({ ...draft, name: "fork om" }, [row])).toEqual({ error: "bx.sameName" });
    expect(checkBox(toBoxDraft(row), [row], "1")).toMatchObject({ values: { height: 15.5 } });
  });
});
