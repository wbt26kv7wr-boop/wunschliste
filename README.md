# Wunschliste

Statische Wunschliste mit Preisverlauf auf GitHub Pages, erreichbar unter `wunschliste.marcel-rohrlack.de`.

- `index.html`: die Seite. Kacheln oder Liste, sortierbar, Filter nach Shop. Der Preisverlauf liegt unter `#tracker`.
- `data/items.json`: alle Wünsche mit Preisverlauf
- `images/`: Produktbilder

Gepflegt wird die Liste über Claude: Wünsche hinzufügen, ändern oder löschen per Chat. Eine tägliche Claude-Aufgabe trägt die aktuellen Preise ein.

## Einrichtung (einmalig)
1. **Settings → General → Danger Zone → Change visibility → Public.** GitHub Pages ist kostenlos nur für öffentliche Repos.
2. **Settings → Pages:** Source „Deploy from a branch“, Branch `main`, Ordner `/ (root)` → Save.
3. **DNS bei deinem Domain-Anbieter:** CNAME `wunschliste` → `wbt26kv7wr-boop.github.io`
4. **Settings → Pages → Custom domain:** `wunschliste.marcel-rohrlack.de` steht schon dort (Datei `CNAME`). Sobald das DNS greift, „Enforce HTTPS“ anhaken.

## Datenformat `data/items.json`
```json
{
  "title": "Marcels Wunschliste",
  "items": [{
    "id": "kurze-id", "title": "…", "url": "https://…", "shop": "Amazon", "variant": "Größe 44",
    "desc": "…", "img": "kurze-id.jpg", "prio": 1, "price": 139.99, "target": 130, "currency": "EUR",
    "added": 1797405373000, "checked": 1797405373000,
    "history": [{ "t": 1797405373000, "p": 139.99, "src": "websuche" }]
  }]
}
```
`prio`: 1 Herzenswunsch, 2 Würde mich freuen, 3 Kleinigkeit. Zeiten in Millisekunden.
