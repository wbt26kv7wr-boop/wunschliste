import { readImage } from "../../_lib.js";

const TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

// Bilder liegen im Repo unter images/. Dateinamen sind eindeutig, daher lange Zwischenspeicherung.
export const onRequestGet = async ({ request, params, env }) => {
  const name = String(params.name || "");
  const m = name.match(/^[\w-]+\.(jpg|png|webp|gif)$/);
  if (!m) return new Response("Nicht gefunden", { status: 404 });
  const hit = await caches.default.match(request).catch(() => null);
  if (hit) return hit;
  const r = await readImage(env, name);
  if (!r.ok) return new Response("Nicht gefunden", { status: 404 });
  const res = new Response(r.body, {
    headers: { "content-type": TYPES[m[1]], "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
  try { await caches.default.put(request, res.clone()); } catch {}
  return res;
};
