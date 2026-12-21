import { describe, expect, it } from "vitest";
import { createLogin } from "./create-login.js";

const env = { VITE_SUPABASE_URL: "https://x.supabase.co", VITE_SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service" };
const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });

function fakeFetch(routes) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    const key = Object.keys(routes).find((k) => url.includes(k));
    return routes[key](init);
  };
  return { impl, calls };
}

describe("criar login", () => {
  it("convida e já define o nível de Ferie", async () => {
    const f = fakeFetch({ is_app_admin: () => reply(200, true), "/auth/v1/invite": () => reply(200, { id: "u1" }), access_admin_set: () => reply(200, { ok: true }) });
    const r = await createLogin({ body: { email: " Nuova@OM.it ", ferie: "approve" }, auth: "Bearer tok", env, fetchImpl: f.impl, origin: "https://om.app" });
    expect(r).toEqual({ status: 200, json: { ok: true, user_id: "u1" } });
    const invite = f.calls.find((c) => c.url.includes("/invite"));
    expect(invite.url).toContain(encodeURIComponent("https://om.app/reset-password"));
    expect(JSON.parse(invite.init.body)).toEqual({ email: "nuova@om.it" });
    expect(invite.init.headers.Authorization).toBe("Bearer service");
    expect(JSON.parse(f.calls.at(-1).init.body)).toEqual({ target: "u1", area: "ferie", level: "approve" });
  });

  it("recusa quem não é administrador e não convida", async () => {
    const f = fakeFetch({ is_app_admin: () => reply(200, false), "/auth/v1/invite": () => reply(200, { id: "x" }) });
    const r = await createLogin({ body: { email: "a@b.it" }, auth: "Bearer tok", env, fetchImpl: f.impl, origin: "https://om.app" });
    expect(r.status).toBe(403);
    expect(f.calls.some((c) => c.url.includes("/invite"))).toBe(false);
  });

  it("avisa quando falta a chave de serviço, o login ou o e-mail é inválido", async () => {
    const f = fakeFetch({});
    expect((await createLogin({ body: { email: "a@b.it" }, auth: "Bearer t", env: { ...env, SUPABASE_SERVICE_ROLE_KEY: "" }, fetchImpl: f.impl })).json.error).toBe("missing_service_key");
    expect((await createLogin({ body: { email: "a@b.it" }, auth: "", env, fetchImpl: f.impl })).status).toBe(401);
    expect((await createLogin({ body: { email: "nope" }, auth: "Bearer t", env, fetchImpl: f.impl })).json.error).toBe("invalid_email");
  });

  it("e-mail que já tem login", async () => {
    const f = fakeFetch({ is_app_admin: () => reply(200, true), "/auth/v1/invite": () => reply(422, { msg: "A user with this email address has already been registered" }) });
    const r = await createLogin({ body: { email: "a@b.it" }, auth: "Bearer t", env, fetchImpl: f.impl, origin: "https://om.app" });
    expect(r).toEqual({ status: 409, json: { error: "already_exists" } });
  });

  it("modo link: gera o link sem mandar e-mail e devolve para copiar", async () => {
    const f = fakeFetch({ is_app_admin: () => reply(200, true), "/admin/generate_link": () => reply(200, { id: "u2", action_link: "https://x.supabase.co/auth/v1/verify?token=abc&type=invite" }), access_admin_set: () => reply(200, { ok: true }) });
    const r = await createLogin({ body: { email: "nuova@om.it", ferie: "view", mode: "link" }, auth: "Bearer t", env, fetchImpl: f.impl, origin: "https://om.app" });
    expect(r).toEqual({ status: 200, json: { ok: true, user_id: "u2", link: "https://x.supabase.co/auth/v1/verify?token=abc&type=invite", kind: "invite" } });
    expect(f.calls.some((c) => c.url.includes("/auth/v1/invite"))).toBe(false);
    const gen = f.calls.find((c) => c.url.includes("/admin/generate_link"));
    expect(JSON.parse(gen.init.body)).toEqual({ type: "invite", email: "nuova@om.it", redirect_to: "https://om.app/reset-password" });
    expect(gen.init.headers.Authorization).toBe("Bearer service");
    expect(JSON.parse(f.calls.at(-1).init.body)).toEqual({ target: "u2", area: "ferie", level: "view" });
  });

  it("modo link: aceita a resposta no formato com properties e trata login já confirmado", async () => {
    const ok = fakeFetch({ is_app_admin: () => reply(200, true), "/admin/generate_link": () => reply(200, { user: { id: "u3" }, properties: { action_link: "https://l" } }) });
    expect((await createLogin({ body: { email: "a@b.it", mode: "link" }, auth: "Bearer t", env, fetchImpl: ok.impl, origin: "https://om.app" })).json).toEqual({ ok: true, user_id: "u3", link: "https://l", kind: "invite" });
    const dup = fakeFetch({ is_app_admin: () => reply(200, true), "/admin/generate_link": () => reply(422, { msg: "A user with this email address has already been registered" }) });
    expect((await createLogin({ body: { email: "a@b.it", mode: "link" }, auth: "Bearer t", env, fetchImpl: dup.impl, origin: "https://om.app" })).json.error).toBe("already_exists");
    expect(dup.calls.filter((c) => c.url.includes("/admin/generate_link")).map((c) => JSON.parse(c.init.body).type)).toEqual(["invite", "recovery"]);
    const empty = fakeFetch({ is_app_admin: () => reply(200, true), "/admin/generate_link": () => reply(200, { id: "u4" }) });
    expect((await createLogin({ body: { email: "a@b.it", mode: "link" }, auth: "Bearer t", env, fetchImpl: empty.impl, origin: "https://om.app" })).status).toBe(502);
  });

  it("modo link com login que já existe: gera o link de senha nova", async () => {
    const f = fakeFetch({
      is_app_admin: () => reply(200, true),
      "/admin/generate_link": (init) => JSON.parse(init.body).type === "invite"
        ? reply(422, { msg: "A user with this email address has already been registered" })
        : reply(200, { id: "u5", action_link: "https://x.supabase.co/auth/v1/verify?type=recovery" }),
    });
    const r = await createLogin({ body: { email: "a@b.it", mode: "link" }, auth: "Bearer t", env, fetchImpl: f.impl, origin: "https://om.app" });
    expect(r).toEqual({ status: 200, json: { ok: true, user_id: "u5", link: "https://x.supabase.co/auth/v1/verify?type=recovery", kind: "recovery" } });
    expect(JSON.parse(f.calls.at(-1).init.body)).toEqual({ type: "recovery", email: "a@b.it", redirect_to: "https://om.app/reset-password" });
  });

  it("e-mail normal não cai no link de senha nova", async () => {
    const f = fakeFetch({ is_app_admin: () => reply(200, true), "/auth/v1/invite": () => reply(422, { msg: "already registered" }), "/admin/generate_link": () => reply(200, { action_link: "x" }) });
    const r = await createLogin({ body: { email: "a@b.it" }, auth: "Bearer t", env, fetchImpl: f.impl, origin: "https://om.app" });
    expect(r.status).toBe(409);
    expect(f.calls.some((c) => c.url.includes("generate_link"))).toBe(false);
  });
});
