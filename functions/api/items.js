import { json, fail, requireAdmin, readData, updateData, parsePrice, shopFromUrl, pushHistory, newId } from "../_lib.js";

// Die Liste liegt in data/items.json im Repo. Sie wird 30 Sekunden am Rand zwischengespeichert,
// damit nicht jeder Besuch die GitHub-API trifft. Nach einer Änderung wird der Zwischenspeicher erneuert.
const cacheKey = (request) => new Request(new URL("/api/items", request.url).toString());

async function cachePut(request, data) {
  try {
    await caches.default.put(cacheKey(request), new Response(JSON.stringify(data), {
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=30" },
    }));
  } catch {}
}

export const onRequestGet = async ({ request, env }) => {
  const fresh = new URL(request.url).searchParams.has("fresh");
  if (!fresh) {
    const hit = await caches.default.match(cacheKey(request)).catch(() => null);
    if (hit) return json(await hit.json());
  }
  try {
    const { data } = await readData(env);
    await cachePut(request, data);
    return json(data);
  } catch (e) {
    return fail("Die Liste konnte nicht geladen werden.", 502);
  }
};

const str = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const httpsUrl = (v) => (typeof v === "string" && /^https:\/\/\S+$/i.test(v.trim()) ? v.trim().slice(0, 1000) : "");

// Anlegen oder ändern: { item: {...} }. Titel der Liste ändern: { title: "..." }.
export const onRequestPost = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;
  let body;
  try { body = await request.json(); } catch { return fail("Ungültige Daten."); }

  try {
    if (typeof body.title === "string" && !body.item) {
      const data = await updateData(env, (d) => { d.title = str(body.title, 80) || "Wunschliste"; }, "Titel geändert");
      await cachePut(request, data);
      return json(data);
    }
    const it = body.item || {};
    const title = str(it.title, 140);
    if (!title) return fail("Gib dem Wunsch einen Titel.");
    const url = httpsUrl(it.url);
    if (it.url && !url) return fail("Der Link muss mit https:// beginnen.");
    const img = typeof it.img === "string" && /^[\w-]+\.(jpg|png|webp|gif)$/.test(it.img) ? it.img : null;
    const price = parsePrice(it.price);
    const prio = [1, 2, 3].includes(Number(it.prio)) ? Number(it.prio) : 2;

    let saved;
    const data = await updateData(env, (d) => {
      d.items = Array.isArray(d.items) ? d.items : [];
      const idx = it.id ? d.items.findIndex((x) => x.id === it.id) : -1;
      const old = idx >= 0 ? d.items[idx] : null;
      const next = {
        ...(old || {}),
        id: old?.id || newId(),
        title,
        url,
        shop: str(it.shop, 40) || (url ? shopFromUrl(url) : ""),
        target: parsePrice(it.target),
        prio,
        variant: str(it.variant, 80),
        desc: str(it.desc, 400),
        img,
        currency: "EUR",
        added: old?.added || Date.now(),
        history: old?.history || [],
        price: old?.price ?? null,
        checked: old?.checked || 0,
      };
      if (price != null && (price !== old?.price || it.point)) pushHistory(next, price, "manuell");
      if (price == null && it.price === "") next.price = null;
      delete next.sample;
      if (idx >= 0) d.items[idx] = next; else d.items.push(next);
      saved = next;
    }, `${it.id ? "Wunsch geändert" : "Wunsch hinzugefügt"}: ${title}`);
    await cachePut(request, data);
    return json({ ...data, saved });
  } catch (e) {
    return fail(String(e.message || "Speichern hat nicht geklappt."), 502);
  }
};

export const onRequestDelete = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return fail("Welcher Wunsch? Die id fehlt.");
  try {
    const data = await updateData(env, (d) => { d.items = (d.items || []).filter((x) => x.id !== id); }, `Wunsch gelöscht: ${id}`);
    await cachePut(request, data);
    return json(data);
  } catch (e) {
    return fail("Löschen hat nicht geklappt.", 502);
  }
};
