import { json, fail, requireAdmin, parsePrice, shopFromUrl, updateData, pushHistory } from "../_lib.js";

// Liest Titel, Beschreibung, Bild und Preis direkt von der Produktseite (Open Graph, JSON-LD, Amazon-Markup).
// Klappt nicht bei jedem Shop: manche sperren Abfragen von Servern. Dann trägst du die Daten selbst ein;
// die tägliche Claude-Aufgabe sucht die Preise zusätzlich per Websuche.
// GET /api/lookup?url=...            -> Produktdaten
// GET /api/lookup?id=...&save=1      -> Preis für einen gespeicherten Wunsch holen und eintragen

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const ent = (s) =>
  String(s || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();

function meta(head, key) {
  const re = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${key}["'][^>]*>`, "i");
  const tag = head.match(re)?.[0];
  return tag ? ent(tag.match(/content=["']([^"']*)["']/i)?.[1]) : "";
}

function findProduct(node, depth = 0) {
  if (!node || depth > 6) return null;
  if (Array.isArray(node)) { for (const n of node) { const p = findProduct(n, depth + 1); if (p) return p; } return null; }
  if (typeof node !== "object") return null;
  const t = node["@type"];
  if (t === "Product" || (Array.isArray(t) && t.includes("Product"))) return node;
  for (const k of ["@graph", "mainEntity", "itemListElement"]) { const p = findProduct(node[k], depth + 1); if (p) return p; }
  return null;
}

function offerPrice(offers) {
  const list = Array.isArray(offers) ? offers : offers ? [offers] : [];
  for (const o of list) {
    const p = parsePrice(o.price ?? o.lowPrice ?? o.priceSpecification?.price);
    if (p) return { price: p, currency: o.priceCurrency || o.priceSpecification?.priceCurrency || "EUR" };
  }
  return null;
}

const abs = (u, base) => { try { const x = new URL(u, base); return x.protocol === "https:" ? x.toString() : ""; } catch { return ""; } };

export async function extract(url) {
  const r = await fetch(url, {
    headers: { "user-agent": UA, "accept-language": "de-DE,de;q=0.9", accept: "text/html,application/xhtml+xml" },
    redirect: "follow",
  });
  const html = (await r.text()).slice(0, 900000);
  const blocked = !r.ok || (html.length < 20000 && /captcha|robot check|access denied|bot detection/i.test(html));
  const headEnd = html.search(/<\/head>/i);
  const head = headEnd > 0 ? html.slice(0, headEnd) : html.slice(0, 200000);

  const out = { shop: shopFromUrl(url), title: "", description: "", image: "", price: null, currency: "EUR", blocked };

  // JSON-LD
  const blocks = html.match(/<script[^>]*application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi) || [];
  for (const b of blocks.slice(0, 12)) {
    try {
      const p = findProduct(JSON.parse(b.replace(/^<script[^>]*>|<\/script>$/gi, "")));
      if (!p) continue;
      out.title ||= ent(p.name);
      out.description ||= ent(p.description).slice(0, 300);
      const img = Array.isArray(p.image) ? p.image[0] : p.image?.url || p.image;
      out.image ||= abs(img, url);
      const op = offerPrice(p.offers);
      if (op && !out.price) Object.assign(out, op);
    } catch {}
  }

  // Open Graph und Mikrodaten
  out.title ||= meta(head, "og:title") || ent(head.match(/<title[^>]*>([^<]*)/i)?.[1]);
  out.description ||= (meta(head, "og:description") || meta(head, "description")).slice(0, 300);
  out.image ||= abs(meta(head, "og:image"), url);
  out.price ||= parsePrice(meta(head, "product:price:amount") || meta(head, "og:price:amount"));
  if (!out.price) out.price = parsePrice(html.match(/itemprop=["']price["'][^>]*content=["']([^"']+)["']/i)?.[1]);

  // Amazon
  if (/amazon\./i.test(url)) {
    const t = html.match(/id="productTitle"[^>]*>([^<]+)</)?.[1];
    if (t) out.title = ent(t);
    const core = html.indexOf("corePrice");
    const seg = core >= 0 ? html.slice(core, core + 6000) : html;
    const p = parsePrice(seg.match(/class="a-offscreen">([^<]+)</)?.[1]);
    if (p) out.price = p;
    const hi = html.match(/data-old-hires="(https:[^"]+)"/)?.[1] || html.match(/"hiRes":"(https:[^"]+)"/)?.[1];
    if (hi) out.image = hi;
  }

  out.title = out.title.slice(0, 140);
  return out;
}

export const onRequestGet = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;
  const q = new URL(request.url).searchParams;

  if (q.get("id")) {
    const id = q.get("id");
    let result = null, msg = "";
    try {
      const data = await updateData(env, async (d) => {
        const it = (d.items || []).find((x) => x.id === id);
        if (!it?.url) { msg = "Dieser Wunsch hat keinen Shop-Link."; return d; }
        result = await extract(it.url);
        const last = it.price;
        if (result.price && (last == null || (result.price > last * 0.25 && result.price < last * 4))) pushHistory(it, result.price, it.url);
        else { msg = result.blocked ? "Der Shop hat die Abfrage blockiert." : "Auf der Seite war kein Preis zu finden."; it.checked = Date.now(); }
        return d;
      }, `Preis geprüft: ${id}`);
      return json({ ...data, result, message: msg });
    } catch (e) {
      return fail("Die Preisabfrage hat nicht geklappt.", 502);
    }
  }

  const url = q.get("url") || "";
  if (!/^https:\/\//i.test(url)) return fail("Der Link muss mit https:// beginnen.");
  try {
    return json(await extract(url));
  } catch {
    return fail("Die Produktseite war nicht erreichbar.", 502);
  }
};
