# Wunschliste

Öffentliche Wunschliste mit Login nur für dich und Preis-Tracker. Läuft auf Cloudflare Pages, die Daten liegen in diesem Repo.

- `public/index.html`: die Seite (Gäste sehen die Liste, nach dem Anmelden: Verwalten und Preis-Tracker)
- `functions/`: Server-Teil (Login, Speichern, Bilder, Produktdaten von Shop-Seiten lesen)
- `data/items.json`: alle Wünsche mit Preisverlauf
- `images/`: hochgeladene Bilder

Jede Änderung, die du auf der Seite machst, wird als Commit in `data/` oder `images/` gespeichert. Die tägliche Claude-Aufgabe schreibt die Preise ebenfalls in `data/items.json`.

## Einrichtung (einmalig, ca. 15 Minuten)

### 1. GitHub-Token anlegen
GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token
- Repository access: **Only select repositories** → `wunschliste`
- Permissions → Repository permissions → **Contents: Read and write**
- Ablaufdatum: höchstens ein Jahr. Danach einen neuen Token anlegen und in Cloudflare ersetzen.

### 2. Cloudflare-Pages-Projekt anlegen
Cloudflare-Dashboard → Workers & Pages → Create → **Pages** → Connect to Git → Repo `wunschliste`
- Framework preset: None
- Build command: leer lassen
- Build output directory: `public`

### 3. Variablen setzen
Pages-Projekt → Settings → Variables and Secrets (Production), jeweils als **Secret**:

| Name | Wert |
|---|---|
| `ADMIN_PASSWORD` | dein Passwort, lang und nirgends sonst verwendet |
| `SESSION_SECRET` | langer Zufallswert, mindestens 40 Zeichen (z. B. aus einem Passwortmanager) |
| `GITHUB_TOKEN` | der Token aus Schritt 1 |
| `GITHUB_REPO` | `wbt26kv7wr-boop/wunschliste` |

Danach unter Deployments das letzte Deployment mit **Retry deployment** neu starten, damit die Variablen greifen.

### 4. Unnötige Neu-Builds abschalten
Settings → Builds → **Build watch paths** → Exclude paths: `data/*`, `images/*`
So löst nicht jede gespeicherte Änderung einen neuen Build aus. Die Seite liest die Daten ohnehin live aus dem Repo.

### 5. Domain verbinden
Pages-Projekt → Custom domains → Set up a custom domain → `wunschliste.marcel-rohrlack.de`
- Liegt das DNS von marcel-rohrlack.de bei Cloudflare, legt Cloudflare den Eintrag selbst an.
- Liegt es woanders: dort einen **CNAME** `wunschliste` → `<projektname>.pages.dev` anlegen.
- Die Hauptdomain `marcel-rohrlack.de` selbst geht nur, wenn ihr DNS bei Cloudflare liegt.

### 6. Testen
Seite öffnen → unten **Anmelden** → Passwort → „Wunsch hinzufügen“.

## Hinweise
- **Sicherheit:** Das Passwort wird nur auf dem Server geprüft. Nach dem Anmelden hält ein signiertes Cookie die Sitzung 30 Tage. Falsche Versuche werden gebremst. Zum Abmelden auf allen Geräten `SESSION_SECRET` ändern.
- **Suchmaschinen:** Die Seite ist auf `noindex` gesetzt. Wer den Link hat, kann sie sehen, Google listet sie nicht.
- **„Daten suchen“ und „Jetzt prüfen“** lesen die Produktseite direkt. Manche Shops (oft Amazon) blockieren solche Abfragen von Servern. Dann Daten selbst eintragen. Die tägliche Claude-Aufgabe sucht die Preise zusätzlich per Websuche.
- **Kosten:** Cloudflare Pages und GitHub sind dafür kostenlos.
