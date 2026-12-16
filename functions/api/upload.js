import { json, fail, requireAdmin, writeImage, newId, IMG_TYPES } from "../_lib.js";

const MAX = 5 * 1024 * 1024;

// Bild hochladen: entweder die Datei selbst als Body (Content-Type image/...)
// oder JSON { fromUrl: "https://..." }, dann holt der Server das Bild vom Shop.
export const onRequestPost = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  let type = (request.headers.get("content-type") || "").split(";")[0].trim();
  let bytes;
  try {
    if (type === "application/json") {
      const { fromUrl } = await request.json();
      if (typeof fromUrl !== "string" || !/^https:\/\//i.test(fromUrl)) return fail("Bild-Link muss mit https:// beginnen.");
      const r = await fetch(fromUrl, { headers: { "user-agent": UA, accept: "image/*" }, redirect: "follow" });
      if (!r.ok) return fail("Der Shop hat das Bild nicht herausgegeben.", 502);
      type = (r.headers.get("content-type") || "").split(";")[0].trim();
      bytes = new Uint8Array(await r.arrayBuffer());
    } else {
      bytes = new Uint8Array(await request.arrayBuffer());
    }
  } catch {
    return fail("Das Bild konnte nicht gelesen werden.");
  }
  const ext = IMG_TYPES[type];
  if (!ext) return fail("Nur JPG, PNG, WebP oder GIF.");
  if (bytes.length > MAX) return fail("Das Bild ist größer als 5 MB.");
  const name = `${newId()}.${ext}`;
  try {
    await writeImage(env, name, bytes);
  } catch {
    return fail("Speichern des Bilds hat nicht geklappt.", 502);
  }
  return json({ img: name });
};

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
