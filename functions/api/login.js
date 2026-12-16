import { json, fail, isAdmin, safeEqual, makeSession, clearSession } from "../_lib.js";

export const onRequestGet = async ({ request, env }) => json({ admin: await isAdmin(request, env) });

export const onRequestPost = async ({ request, env }) => {
  if (request.headers.get("x-wunschliste") !== "1") return fail("Ungültige Anfrage.", 403);
  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) return fail("Login ist noch nicht eingerichtet (ADMIN_PASSWORD und SESSION_SECRET fehlen).", 500);
  let body = {};
  try { body = await request.json(); } catch {}
  const ok = typeof body.password === "string" && (await safeEqual(body.password, env.ADMIN_PASSWORD));
  if (!ok) {
    await new Promise((r) => setTimeout(r, 1200)); // bremst Durchprobieren
    return fail("Das Passwort stimmt nicht.", 401);
  }
  return json({ admin: true }, 200, { "set-cookie": await makeSession(env) });
};

export const onRequestDelete = async () => json({ admin: false }, 200, { "set-cookie": clearSession() });
