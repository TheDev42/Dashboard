# Dashboard

A wall-screen dashboard of live figures from the other apps on the network:

| App | Default address | Reads |
|---|---|---|
| Hire site (Inventory Control 2) | `http://192.168.1.20` | `/api/v1/dashboard` |
| Invoices | `http://192.168.1.21` | `/api/v1/dashboard` |
| Stock Management | `http://192.168.1.22` | `/api/v1/dashboard` |

It looks like Inventory Control 2 (same colours, sidebar and buttons, dark by default; *Theme* switches to light).

## Run it (Docker)

```bash
docker compose up -d --build
```

Open `http://<server>`. The layout and settings are saved in **`data/dashboard.json`** next to `docker-compose.yml`
(git-ignored, because it holds the API keys).

Each of the three apps needs rebuilding once (`docker compose up -d --build` in its folder) so it has the
`/api/v1/dashboard` address the dashboard reads.

## Using it

- **Wall screen:** open `http://<server>/?view=1` on the monitor. It starts with the sidebar hidden. **H** shows/hides
  the sidebar (or the ☰ button), **F** goes full screen. With the sidebar hidden, the buttons and the mouse pointer fade
  away after 4 idle seconds and come back when the mouse moves.
- **Updates:** every block updates together, every **1 minute** by default. Change it in *Settings → Update every*
  (10 seconds to 1 hour). *Refresh* in the top bar fetches straight away.
- **If an app goes down** its blocks keep showing the last figures they had, dimmed and marked *offline*, and its dot
  turns amber (red if it has never answered). The reason (refused, timed out, wrong key…) is on the *Connections* block,
  in the sidebar and on the Settings page.

### Editing the layout

Press **Edit layout** (top right).

- **Move** a block by dragging it. **Resize** it from its bottom-right corner. Both snap to the grid, and anything in
  the way is pushed down.
- **✎** edits a block, **⧉** duplicates it, **✕** deletes it. Double-clicking a block edits it too.
- **+ Add block** opens the same editor for a new one.
- **Save layout** keeps the changes; **Cancel** (or Esc) throws them away.

In the block editor you choose:

- **Kind:** *Big number* (one value as large as fits, plus an optional second one in small), *Several values* (one per row),
  *Bar chart*, *List* (e.g. active rentals, overdue invoices), *Clock*, *Text*, or *Connections* (is each app answering).
- **Size:** quick sizes (2×2, 4×3, 12×1…) or exact columns × rows.
- **Layout** (Big number only): name above, below or beside the number; number and name sizes (S to XL); left or centred;
  wrap long names onto more lines; and hide the start of the name up to a colon (so "In stock: 20m cable" shows as
  "20m cable"). A preview shows the block at its real size while you change these.
- **Colour:** an accent colour, or none, so the value takes red / amber / green from the data itself (e.g. overdue counts go red when above 0).
- **Data:** the table lists **every data name every app sends, with its value right now**, grouped by app. Search it, filter by
  app, and click rows to pick them. Lists are only offered for List blocks and plain values for the others.

**All data** in the sidebar shows the same table on its own page.

### Settings

- **Dashboard name**, **Update every**, **Grid columns** (default 12) and **Rows on one screen** (default 8; the row
  height is worked out so that many rows exactly fill the screen; blocks further down scroll).
- **Apps:** name, address and API key for each. *+ Add app* adds another one, as long as it serves `/api/v1/dashboard` in the
  same format (below).
- **Layout file:** download the layout to a file, or load one.

## API keys

The apps' summaries include money and customer names, so each app can require a key:

1. In each app set `API_KEY` (Inventory Control 2 and Stock Management: `docker-compose.yml`; Invoices: `.env`) to a long random string, and rebuild it.
2. Type the same key for that app on the dashboard's *Settings → Apps* (or set `HIRE_API_KEY` / `INVOICES_API_KEY` / `STOCK_API_KEY`
   in this `docker-compose.yml` before the first start).

The key is sent as an `X-API-Key` header, from the dashboard server, never the browser. It also lets the dashboard past
the app's own login: Inventory Control 2 and Stock Management's `AUTH_USER` / `AUTH_PASS`, and Invoices' `APP_PASSWORD`.
**Invoices needs a key whenever `APP_PASSWORD` is set**; the other two only need one if they have a login.

The dashboard itself can have a login too: `AUTH_USER` / `AUTH_PASS` in its `docker-compose.yml`.

## The data format

`GET /api/v1/dashboard` on each app returns:

```json
{
  "app": "inventory",
  "name": "FaderUp Hire",
  "generated_at": "2026-12-02T22:03:03.234Z",
  "metrics": [
    { "key": "rentals_active", "label": "Active rentals", "group": "Rentals", "format": "number", "value": 3 },
    { "key": "rentals_overdue", "label": "Rentals overdue back", "group": "Rentals", "format": "number", "value": 1, "tone": "critical" },
    { "key": "rentals_active_list", "label": "Active rentals", "group": "Rentals", "format": "list",
      "value": [{ "title": "JOB-0001 · Summer Fest", "sub": "Acme · 2026-11-28 → 2026-12-01", "value": "3 out", "tone": "critical" }] }
  ]
}
```

`format` is `number`, `money` (£), `percent`, `text` or `list`. `tone` (`good`, `warning`, `critical`) colours the value.
The dashboard saves blocks by `<app id>.<key>` (e.g. `hire.rentals_active`), so keys should not be renamed.

## Development

Needs Node 20+.

```bash
npm install
npm start     # http://localhost:3000, settings in ./data
```

`HIRE_URL`, `INVOICES_URL` and `STOCK_URL` set where the apps are on the first start (afterwards the Settings page is
what counts).
