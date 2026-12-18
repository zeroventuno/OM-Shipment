/* global process, Buffer */
/*
 * Lê uma fatura de fornecedor com a IA (OpenAI) — Vercel Function.
 *
 * Usada para as faturas digitalizadas (sem texto) e para os fornecedores que
 * o Gestionale ainda não sabe ler sozinho. O arquivo já está no bucket
 * privado "invoices"; a função baixa com o token de quem chama (só quem tem
 * login consegue) e manda para a API da OpenAI (Responses, com saída em JSON
 * pelo SCHEMA). A chave fica só no servidor (OPENAI_API_KEY na Vercel), nunca
 * no navegador. OPENAI_MODEL troca o modelo sem mexer no código.
 *
 * POST { path }  →  { invoice: { supplier, invoice_number, invoice_date, currency, total, meta, lines } }
 */
export const MODEL = "gpt-6.2-sol"; // gpt-5 saiu da API em 11/12/2026 (substituto oficial)
const OPENAI_URL = "https://api.openai.com/v1/responses";
const MAX_BYTES = 20 * 1024 * 1024;

const str = { type: ["string", "null"] };
const num = { type: ["number", "null"] };
export const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["supplier", "invoice_number", "invoice_date", "currency", "total", "meta", "lines"],
  properties: {
    supplier: str,
    invoice_number: str,
    invoice_date: { type: ["string", "null"], description: "AAAA-MM-DD" },
    currency: { type: "string", description: "Codice ISO a 3 lettere (EUR, USD…)" },
    total: num,
    meta: {
      type: "object",
      additionalProperties: false,
      required: ["order_ref", "order_date", "delivery_note", "delivery_date", "supplier_order", "customer_no", "packages", "gross_weight", "net_weight", "payment_terms", "incoterm", "charges"],
      properties: {
        order_ref: str, order_date: str, delivery_note: str, delivery_date: str, supplier_order: str, customer_no: str,
        packages: num, gross_weight: num, net_weight: num, payment_terms: str, incoterm: str,
        charges: { type: ["number", "null"], description: "Somma delle righe che non sono articoli (trasporto, imballo, spese)" },
      },
    },
    lines: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["pos", "code", "description", "qty", "unit_price", "discount", "amount", "hs", "origin"],
        properties: {
          pos: { type: "string" }, code: { type: "string" }, description: { type: "string" },
          qty: { type: "number" },
          unit_price: { type: "number", description: "Prezzo unitario come scritto (di listino, prima dello sconto di riga)" },
          discount: { type: ["number", "null"], description: "Sconto di riga in percentuale (35 per 35%), se c'è" },
          amount: { type: "number" }, hs: str, origin: str,
        },
      },
    },
  },
};

export const PROMPT = `Questa è una fattura di un fornitore di Officine Mattio SRL (il cliente). Estrai i dati esattamente come sono scritti.

Regole:
- supplier: il nome dell'azienda che emette la fattura (non Officine Mattio).
- invoice_number e invoice_date: numero e data della fattura; la data in formato AAAA-MM-DD.
- currency: la valuta della fattura; total: l'importo finale da pagare in quella valuta.
- lines: una voce per ogni riga di articolo, nell'ordine della fattura. Se lo stesso articolo compare su più righe (anche con lo stesso prezzo), restano righe separate: non unire niente.
- code: il codice articolo del fornitore; description: la descrizione dell'articolo (senza codice doganale né paese di origine); pos: il numero di riga se c'è, altrimenti "".
- qty, unit_price, amount: numeri semplici (1987.08, non "1.987,08"). amount è il totale della riga (già scontato).
- unit_price è il prezzo unitario come scritto; se la riga ha una colonna sconto (Discount %, Sconto %, Rabatt), metti la percentuale in discount (35 per 35%), altrimenti null.
- hs e origin: codice doganale e paese di origine della riga, se scritti; altrimenti null.
- Non includere righe che non sono articoli (spese di trasporto, imballo, totali, IVA) tra le lines: somma i loro importi in meta.charges (null se non ci sono). Così le lines più meta.charges danno il totale della fattura.
- Ignora segni a mano, spunte e timbri. Se un dato non c'è, usa null.`;

const mediaOf = (path, type) => {
  const t = String(type || "").split(";")[0].trim();
  if (t === "application/pdf" || /\.pdf$/i.test(path)) return "application/pdf";
  if (t === "image/png" || /\.png$/i.test(path)) return "image/png";
  if (t === "image/jpeg" || /\.jpe?g$/i.test(path)) return "image/jpeg";
  return null;
};

export async function readInvoice({ body, auth, env, fetchImpl = fetch }) {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const anon = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anon) return { status: 500, json: { error: "not_configured" } };
  if (!env.OPENAI_API_KEY) return { status: 503, json: { error: "missing_ai_key" } };

  const token = /^Bearer (.+)$/.exec(auth || "")?.[1];
  if (!token) return { status: 401, json: { error: "login_required" } };

  const path = String(body?.path || "");
  if (!path || path.length > 300 || path.includes("..") || path.startsWith("/")) return { status: 400, json: { error: "invalid_path" } };

  // Baixa com o token de quem chama: sem login válido o Storage recusa.
  const file = await fetchImpl(`${url}/storage/v1/object/invoices/${path.split("/").map(encodeURIComponent).join("/")}`, {
    headers: { apikey: anon, Authorization: `Bearer ${token}` },
  });
  if (file.status === 401 || file.status === 403) return { status: 401, json: { error: "login_required" } };
  if (!file.ok) return { status: 404, json: { error: "file_not_found" } };
  const media = mediaOf(path, file.headers?.get?.("content-type"));
  if (!media) return { status: 415, json: { error: "unsupported_file" } };
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length > MAX_BYTES) return { status: 413, json: { error: "file_too_large" } };

  const dataUrl = `data:${media};base64,${bytes.toString("base64")}`;
  const name = path.split("/").pop() || "invoice.pdf";
  const model = env.OPENAI_MODEL || MODEL;
  const res = await fetchImpl(OPENAI_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.OPENAI_API_KEY}` },
    body: JSON.stringify({
      model,
      ...(/^(gpt-[5-9]|o\d)/.test(model) ? { reasoning: { effort: "low" } } : {}),
      max_output_tokens: 32000,
      store: false,
      text: { format: { type: "json_schema", name: "supplier_invoice", schema: SCHEMA, strict: true } },
      input: [{
        role: "user",
        content: [
          media === "application/pdf"
            ? { type: "input_file", filename: name, file_data: dataUrl }
            : { type: "input_image", image_url: dataUrl },
          { type: "input_text", text: PROMPT },
        ],
      }],
    }),
  });
  if (!res.ok) {
    // motivo da OpenAI (sem a chave) no log da Vercel e na tela, para saber o que acertar
    const err = (await res.json().catch(() => ({})))?.error || {};
    const detail = [res.status, err.code || err.type, String(err.message || "").replace(/sk-[\w*-]+/g, "sk-…").slice(0, 300)].filter(Boolean).join(" · ");
    console.error("read-invoice openai", model, detail);
    if (res.status === 429 && err.code !== "insufficient_quota") return { status: 429, json: { error: "ai_busy", detail } };
    if (res.status === 401) return { status: 503, json: { error: "missing_ai_key", detail } };
    return { status: 502, json: { error: "ai_failed", detail } };
  }
  const response = await res.json();

  if (response.status === "incomplete" && response.incomplete_details?.reason === "max_output_tokens") return { status: 422, json: { error: "too_many_lines" } };
  const parts = (response.output || []).filter((o) => o.type === "message").flatMap((o) => o.content || []);
  if (parts.some((c) => c.type === "refusal")) return { status: 422, json: { error: "ai_refused" } };
  const text = parts.filter((c) => c.type === "output_text").map((c) => c.text).join("");
  let invoice;
  try {
    invoice = JSON.parse(text);
  } catch {
    return { status: 502, json: { error: "ai_bad_output" } };
  }
  return { status: 200, json: { invoice, usage: { input: response.usage?.input_tokens ?? null, output: response.usage?.output_tokens ?? null } } };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method_not_allowed" });
  }
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body;
  try {
    const r = await readInvoice({ body, auth: req.headers.authorization, env: process.env });
    res.setHeader("Cache-Control", "no-store");
    return res.status(r.status).json(r.json);
  } catch (e) {
    console.error("read-invoice", e?.name, String(e?.message || "").slice(0, 300));
    return res.status(502).json({ error: "ai_failed", detail: String(e?.message || "").slice(0, 200) });
  }
}
