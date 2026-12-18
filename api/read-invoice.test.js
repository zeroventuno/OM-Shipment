import { describe, expect, it } from "vitest";
import { MODEL, readInvoice } from "./read-invoice.js";

const env = { VITE_SUPABASE_URL: "https://x.supabase.co", VITE_SUPABASE_ANON_KEY: "anon", OPENAI_API_KEY: "k" };
const pdf = { ok: true, status: 200, headers: { get: () => "application/pdf" }, arrayBuffer: async () => new TextEncoder().encode("%PDF-1.4").buffer };
const invoice = { supplier: "ACME", invoice_number: "1", invoice_date: "2026-07-02", currency: "USD", total: 10, meta: {}, lines: [] };
const reply = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
const answer = (text, extra = {}) => reply({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text }] }], usage: { input_tokens: 5, output_tokens: 6 }, ...extra });

/** fetch falso: o 1º pedido é o Storage (devolve o PDF), o 2º é a OpenAI. */
function fakeFetch(aiReply) {
  const calls = [];
  const f = async (u, i) => { calls.push({ u, i }); return u.startsWith("https://api.openai.com") ? aiReply : pdf; };
  f.calls = calls;
  return f;
}

describe("ler fatura com a IA (OpenAI)", () => {
  it("baixa com o token de quem chama e devolve os dados lidos", async () => {
    const f = fakeFetch(answer(JSON.stringify(invoice)));
    const r = await readInvoice({ body: { path: "abc/fattura 1.pdf" }, auth: "Bearer tok", env, fetchImpl: f });
    expect(r.status).toBe(200);
    expect(r.json.invoice).toEqual(invoice);
    expect(r.json.usage).toEqual({ input: 5, output: 6 });
    expect(f.calls[0].u).toBe("https://x.supabase.co/storage/v1/object/invoices/abc/fattura%201.pdf");
    expect(f.calls[0].i.headers.Authorization).toBe("Bearer tok");
    expect(f.calls[1].u).toBe("https://api.openai.com/v1/responses");
    expect(f.calls[1].i.headers.Authorization).toBe("Bearer k");
    const p = JSON.parse(f.calls[1].i.body);
    expect(p.model).toBe(MODEL);
    expect(p.store).toBe(false);
    expect(p.text.format).toMatchObject({ type: "json_schema", strict: true });
    expect(p.input[0].content[0]).toMatchObject({ type: "input_file", filename: "fattura 1.pdf" });
    expect(p.input[0].content[0].file_data.startsWith("data:application/pdf;base64,")).toBe(true);
  });

  it("foto vai como imagem e OPENAI_MODEL troca o modelo", async () => {
    const png = { ...pdf, headers: { get: () => "image/png" } };
    const calls = [];
    const f = async (u, i) => { calls.push({ u, i }); return u.startsWith("https://api.openai.com") ? answer(JSON.stringify(invoice)) : png; };
    await readInvoice({ body: { path: "a.png" }, auth: "Bearer t", env: { ...env, OPENAI_MODEL: "gpt-4.1" }, fetchImpl: f });
    const p = JSON.parse(calls[1].i.body);
    expect(p.model).toBe("gpt-4.1");
    expect(p.reasoning).toBeUndefined();
    expect(p.input[0].content[0]).toMatchObject({ type: "input_image" });
    expect(p.input[0].content[0].image_url.startsWith("data:image/png;base64,")).toBe(true);
  });

  it("sem login, sem chave ou caminho estranho: não chama a IA", async () => {
    const f = fakeFetch(answer("{}"));
    expect((await readInvoice({ body: { path: "a.pdf" }, auth: "", env, fetchImpl: f })).status).toBe(401);
    expect((await readInvoice({ body: { path: "../x.pdf" }, auth: "Bearer t", env, fetchImpl: f })).status).toBe(400);
    expect((await readInvoice({ body: { path: "a.pdf" }, auth: "Bearer t", env: { ...env, OPENAI_API_KEY: "" }, fetchImpl: f })).json.error).toBe("missing_ai_key");
    expect((await readInvoice({ body: { path: "a.pdf" }, auth: "Bearer t", env, fetchImpl: async () => ({ ok: false, status: 400 }) })).status).toBe(404);
    expect(f.calls.some((c) => c.u.startsWith("https://api.openai.com"))).toBe(false);
  });

  it("recusa, resposta cortada, limite e chave recusada viram erro claro", async () => {
    const run = async (ai) => (await readInvoice({ body: { path: "a.pdf" }, auth: "Bearer t", env, fetchImpl: fakeFetch(ai) })).json.error;
    expect(await run(reply({ status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "no" }] }] }))).toBe("ai_refused");
    expect(await run(reply({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [] }))).toBe("too_many_lines");
    expect(await run(reply({}, 429))).toBe("ai_busy");
    expect(await run(reply({}, 401))).toBe("missing_ai_key");
    expect(await run(reply({}, 500))).toBe("ai_failed");
    const r = await readInvoice({ body: { path: "a.pdf" }, auth: "Bearer t", env, fetchImpl: fakeFetch(reply({ error: { code: "model_not_found", message: "The model gpt-5 does not exist. Key sk-proj-abc***xyz" } }, 404)) });
    expect(r.json).toMatchObject({ error: "ai_failed" });
    expect(r.json.detail).toBe("404 · model_not_found · The model gpt-5 does not exist. Key sk-…");
    expect(await run(answer("não é json"))).toBe("ai_bad_output");
  });
});
