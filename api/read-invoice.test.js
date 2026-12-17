import { describe, expect, it } from "vitest";
import { MODEL, readInvoice } from "./read-invoice.js";

const env = { VITE_SUPABASE_URL: "https://x.supabase.co", VITE_SUPABASE_ANON_KEY: "anon", ANTHROPIC_API_KEY: "k" };
const pdf = { ok: true, status: 200, headers: { get: () => "application/pdf" }, arrayBuffer: async () => new TextEncoder().encode("%PDF-1.4").buffer };
const invoice = { supplier: "ACME", invoice_number: "1", invoice_date: "2026-07-02", currency: "USD", total: 10, meta: {}, lines: [] };

function fakeAi(reply) {
  const calls = [];
  return { calls, beta: { messages: { create: async (p) => { calls.push(p); return reply; } } } };
}

describe("ler fatura com a IA", () => {
  it("baixa com o token de quem chama e devolve os dados lidos", async () => {
    const seen = [];
    const ai = fakeAi({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(invoice) }], usage: { input_tokens: 5, output_tokens: 6 } });
    const r = await readInvoice({ body: { path: "abc/fattura 1.pdf" }, auth: "Bearer tok", env, client: ai, fetchImpl: async (u, i) => { seen.push({ u, i }); return pdf; } });
    expect(r.status).toBe(200);
    expect(r.json.invoice).toEqual(invoice);
    expect(seen[0].u).toBe("https://x.supabase.co/storage/v1/object/invoices/abc/fattura%201.pdf");
    expect(seen[0].i.headers.Authorization).toBe("Bearer tok");
    const p = ai.calls[0];
    expect(p.model).toBe(MODEL);
    expect(p.output_config.format.type).toBe("json_schema");
    expect(p.messages[0].content[0]).toMatchObject({ type: "document", source: { type: "base64", media_type: "application/pdf" } });
  });

  it("sem login, sem chave ou caminho estranho: não chama a IA", async () => {
    const ai = fakeAi({});
    expect((await readInvoice({ body: { path: "a.pdf" }, auth: "", env, client: ai, fetchImpl: async () => pdf })).status).toBe(401);
    expect((await readInvoice({ body: { path: "../x.pdf" }, auth: "Bearer t", env, client: ai, fetchImpl: async () => pdf })).status).toBe(400);
    expect((await readInvoice({ body: { path: "a.pdf" }, auth: "Bearer t", env: { ...env, ANTHROPIC_API_KEY: "" }, fetchImpl: async () => pdf })).json.error).toBe("missing_ai_key");
    expect((await readInvoice({ body: { path: "a.pdf" }, auth: "Bearer t", env, client: ai, fetchImpl: async () => ({ ok: false, status: 400 }) })).status).toBe(404);
    expect(ai.calls).toHaveLength(0);
  });

  it("recusa ou resposta cortada viram erro claro", async () => {
    const refused = fakeAi({ stop_reason: "refusal", content: [] });
    expect((await readInvoice({ body: { path: "a.pdf" }, auth: "Bearer t", env, client: refused, fetchImpl: async () => pdf })).json.error).toBe("ai_refused");
    const cut = fakeAi({ stop_reason: "max_tokens", content: [] });
    expect((await readInvoice({ body: { path: "a.pdf" }, auth: "Bearer t", env, client: cut, fetchImpl: async () => pdf })).json.error).toBe("too_many_lines");
  });
});
