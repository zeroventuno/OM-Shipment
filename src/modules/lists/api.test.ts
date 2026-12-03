import { describe, expect, it } from "vitest";
import { carriersFor, checkOption, optionLabel, startQuotes, withCurrent, type OptionRow } from "./api";

const t = (k: string) => ({ Bicycle: "Bicicletta", Paint: "Verniciatura" })[k] ?? k;
const row = (value: string, active = true): OptionRow => ({ id: value, list: "order_type", value, active, sort_order: 10 });

describe("listas de escolha", () => {
  it("traduz só os itens de fábrica", () => {
    expect(optionLabel("order_type", "Bicycle", t)).toBe("Bicicletta");
    expect(optionLabel("solution", "Pintura", t)).toBe("Verniciatura");
    expect(optionLabel("order_type", "Paint", t)).toBe("Paint");
  });
  it("recusa vazio, sinais que quebram e repetidos, também pelo nome traduzido", () => {
    expect(checkOption("order_type", "  Ruote   gravel ", [], t)).toEqual({ value: "Ruote gravel" });
    expect(checkOption("order_type", " ", [], t)).toEqual({ error: "lo.needName" });
    expect(checkOption("order_type", "a:b", [], t)).toEqual({ error: "lo.badChar" });
    expect(checkOption("carrier", "a/b", [], t)).toEqual({ error: "lo.badChar" });
    expect(checkOption("portal", "a / b", [], t)).toEqual({ value: "a / b" });
    expect(checkOption("order_type", "bicicletta", [row("Bicycle")], t)).toEqual({ error: "lo.sameName" });
    expect(checkOption("order_type", "bicycle", [row("Bicycle", false)], t)).toEqual({ error: "lo.sameRemoved" });
  });
  it("mantém o valor já salvo mesmo fora da lista", () => {
    expect(withCurrent(["A"], "B")).toEqual(["A", "B"]);
    expect(withCurrent(["A"], "")).toEqual(["A"]);
  });
  it("portal novo aceita todas as transportadoras; DHL e BRT só a própria", () => {
    expect(carriersFor("Novo", ["TNT", "GLS"])).toEqual(["TNT", "GLS"]);
    expect(carriersFor("My DHL", ["GLS"])).toEqual(["DHL"]);
    expect(carriersFor("Pallet / Truck", ["GLS"])).toEqual(["GLS", "Other"]);
    expect(startQuotes(["MBE", "BRT"], ["GLS"])).toEqual([{ id: 1, portal: "MBE", carrier: "GLS", price: "" }, { id: 4, portal: "BRT", carrier: "BRT", price: "" }]);
  });
});
