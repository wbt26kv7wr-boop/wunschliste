// Gemeinsame Hilfen: Login-Cookie, GitHub-Speicher, Antworten.
// Umgebungsvariablen (Cloudflare Pages > Settings > Variables and Secrets):
//   ADMIN_PASSWORD  – dein Passwort
//   SESSION_SECRET  – langer Zufallswert zum Signieren des Login-Cookies
//   GITHUB_TOKEN    – Fine-grained Token, nur dieses Repo, "Contents: Read and write"
//   GITHUB_REPO     – z. B. wbt26kv7wr-boop/wunschliste
//   GITHUB_BRANCH   – optional, Standard "main"

const enc = new TextEncoder();
const COOKIE = "wl_session";
const DAYS = 30;

export const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });

export const fail = (msg, status = 400) => json({ error: msg }, status);

const b64url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function hmac(secret, msg) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
}

// Vergleich in konstanter Zeit über SHA-256-Hashes
export async function safeEqual(a, b) {
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const ax = new Uint8Array(x), ay = new Uint8Array(y);
  let d = 0;
  for (let i = 0; i < ax.length; i++) d |= ax[i] ^ ay[i];
  return d === 0;
}

export async function makeSession(env) {
  const exp = Date.now() + DAYS * 864e5;
  const sig = await hmac(env.SESSION_SECRET, String(exp));
  return `${COOKIE}=${exp}.${sig}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${DAYS * 86400}`;
}
export const clearSession = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

export async function isAdmin(request, env) {
  if (!env.SESSION_SECRET) return false;
  const m = (request.headers.get("cookie") || "").match(new RegExp(`${COOKIE}=(\\d+)\\.([\\w-]+)`));
  if (!m || Number(m[1]) < Date.now()) return false;
  return safeEqual(m[2], await hmac(env.SESSION_SECRET, m[1]));
}

// Schreibende Anfragen: Login nötig + eigener Header (gegen fremde Formulare)
export async function requireAdmin(request, env) {
  if (request.headers.get("x-wunschliste") !== "1") return fail("Ungültige Anfrage.", 403);
  if (!(await isAdmin(request, env))) return fail("Bitte zuerst anmelden.", 401);
  return null;
}

// ---------- GitHub als Speicher ----------
const gh = (env, path, init = {}) =>
  fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/contents/${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${env.GITHUB_TOKEN}`,
      "user-agent": "wunschliste",
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      ...(init.headers || {}),
    },
  });
const branch = (env) => env.GITHUB_BRANCH || "main";

const toB64 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromB64 = (b64) => Uint8Array.from(atob(b64.replace(/\n/g, "")), (c) => c.charCodeAt(0));

export async function readData(env) {
  const r = await gh(env, `data/items.json?ref=${branch(env)}`);
  if (r.status === 404) return { data: { title: "Wunschliste", items: [] }, sha: null };
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  const j = await r.json();
  return { data: JSON.parse(new TextDecoder().decode(fromB64(j.content))), sha: j.sha };
}

async function putFile(env, path, bytes, sha, message) {
  return gh(env, path, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message, content: toB64(bytes), sha: sha || undefined, branch: branch(env) }),
  });
}

// Liest, ändert mit fn und schreibt zurück. Bei gleichzeitiger Änderung (409) ein zweiter Versuch.
export async function updateData(env, fn, message) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data, sha } = await readData(env);
    const next = (await fn(data)) || data;
    const body = enc.encode(JSON.stringify(next, null, 2) + "\n");
    const r = await putFile(env, "data/items.json", body, sha, message);
    if (r.ok) return next;
    if (r.status !== 409 && r.status !== 422) throw new Error(`GitHub ${r.status}`);
  }
  throw new Error("Gleichzeitige Änderung, bitte erneut versuchen.");
}

export async function writeImage(env, name, bytes) {
  const r = await putFile(env, `images/${name}`, bytes, null, `Bild ${name}`);
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
}

export async function readImage(env, name) {
  return gh(env, `images/${name}?ref=${branch(env)}`, { headers: { accept: "application/vnd.github.raw" } });
}

// ---------- Kleinigkeiten ----------
export const IMG_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
export const newId = () => crypto.randomUUID().slice(0, 12);

export function parsePrice(s) {
  if (s == null) return null;
  if (typeof s === "number") return isFinite(s) && s > 0 ? Math.round(s * 100) / 100 : null;
  let t = String(s).replace(/[^\d.,]/g, "");
  if (!t) return null;
  const lc = t.lastIndexOf(","), ld = t.lastIndexOf(".");
  if (lc > ld) t = t.replace(/\./g, "").replace(",", ".");
  else if (ld > lc && lc >= 0) t = t.replace(/,/g, "");
  else if (lc === -1 && ld >= 0 && t.length - ld - 1 === 3) t = t.replace(/\./g, "");
  const n = parseFloat(t);
  return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

export function shopFromUrl(u) {
  try {
    const h = new URL(u).hostname.replace(/^www\./, "");
    const known = { amazon: "Amazon", zalando: "Zalando", otto: "Otto", ebay: "eBay", mediamarkt: "MediaMarkt", saturn: "Saturn", ikea: "IKEA", etsy: "Etsy", apple: "Apple", thalia: "Thalia", manufactum: "Manufactum", galaxus: "Galaxus", douglas: "Douglas", kleinanzeigen: "Kleinanzeigen", idealo: "idealo" };
    for (const k in known) if (h.includes(k)) return known[k];
    const p = h.split(".");
    const base = p.length > 1 ? p[p.length - 2] : p[0];
    return base.charAt(0).toUpperCase() + base.slice(1);
  } catch {
    return "";
  }
}

// Preisverlauf fortschreiben: kein Doppelpunkt mit gleichem Preis innerhalb von 20 Stunden
export function pushHistory(item, price, src) {
  const now = Date.now();
  const h = Array.isArray(item.history) ? [...item.history] : [];
  const last = h[h.length - 1];
  if (!(last && last.p === price && now - last.t < 20 * 36e5)) h.push({ t: now, p: price, src: src || "manuell" });
  item.history = h.slice(-120);
  item.price = price;
  item.checked = now;
  return item;
}
