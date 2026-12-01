import { describe, expect, it } from "vitest";
import { publicOrigin } from "./publicOrigin";

describe("links públicos", () => {
  it("link copiado numa prévia aponta para produção", () => {
    expect(publicOrigin("https://om-shipment-git-melhorias-x.vercel.app")).toBe("https://om-shipment.vercel.app");
    expect(publicOrigin("https://om-shipment.vercel.app")).toBe("https://om-shipment.vercel.app");
    expect(publicOrigin("https://servizio.example.it")).toBe("https://servizio.example.it");
  });
});
