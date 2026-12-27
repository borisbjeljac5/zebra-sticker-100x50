# Zebra Sticker 100×50 — Quick Print

A portable, single-file sticker designer for **100 mm × 50 mm** labels on a
**Zebra ZD220** (203 dpi). Built as a quicker alternative to gLabels for the
common case: type custom text, format it, print it — or export an exact-size PDF.

**Version 0.3.2** · Developer: Boris Bjeljac · borisbjeljac5@gmail.com

## Use it (no installation)

1. Download **`index.html`** from this repository (or copy it from a USB drive).
2. Double-click it. It opens in Firefox, Edge or Chrome.
3. Type your text, pick a template / font / border, press **Print**
   (or `Ctrl+Enter`).

That is the whole installation. The file works completely offline, needs no
administrator rights, and carries its fonts inside itself, so it looks and
prints the same on every PC. Keep it on a USB drive, on the work PC desktop,
or open it from GitHub Pages.

## One-time printer setup (Windows)

1. Open the **Zebra ZD220** printer preferences and set the label / paper size
   to **100 × 50 mm**. If it is not listed, create a custom size of exactly
   100 × 50 mm.
2. In the print dialog choose the ZD220, scale **100 % (Actual size)**,
   margins **None**, headers and footers **off**.
3. Print one test sticker. If the print is shifted, correct it once with the
   **calibration offset X / Y** in the app — it is remembered on that computer.

## Features

- **Quick text first**: the app opens with the text selected — type and print.
  `Ctrl+Enter` prints, `Ctrl+E` exports PDF, `Ctrl+B/I/U` format.
- **Templates**: quick big text, title + lines, warning header (white on
  black), name / room, date + note, checklist, two columns, blank.
- **Elements** (gLabels-style): multiple text blocks, lines, rectangles and
  ellipses; drag to move, drag the corner to resize, arrow keys to nudge,
  layers list with show/hide, duplicate, bring forward / send backward,
  rotation, exact position and size in mm.
- **Text formatting**: font picker, size in pt with *Fit box* and
  shrink-to-fit, **bold**, *italic*, underline, strikethrough, alignment,
  vertical alignment, line height, letter spacing, UPPERCASE, white-on-black.
- **Fonts**: Noto Sans, Noto Sans Condensed and Liberation Sans are embedded
  in the file (regular, bold, italic and bold-italic, including č š ž), so
  they work offline everywhere. Inter, Roboto, Open Sans, Source Sans 3,
  Ubuntu, Fira Sans, Lato, Montserrat, Work Sans, IBM Plex Sans, Atkinson
  Hyperlegible and DejaVu Sans are offered too and used when installed.
  All are open fonts.
- **Border picker**: none, solid, rounded, dashed, dotted, double line or
  thick frame, with thickness, distance from edge and corner radius.
- **Variables**: `{date}`, `{time}` and `{datetime}` are filled in at print
  time. Symbol buttons insert ☐ ☑ ✓ ⚠ ★ → and more.
- **Output**:
  - **Print** directly to the ZD220, any number of copies, one exact
    100 × 50 mm page per sticker.
  - **PDF** with a page size of exactly 100 × 50 mm (283.465 × 141.732 pt),
    at 203 dpi (printer-native) or 300 dpi.
  - **PNG** at 800 × 400 dots (203 dpi) or 300 dpi.
  - **ZPL** in the printer's own language (`^PW800 ^LL400`, graphic field),
    downloadable or copied to the clipboard, for sending with Zebra Setup
    Utilities if browser printing ever misbehaves.
  - Pure black & white output with an adjustable threshold (recommended for
    thermal printing) and X/Y calibration offset.
- **Saved designs**: autosave on the computer, named designs, and
  export/import of design files (JSON) to carry between PCs.
- **Movable, groupable blocks**: every section except the pinned Text box —
  Templates, Elements, Saved designs, Font & size, Style & alignment,
  Position & size, Sticker border and Output — can be dragged by its ⠿
  handle between the left column, the right column and the area under the
  label preview, and reordered. Dropping a block onto the centre of
  another (or using its ⊞ button) groups them into one named block that
  moves, collapses and ungroups (⊟) as a unit; dragging a block out of a
  group separates it again. Blocks collapse individually, Alt+arrow keys
  move a focused block, the arrangement is remembered on the computer,
  and Reset layout restores the original.
- **English / Slovenian** interface toggle (EN/SL button), and an **About**
  button showing the version, developer and contact email.
- Undo/redo, mm rulers, 5 mm grid and a 3 mm safe-margin guide
  (guides never print).

What you see is what prints: one drawing routine renders the preview, the
printed page, the PDF, the PNG and the ZPL, all from the same 100 × 50 mm
design.

## Portable Windows app (.exe)

The same web app is also packed as a **single click-and-run Windows
program**: `Zebra-Sticker-100x50-0.3.2-Windows-portable.exe` (about 72 MB,
the size is the embedded Chromium engine). Copy that one file to a USB
drive, double-click it on any Windows 10/11 PC — no installation, no
administrator rights, no internet. It opens in its own window with a
File / Edit / View / Help menu, an About window, proper save dialogs for
PDF/PNG/ZPL exports, and printing through the normal Windows print dialog
(choose the ZD220, 100 × 50 mm, 100 % scale, no margins).

Saved designs, block layout and settings are stored in a
`ZebraStickerData` folder created next to the .exe, so they travel on the
USB drive with the app. The .exe is unsigned, so Windows SmartScreen may
warn on first run: choose **More info → Run anyway**.

Build it yourself: `python3 build.py`, copy `index.html` to
`desktop/app/index.html`, then in `desktop/` run `npm install` and
`npm run dist:win`. The GitHub Actions workflow in
`.github/workflows/build.yml` does the same on a Windows runner and
attaches the .exe to version-tag releases.

## Hosted site

The app is hosted on Cloudflare Pages at https://zebralab.pages.dev,
auto-deployed from this repository, kept out of search engines, and
protected by a server-side PIN gate (`functions/_middleware.js`). The admin
PIN is set only as the `SITE_PIN` secret in the Cloudflare dashboard.
Optional extra users: set a `SITE_PINS` secret with a JSON object mapping
name to PIN, e.g. `{"Ana":"1234","Marko":"5678"}`. Each successful login
(time, user, browser; no IP) is logged to KV, capped at 500 entries; the
admin PIN can view counts and recent logins at `/__admin` and clear the log
there. Other users get 403 on that page. Only the admin PIN can change the
section layout: other users get Boris's synced layout in static (green,
locked) mode with no drag/resize handles, and the layout sync endpoint
rejects their writes with 403. Regular users can change their own PIN
(Change PIN button in the header, `/__pin/change`): 4–8 digits, not the
admin PIN or another user's PIN; the new PIN is stored only as a salted
SHA-256 hash in KV (`pin-overrides-v1`) and overrides `SITE_PINS` at login.
The admin PIN cannot be changed in the app, and `/__admin` has a per-user
Reset PIN button that clears the override back to the `SITE_PINS` PIN.
The synced section layout is the source of truth: admin edits sync to
the server within about a second, and every login (admin or user PIN,
any computer) applies the server layout exactly. Templates the admin
hides (right-click → Hide, or the template's 👁; Hidden (n) button on
the Templates panel lists them with Unhide) and templates whose name
ends in `.Password` (e.g. `Denis.Password`) are
admin-only: the template sync endpoint strips them from responses to
regular users and preserves them against user writes, and the client
never renders or stores them for a regular user. The portable file / desktop app (no server)
keeps full layout editing.

## Repository layout

| File | Purpose |
|---|---|
| `index.html` | The finished portable app — this is the file to copy to USB. Also served by GitHub Pages. |
| `src/template.html` | App source (HTML/CSS/JS) with a placeholder for the fonts. |
| `src/fonts.css` | Embedded open fonts as base64 `@font-face` rules (Latin + Latin Extended subsets). |
| `build.py` | Rebuilds `index.html` from `src/` (`python3 build.py`). |
| `desktop/` | Electron shell that packs the web app into the portable Windows .exe. |
| `.github/workflows/build.yml` | Builds the portable .exe on GitHub Actions and attaches it to releases. |

## Licences

App code: MIT (see `LICENSE`).
Embedded fonts: Noto Sans and Noto Sans Condensed © Google, Liberation Sans
© Red Hat — all under the SIL Open Font License 1.1.
