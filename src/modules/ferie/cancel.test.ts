import { expect, it } from "vitest";
import { canSelfCancel } from "./logic";
import { waMessage } from "./whatsapp";

it("a pessoa cancela o que está em aberto e o aprovado que não passou do primeiro dia", () => {
  const c = (status: "pending" | "approved" | "proposed" | "rejected" | "cancelled", start_date: string) => canSelfCancel({ status, start_date }, "2026-12-02");
  expect(c("pending", "2026-12-01")).toBe(true);
  expect(c("proposed", "2026-12-10")).toBe(true);
  expect(c("approved", "2026-12-02")).toBe(true);
  expect(c("approved", "2026-12-01")).toBe(false);
  expect(c("rejected", "2026-12-10")).toBe(false);
  expect(c("cancelled", "2026-12-10")).toBe(false);
});

it("só avisa por WhatsApp o cancelamento feito pelo escritório", () => {
  const l = { status: "cancelled" as const, start_date: "2026-12-10", end_date: "2026-12-11", part: "full" as const };
  expect(waMessage({ ...l, cancelled_by: "office" }, "Anna", null)).toContain("annullato dall'ufficio");
  expect(waMessage({ ...l, cancelled_by: "employee" }, "Anna", null)).toBeNull();
});
