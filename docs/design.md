# Anra design

Canonical visual and interaction design for Anra, the single-player Android: Netrunner phone PWA. Target device is a Pixel 8 (412x915 CSS px portrait, 915x412 landscape, DPR 2.6, touch only). This document decides; it does not offer options. Mockups that show the finished look live beside the screenshot harness (`npm run screenshots` renders the real app; the design mockups are the reference the screenshots are checked against).

The direction is the Endless Legend grammar applied to a card game: a near-black blue field, parchment text in opacity tiers, hairline geometry drawn in code, one cool accent reserved for interaction, gold for value, ember for heat. Chrome is drawn, never shipped as bitmaps; card art is the only picture on screen, and every screen must look finished when it is missing.

## 1. Concept and principles

Anra is a quiet, expensive-looking table. The art is the cards; the interface is the frame.

1. The field is dark and still: one radial gradient, a faint atmospheric wash, 4.5% grain, a vignette. Nothing patterned, no hex lattice, no scanlines.
2. Text is parchment at four opacity tiers; colour on text is a signal (gold = value, ember = heat, warning = tags), never decoration.
3. Hairlines do the work of boxes: a chamfered 1px edge, four corner ticks, a diamond-glyph divider. No box inside a box, no drop shadows on panels.
4. One cool accent (`--accent`) means "you can act on this": rims, edges, tap affordances, selection, the on-state of a segmented control. It is never a fill larger than a chip.
5. The primary action is a parchment fill with ink text; during a run it turns ember. Gold fills only the gauntlet reward button.
6. Words over pictures: zone names, phases, prompts and outcomes are written in Marcellus small caps or Inter, not iconography the player has to learn. Glyphs accompany words.
7. Card chrome must be complete without art: code-drawn backs, strip-shaped ice backs, placeholder text cards that read as cards.
8. Faction colour is a 2px stripe or a tint on an eyebrow, never a surface.
9. Every touch target is 44px; primary actions live in the bottom dock inside the thumb zone; nothing is hover-only.
10. Hierarchy is quiet: the active side at full opacity, the inactive side at .62; everything not involved in the current decision falls to .42 during a run.
11. Motion is slow and deliberate: 240ms enters, 160ms exits, 320ms travel, one 800ms hero moment per ceremony, all honouring `prefers-reduced-motion`.
12. One dismissal grammar everywhere: sheets and dialogs close with a ghost button on the left or a swipe down; the primary is on the right or full width.
13. Body text is 16px Inter; labels are 11-12px only as letter-spaced uppercase; contrast is 4.5:1 or better on every text tier used for information.
14. The canvas renders at 60fps: no per-frame PixiJS filters, `backdrop-filter` only on two static sheets, never over the board.

## 2. Tokens

This is the final `:root` for `engine/style.css`. It replaces the current block (style.css:18-128) wholesale; legacy aliases (`--crt-green-*`, `--bg-dark*`) map onto these names and are removed once no selector references them.

```css
:root{
  color-scheme:dark;
  --font-display:"Marcellus",Georgia,"Times New Roman",serif;
  --font:"Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;

  /* Field */
  --field:#0b1017; --field-2:#121b27; --field-edge:#06090d;
  --surface:#121a24; --surface-2:#182332; --surface-3:#1f2d3e;
  --glass:rgba(13,19,27,.86); --glass-2:rgba(20,29,41,.76); --sheet:rgba(12,17,24,.96); --scrim:rgba(6,9,13,.74);
  --ghost-fill:rgba(11,16,23,.62);

  /* Parchment text tiers */
  --ink:#ece6d6;
  --text:rgba(236,230,214,.92); --text-2:rgba(236,230,214,.72); --text-3:rgba(236,230,214,.56); --text-off:rgba(236,230,214,.34);

  /* Hairlines */
  --line:rgba(236,230,214,.16); --line-strong:rgba(236,230,214,.42); --line-faint:rgba(236,230,214,.09); --line-ghost:rgba(236,230,214,.05);

  /* Cool accent: interaction only */
  --accent:#8fd6e3; --accent-strong:#5cc0d4; --accent-soft:rgba(143,214,227,.14); --accent-line:rgba(143,214,227,.62); --accent-glow:rgba(143,214,227,.30);

  /* Primary action fill */
  --primary:#ece6d6; --primary-press:#f6f1e4; --on-primary:#0b1017;

  /* Gold = value; ember = heat; warning = tags/bad pub; success = legal/stealable */
  --gold:#d9b35f; --gold-bright:#f1d389; --gold-soft:rgba(217,179,95,.16); --gold-line:rgba(217,179,95,.55);
  --ember:#ef6a4f; --ember-strong:#d94e35; --ember-soft:rgba(239,106,79,.14); --ember-line:rgba(239,106,79,.6); --ember-glow:rgba(239,106,79,.34);
  --warning:#e6a24e; --warning-soft:rgba(230,162,78,.16); --warning-line:rgba(230,162,78,.6);
  --success:#8fc78a; --success-soft:rgba(143,199,138,.14); --success-line:rgba(143,199,138,.5);

  /* Sides and factions: thin tints only */
  --corp:#6e98c8; --runner:#d2905f;
  --anarch:#e8784a; --criminal:#5b8be6; --shaper:#62c15e; --hb:#a070d0; --jinteki:#c9506a; --nbn:#f0d24a; --weyland:#5fa870; --neutral:#a7a9ac;
  --corp-wash:rgba(110,152,200,.09); --runner-wash:rgba(210,144,95,.08);

  /* Geometry */
  --chamfer:10px; --chamfer-sm:6px; --chamfer-xs:4px; --r-card:4px; --r-tile:5px;

  /* Shadows */
  --shadow-contact:0 1px 2px rgba(0,0,0,.55),0 3px 8px rgba(0,0,0,.45);
  --shadow-lift:0 6px 14px rgba(0,0,0,.5),0 18px 40px rgba(0,0,0,.55);
  --shadow-sheet:0 -12px 48px rgba(0,0,0,.5);

  /* Motion */
  --t-fade:140ms; --t-press:80ms; --t-release:160ms; --t-enter:240ms; --t-exit:160ms; --t-travel:320ms; --t-hero:800ms; --stagger:35ms;
  --ease-enter:cubic-bezier(.2,.8,.2,1); --ease-exit:cubic-bezier(.4,0,1,1); --ease-travel:cubic-bezier(.3,.7,.2,1); --ease-counter:cubic-bezier(.34,1.3,.64,1);
}
body.run-active{--accent:var(--ember);--accent-strong:var(--ember-strong);--accent-soft:var(--ember-soft);--accent-line:var(--ember-line);--accent-glow:var(--ember-glow);--primary:var(--ember);--primary-press:#f4826a;--on-primary:#1a0806}
```

### Board layers (PixiJS)

Everything on the board is a child of `cardRenderer.world`, which carries the field pivot and the corp view's half turn. Its fixed layers, `cardRenderer.layers`, set the draw order from the bottom: `bg` (backdrop art), `zones` (server and run indicators, pile counts, counter glows), `cards` (every card in cascade order, glow under its card, hosted cards over the host; server labels), `fx` (effects that play over the cards; chosen-server markers), `ui` (counters, then a zoomed card). New board art goes in the layer it belongs to rather than straight on `app.stage`, so it keeps its place when `Render()` re-orders the cards. The zone art (plinths, labels, rules, slots: `Board.layer`) is the first child of `bg`; the corp zone's scroll fades are in `fx`.

### BoardPalette (PixiJS)

`BoardPalette` (cardrenderer.js:8-33) is rebuilt from the CSS tokens at startup and re-read when `body.run-active` is toggled (mechanics.js:25 on run start, phase.js:1683 on run end), so the canvas follows the ember swap. Hex equivalents, used when a value must be a number before CSS is readable:

| Key | Value | Use |
|---|---|---|
| `field` | `0x0b1017` | renderer `backgroundColor` |
| `line` | `0xece6d6` at alpha .16 | plinths, slot outlines, zone rules |
| `lineStrong` | `0xece6d6` at alpha .42 | selected server frame when not in a run |
| `available` | `0x8fd6e3` | tap-affordance rim (availability 1 and 2) |
| `select` | `0x8fd6e3` | selected card rim (availability 3) |
| `accessing` | `0x8fd6e3` | accessed card rim (availability -3) |
| `danger` | `0xef6a4f` | warning rim (availability -2), damage flash |
| `run` | `0xef6a4f` | route line, encountered-ice rim, attacked-server frame |
| `gold` | `0xd9b35f` | credit counters, agenda points, advancement badge text |
| `goldBright` | `0xf1d389` | counter numerals |
| `warning` | `0xe6a24e` | tag and bad-publicity counters |
| `success` | `0x8fc78a` | stealable/legal highlight in access |
| `text` | `0xece6d6` at .92 / .72 / .56 | zone labels and tile name strips by tier |
| `corpBack` | `0x14212f` to `0x0b131c` | corp face-down gradient |
| `runnerBack` | `0x261b16` to `0x140e0b` | runner face-down gradient |
| `surface` | `0x121a24` | text-card placeholder fill |

`CounterTint(key)` returns `gold` for credits, `text` for clicks, `warning` for tags and bad publicity, `ember` for damage and `accent` for virus/power/generic counters.

## 3. Typography

Two families, both OFL, both shipped as woff2 and precached by `scripts/build.mjs`:

- `engine/fonts/marcellus-400.woff2` (Marcellus Regular, latin subset, 14.5 KB): the display face. Wordmark, zone labels, button labels, card names on tiles, identity names, dialog titles, Pixi zone labels.
- `engine/fonts/InterVariable.woff2` (already present): body, numerals, eyebrows, prompts. Loaded with `font-feature-settings:"cv11","ss01","tnum"` so numerals are tabular everywhere.

| Role | Face | Size / weight | Tracking / case | Colour |
|---|---|---|---|---|
| Wordmark | Marcellus | 44px | .38em, upper | `--ink` |
| Display (victory, hero names) | Marcellus | 34px / 26px | .3em upper for VICTORY; .02em mixed for names | `--gold-bright` / `--ink` |
| Dialog title, sheet title | Marcellus | 22px | mixed | `--text` |
| Row title | Marcellus | 17px | mixed | `--text` |
| Button label | Marcellus | 15px | .14em, upper | `--on-primary` / `--text-2` |
| Zone label, panel label | Marcellus | 11px (12px large) | .18em, upper | `--text-3`, counts in `--text-2` |
| Score fallback numerals (status strip, more than ten points to win) | Marcellus | 16px | 0 | `--gold-bright` |
| Body | Inter | 16px / 400 | 0 | `--text-2` |
| Prompt hint, ledger key | Inter | 13-13.5px / 400 | 0 | `--text-2` / `--text-3` |
| Ledger value, chip | Inter | 13-15px / 600, tnum | 0 | `--text` |
| Eyebrow | Inter | 11px / 600 | .14em, upper | `--text-3`; tinted `--runner`/`--corp`/`--ember` when it names a side or a run |
| Tile and ice name strip | Inter | 11px / 600 | .01em, mixed | `--text` on `rgba(9,13,18,.86)` |
| Badge numerals | Inter | 12px (10px small) / 700 | 0 | `--gold-bright` (cost), `--text` (strength) |

Floor: no information text below 11px, and 11-12px only as letter-spaced uppercase or a bold numeral. Marcellus has no bold; emphasis is size and colour, never faux bold.

PixiJS text uses the same faces. The renderer calls `document.fonts.load('11px Marcellus')` and `document.fonts.load('600 11px Inter')` before creating any `PIXI.Text`, and bumps `style.styleID` on existing texts if a font arrives late (the existing webfont wait at cardrenderer.js:1764-1787 is extended rather than replaced). Zone labels are `PIXI.Text` in Marcellus 11px with `letterSpacing: 2`, fill `0xece6d6`, alpha .56; tile name strips are Inter 600 11px at resolution 2.

## 4. Ornament recipes

Paste-ready. All drawn in CSS or inline SVG; no images.

Chamfered hairline frame (two stacked clip-paths: edge then fill):

```css
.panel{position:relative;--c:var(--chamfer);--fill:var(--glass);--edge:var(--line)}
.panel::before,.panel::after{content:"";position:absolute;pointer-events:none;z-index:0}
.panel::before{inset:0;background:var(--edge);clip-path:polygon(var(--c) 0,100% 0,100% calc(100% - var(--c)),calc(100% - var(--c)) 100%,0 100%,0 var(--c))}
.panel::after{inset:1px;background:var(--fill);clip-path:polygon(calc(var(--c) - .6px) 0,100% 0,100% calc(100% - var(--c) + .6px),calc(100% - var(--c) + .6px) 100%,0 100%,0 calc(var(--c) - .6px))}
.panel>*{position:relative;z-index:1}
.panel.strong{--edge:var(--line-strong)} .panel.gold{--edge:var(--gold-line)} .panel.ember{--edge:var(--ember-line)}
.panel.blur::after{backdrop-filter:blur(10px)}   /* menu quick panel and deck stats only */
```

Corner ticks (an absolutely positioned child, inset 4px, eight gradient strokes):

```css
.ticks{position:absolute;inset:4px;pointer-events:none;z-index:2;--tk:var(--line-strong);--tl:12px;
  background:
  linear-gradient(var(--tk),var(--tk)) 0 0/var(--tl) 1px no-repeat,linear-gradient(var(--tk),var(--tk)) 0 0/1px var(--tl) no-repeat,
  linear-gradient(var(--tk),var(--tk)) 100% 0/var(--tl) 1px no-repeat,linear-gradient(var(--tk),var(--tk)) 100% 0/1px var(--tl) no-repeat,
  linear-gradient(var(--tk),var(--tk)) 0 100%/var(--tl) 1px no-repeat,linear-gradient(var(--tk),var(--tk)) 0 100%/1px var(--tl) no-repeat,
  linear-gradient(var(--tk),var(--tk)) 100% 100%/var(--tl) 1px no-repeat,linear-gradient(var(--tk),var(--tk)) 100% 100%/1px var(--tl) no-repeat}
.ticks.gold{--tk:var(--gold)} .ticks.ember{--tk:var(--ember)} .ticks.accent{--tk:var(--accent)}
```

Divider with diamond glyph (also the corp/runner board divider, drawn in Pixi with the same geometry: 1px line fading at both ends, 5px rotated square outline at the centre):

```css
.rule{display:flex;align-items:center;gap:10px;color:var(--text-3)}
.rule::before,.rule::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,transparent,var(--line) 18%,var(--line) 82%,transparent)}
.rule i{width:5px;height:5px;border:1px solid var(--line-strong);transform:rotate(45deg);flex:none}
```

Field, atmosphere, grain, vignette, washes (replace the hex lattice and the CRT remnants):

```css
.field{position:absolute;inset:0;background:radial-gradient(ellipse 110% 70% at 50% 40%,var(--field-2) 0%,var(--field) 58%,var(--field-edge) 100%)}
.atmo{position:absolute;inset:0;pointer-events:none;opacity:.5;mix-blend-mode:screen;background-size:cover;
  background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='412' height='915'><filter id='a'><feTurbulence type='fractalNoise' baseFrequency='.0018 .0032' numOctaves='2' seed='7'/><feColorMatrix values='0 0 0 0 .09  0 0 0 0 .15  0 0 0 0 .24  0 0 0 .55 0'/></filter><rect width='100%' height='100%' filter='url(%23a)'/></svg>")}
.noise{position:absolute;inset:0;pointer-events:none;opacity:.045;
  background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")}
.vignette{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse 75% 62% at 50% 46%,transparent 45%,rgba(4,7,10,.64) 100%)}
.vignette-run{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse 72% 60% at 50% 46%,transparent 48%,rgba(217,78,53,.28) 100%)}
.wash-corp{position:absolute;left:0;right:0;top:0;height:46%;background:linear-gradient(180deg,var(--corp-wash),transparent 70%)}
.wash-runner{position:absolute;left:0;right:0;bottom:0;height:46%;background:linear-gradient(0deg,var(--runner-wash),transparent 70%)}
```

The atmosphere SVG is rendered once (it is a static background-image, not a live filter) and the Pixi canvas is transparent so these DOM layers show through it.

Card rim and shadow; selected, gold, ember and dim states:

```css
.card{position:relative;border-radius:var(--r-card);overflow:hidden;background:var(--surface);box-shadow:var(--shadow-contact)}
.card::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;box-shadow:inset 0 0 0 1px rgba(236,230,214,.14),inset 0 1px 0 rgba(255,255,255,.10)}
.card.rim{box-shadow:var(--shadow-contact),0 0 0 1px var(--accent-line),0 0 14px 2px var(--accent-glow)}
.card.rim.gold{box-shadow:var(--shadow-contact),0 0 0 1px var(--gold-line),0 0 16px 2px rgba(217,179,95,.35)}
.card.rim.ember{box-shadow:var(--shadow-contact),0 0 0 1px var(--ember-line),0 0 16px 2px var(--ember-glow)}
.card.dim{opacity:.5;filter:saturate(.6);box-shadow:none}
.card.lift{box-shadow:var(--shadow-lift),inset 0 0 0 1px rgba(236,230,214,.12)}
```

In Pixi the same rim is a `Graphics` rounded rect stroked 1px in the palette colour plus the existing `glowSprite` (cardrenderer.js:630-635) tinted to the same colour at alpha .3, scaled to 1.08.

Chip (chamfered, 24px, numeral with glyph):

```css
.chip{position:relative;display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 8px 0 7px;font-size:13px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--text);--c:var(--chamfer-xs);--fill:var(--glass-2);--edge:var(--line)}
/* ::before/::after exactly as .panel; .chip.gold{color:var(--gold-bright)} .chip.ember{color:var(--ember)} .chip.warn{color:var(--warning)} .chip.tap{--edge:var(--accent-line)} .chip.tap::before{box-shadow:0 0 0 3px var(--accent-soft)} */
```

Glass panel: `.panel.blur` above. Only the menu quick panel and the deck-builder stats panel use it; they sit over static art, never over the canvas.

## 5. Components and states

Buttons. `.btn` is Marcellus 15px .14em uppercase, min-height 44px, padding 0 18px, chamfer 10px.
- Primary: `--primary` fill, `--on-primary` text; press scales .97 and brightens 8% for 80ms; in `body.run-active` it is ember.
- Ghost: hairline `--line-strong` edge, `--ghost-fill`, text `--text-2`. The text node sits above the fill layers (`isolation:isolate` on the button, pseudo-elements at `z-index:-1`). `.danger` colours edge and text ember (Jack out, Trash, Discard). `.text` is the bare variant for hairline-separated rows.
- Disabled: opacity .38, `pointer-events:none`; never a grey fill.
- Focus: `outline:2px solid var(--accent-line); outline-offset:3px` drawn outside the clipped layers.
- Icon button `.ibtn`: 44x44 hit area, 20px glyph, `--text-2`.

Chips: value readouts (`5 → 9` in gold, `+1 tag` in warning, `Break · Carmen ◎1` in `.tap` when tappable). Tappable chips are 32px tall inside sheets so the whole row is a 44px target.

Pips: click pips are 7px rotated squares, filled `--ink` when available, outline `--line` when spent; always paired with the numeral.

Tags `.tag`: 22px hairline capsule with a 5px diamond; `.ok` success (READY TO PLAY), `.warn` (TAGGED 2), `.ember` (FLATLINE RISK), `.gold` (REWARD).

Segmented control `.seg`: 36px, hairline, on-state `--accent-soft` fill with inset `--accent-line`; overflow fades at the right edge and scrolls horizontally.

Rows `.row`: 56px min (48px in the menu list), hairline-faint separators, Marcellus 17px title, Inter 12.5px `--text-3` subtitle, chevron in `--text-off`.

Ledger `.ledger`: key in `--text-2` 13.5px, dotted leader (`1px dotted var(--text-off)`), value 15px 600 tnum; hint after the value in `--text-3`, tinted success/ember when it judges. With bars: 2px `--line-faint` track, `--text-2` fill, a 1px x 8px target marker in `--text-3`.

Tiles `.tile` 78x60 (86px wide in the left column): art cropped 13px from the top of the card image (the printed title bar never shows), 18px name strip in Inter 600 11px on `rgba(9,13,18,.86)`, 2px faction stripe at the left, small badges top-right (strength) or top-left (cost); `.rim` / `.rim.ember` / `.dim` as cards. Identity tiles are 86x110 (runner) or 86x120 (corp) and crop at 150% scale, 28px in, so the portrait fills the tile.

Ice strips `.ice` 86x40: art band, 17px name strip with a type glyph (barrier, code gate, sentry) before the name, strength badge top-right. States: `.rim.ember` lifted 4px for the encountered ice, `.dim` for passed or irrelevant ice, `.back` for unrezzed (gradient strip with the word UNREZZED and a lock glyph in Marcellus 11px).

Face-down backs `.back`: corp is a cool gradient with a 6px grid hatch at 8%, an inner hairline inset 4px, a 46%-wide diamond sigil at .5, and the word CORP at 9px .3em; runner is a warm gradient with a diagonal hatch and no word. `.pile` adds two offset copies for a stack. Both are drawn with canvas 2D into a texture cached per side, size and kind (`Board.BackTexture`).

Text card `.textcard`: surface gradient, 3px faction stripe, type eyebrow, Marcellus title, Inter rules text at 11.5px when the size allows; the small 78x60 variant shows type and name only. This is what a missing NetrunnerDB image produces: sw.js answers with a 300x421 SVG text card (serif fallback for `<img>`), one pixel taller than NetrunnerDB's 300x420 art, and a board tile that sees that size draws itself as a text card (`Board.DrawTextCard`).

Badges `.badge`: 22px circle (18px small) on `rgba(9,13,18,.92)`; cost in `--gold-bright`, strength in `--text` with a hairline, advancement as an 18px rotated square with the count in gold.

## 6. Screens

### Menu (`engine/index.html`)

Hero: the selected corp identity art, 760px wide, offset so only the illustration shows, saturation .85, under a scrim that reaches `--field` by 62% of the page. Brand block at y48: eyebrow NETRUNNER · SOLO between two hairlines, ANRA wordmark, a 200px diamond rule. Quick panel at y276: `.panel.blur.strong` with ticks, header QUICK GAME with a shuffle icon button, two 106x116 portraits (3px faction stripe, hairline inset) with side eyebrows (YOU · RUNNER in `--runner`, CPU · CORP in `--corp`) and Marcellus 19px names, a VS column (1px lines, diamond, VS at 11px), then a full-width 48px parchment primary PLAY AS RUNNER (or PLAY AS CORP). Mode list at y626: five 48px rows (Custom game, Gauntlet with progress, Tutorial, Achievements with count, Settings) with 28px glyphs. Footer: version and Credits at 11px `--text-off`. Settings, Achievements and Credits open as `.panel.sheetfill` bottom sheets with a handle, a Marcellus 22px title and ghost CLOSE at the bottom left.

### Deck builder (`engine/decklauncher.html`)

52px top bar: back chevron, Marcellus 17px deck name centred, search and menu icon buttons. 180px identity hero (art at 200%, cropped 84% in, scrim) carrying the side eyebrow, Marcellus 26px identity name and a 13px one-line ability. Stats panel (`.panel.blur.strong`, ticks): DECK label with a READY TO PLAY / 3 CARDS SHORT / OVER INFLUENCE tag; four bar ledger rows (Cards n/min, Influence n/max, Icebreakers with kinds hint, Economy) with target markers; 48px primary PLAY DECK. A hairline-separated text-button row: Opponent · Random · Clear · Import. A rule header CARDS · 45, a segmented filter (All, Programs, Hardware, Resources, Events, Icebreakers, Ice, Agendas, Assets, Operations, Upgrades as the side dictates), then a 3-column grid of `.gcard` tiles (120px: 82px art crop with a 2px faction line at the top, cost badge, count chip, Marcellus 12.5px name on two lines, type eyebrow with the type in faction colour, and a 44px stepper `[−44][n/3 32][+44]`). Zero-count tiles are `.out` (art .6). Tapping the art opens the card reader. Load/save decks is a sheet listing decks as `.row`s with meta.

### Gauntlet (`engine/gauntlet.html`)

Main: the same bar, a ladder of eight corp rows (`.row` with portrait 40px, name, faction eyebrow, BEATEN tag in success or NEXT in accent), credits in a gold chip at the top right, primary NEXT MATCH. Shop: `.gcard` grid with prices as gold chips replacing the stepper, a gold-filled BUY primary (the one gold fill), SKIP ghost. Pack opening: five cards dealt face down (code backs) into a fan, each flipping on tap with a 320ms travel into the deck list; a gold reward tag on rares. Hack (deck tuning between matches): a `.gcard` grid with the stepper, and a ledger of the deck constraints above it. Lost and recap modals use the game-over dialog layout with ember ticks for a loss.

### Board (PixiJS, `engine/engine.html` plus mobile overlay)

Portrait layout (CSS px). Status strip 0-54. Corp zone: four 86px columns at x 16/114/212/310, plinths (`rgba(236,230,214,.028)`, radius 6) from y78 to 310, Marcellus 11px labels at y66 (ARCHIVES 3 · R&D 32 · HQ 5 · SERVER 1), server card 86x120 at y86, ice strips 86x40 from y214 with 8px gaps, ice closest to the runner lowest. Divider rule at y324. Runner zone: left column IDENTITY (86x110 at y354), STACK (86x56 pile at y492), HEAP (86x50 dim tile at y576); rig rows PROGRAMS / HARDWARE (with MU n/m) / RESOURCES at x114, three 78x60 tiles per row with 12px gaps, labels at y340/426/512, empty slots as 1px dashed `--line` outlines. GRIP n/m label at y628. Hand fan from y654: 104x145 cards, fan step `min(56, 300/(n-1))`, rotation step `min(5°, 24°/(n-1))`, outer cards lowered 16px; the held card lifts 26px at 1.06 with the accent rim. Dock from y809. The runner's identity, stack and heap fit between the divider and the hand; nothing overlaps.

Servers five and over: columns squeeze to 76px, then the corp zone scrolls horizontally behind a fade mask and auto-scrolls to the attacked column; five or more ice overlap by 14px. Corp view (ChangeSide) mirrors the zones with the runner's rig on top at .62 and the corp's hand fanned below; the Pixi `boardLayer` counter-rotates so labels stay upright.

Landscape (915x412): status strip stays, the corp zone takes the left 55% with ice to the right of each server card, the rig the right 45%, the hand fans along the bottom at 88x123, the dock is 48px with the prompt inline at the left. In spec px (`LandscapeSpec`): rows 40 tall on a 48 step from y10, labels in the first 100px of each zone, server card and piles 60x40, upgrades beside the server card, ice strips 64x40 on a 68 step (squeezed to fit before x503), a vertical rule at x515, runner rows from x527 (IDENTITY with stack and heap, then PROGRAMS, HARDWARE with MU, RESOURCES) of 64x40 tiles on a 70 step; the GRIP label and fan below the rows.

Both layouts add SCORED and STOLEN after the remotes (labelled with agenda points) when either has cards, and NEW SERVER in corp view. Until the status strip (#5) carries the click, credit and hand pools, they sit on the board: on the divider's right and beside the GRIP label in portrait, under the GRIP label and at the bottom right in landscape.

Highlight language. Tap-affordance = accent rim (`available`); selected = accent rim with glow (`select`); attacked or selected server = ember frame on the plinth; accessed card = accent rim; danger (trap, flatline risk, unpayable) = ember rim; stealable agenda = success rim; everything uninvolved in a run = .42. Drop targets during drag are plinths with an inset accent hairline and the label in `--text-2`.

Counters sit in the tile's top corners as badges; credits on a card are gold, virus and power counters accent, advancement an 18px gold diamond at the bottom right. Click, credit and tag pools are only in the status strip.

### Run state

`body.run-active` flips accent and primary to ember and adds `.vignette-run`. The status strip centre becomes the run strip (`Hud.RunStrip`, #13), 150 px wide at the same height: "RUN · REMOTE 2" in ember over one 7 px diamond per ice from the outermost in (hollow unrezzed, filled rezzed, .4 passed, ember-filled the one encountered, ember-rimmed the one approached), a square for the server, the step (Approach, Encounter, Subroutines, Movement, Breach, Access, Run ends), "access N" in gold at breach, and the ember jack-out glyph while jacking out is an option. For the first three runs (`runHints` pref) each step's hint ("The Corp may rez this ice") shows as a glass pill under the strip. It is always the centre's accessible label. The strip goes the moment the run ends. Ice strips the viewer can look at (rezzed, or seen by the runner) carry their subroutines' threats as 12 px chips along the top ending beside the strength badge (`Encounter.Threats`, #18): ETR, "3 net", "1 core", "tag", "T3" for a trace, "trash", "−3c", "−click", or "•" for anything else (and for a subroutine with no text); ember for end-the-run, damage and trash, gold for credits and clicks, amber for tags. A broken one fades to .35 and is struck through, and those that don't fit fold into "+N". While the runner encounters rezzed ice, `#encounter-strip` sits 6 px above the dock (in landscape it keeps to the corp's half, at most 46vw, so the rig's breakers stay clear): the ice's name in ember Marcellus with the cheapest installed breaker's strength against the ice's ("Unity 1 vs 0", "+2c to match" when it must boost), one line per subroutine (threat chip, what it does to you, "Break: 1c" in gold), and two totals: "Break all: 2c (you have 7c)" (ember when short) and "Let it fire: lose 3c, run ends". The let-it-fire total plays the unbroken subroutines in order from your credits, so "if you have 6c or less" counts the 3c the first one takes. Breaker prices are the ones each breaker's `AIImplementBreaker` states to the run calculator. Broken lines are struck through. While the game asks which subroutine to break, the lines are the choice (accent rim; a tap resolves it) and the bars over the zoomed ice are not drawn. The strip takes no other taps and shows only what the runner can see. The attacked plinth gets the ember frame and its label turns ember; all other columns, the heap, stack and hand fall to .42; the runner's identity and the breakers that match the encountered ice keep full opacity with an accent (ember) rim. A dashed 1.5px ember route (7/5 dash, 4px glow) runs from the top of the identity tile up to the divider, along it, and up the attacked column to the current ice, with a 10px diamond marker at the encountered ice; the encountered strip lifts 4px with an ember rim. The route is drawn by `engine/cardrenderer/runfx.js` (#12) as `Graphics` in the zones layer (marker, rim and ring in the fx layer), with no image, so it shows on a fresh install. It turns along the divider the layout reports (`RunFx.SetDivider`): up, along and up in portrait; across, along and across in landscape. It follows the cards' drawn bounds every frame (the zone scrolls, encountered ice is anchored off centre). It draws out from the identity over 800 ms as the run is declared, then extends 300 ms to each ice; the dash scrolls at 24px/s (static under reduced motion). The encountered ice lifts to 1.1 over 200 ms and every corp card outside the attacked server eases to .6. Breach expands a ring from the server over 400 ms. When the run ends, success fades the route, end-the-run snaps it red and retracts it, and jacking out retracts it blue, all in 320 ms. A tap finishes the running tweens, and undo clears the run state and `run-active`. The tweens run on a clock that a frame moves on at most 33 ms, so a hitch pauses them rather than skipping them.

Encounter sheet (`.panel.sheet.sheetfill` with ember ticks, height 362, never above 50% of the viewport): handle; eyebrow RUN ON HQ · ICE 1 OF 1 · ENCOUNTER with the run rail at the right (diamonds per ice, square for the server, done and current in ember); a 72x100 ice card with ember rim beside Marcellus 22px name, 12.5px meta (Sentry · Strength 1 · Rezzed) and a 13px hint sentence that states the cheapest full break and the cost of continuing unbroken; subroutine rows (ember sub glyph, 15px text, a `.chip.tap` per matching breaker reading "Break · Carmen ◎1" which resolves that validOption directly; broken rows strike through); footer JACK OUT (ghost danger, left) and CONTINUE (ember primary, right, flex 1.6). The approach state is the same sheet with the rail advanced and the rows replaced by "Rezzed · no subroutines yet" or "Unrezzed · the corp may rez"; the hint names the rez cost when known.

Access sheet: same shell, gold ticks; the accessed card at 72x100 (full card reader on tap), title, type and eyebrow ACCESS 1 OF 2 · R&D; primary STEAL · +2 POINTS (gold-bright text on parchment) or TRASH · ◎3 as the validOptions dictate, hint "Stealing wins the game at 7"; LEAVE IT ghost; NEXT ghost when more accesses follow.

### HUD

Status strip (54px, `linear-gradient(rgba(11,16,23,.97),.86)`, hairline bottom): left side corp, right side runner (row-reversed), each with a 32px portrait (2px faction stripe), Marcellus 11px name, gold credits with the credit glyph, click pips and numeral; the inactive side at .62. Centre 112px (#19): the agenda race, one 4px pip per point to `AgendaPointsToWin()` on each side of the 12px agenda glyph (hollow `--text-3` rim, filled `--gold-bright` with a soft glow), the corp's filling from the left and the runner's from the right towards the glyph; points that just landed pulse in from 2.6x over 700 ms (a fade under reduced motion), and more than ten fall back to "4/12". Under it the phase line in Inter 10.5px .12em: "TURN 6 · RUNNER" (`--text-2` on the viewer's turn, `--text-3` on the opponent's; the round counts each corp turn start, `turnNumber`, and undo and resume restore it), RUN · HQ in ember during a run, MULLIGAN, GAME OVER, and "DISCARD 2 · 7/5" in `--warning` through a side's discard phase, counting down. The phase line also carries a one-line ticker of the last opponent action ("Corp installed ice on R&D") for 4s with a 220ms crossfade; tapping the centre (112x54, the accessible label reads both scores and the turn) opens the log sheet, which leads with a sticky head: the turn as an eyebrow, then CORP 2/7 and RUNNER 4/7 in Marcellus with each scored or stolen agenda as a row (22px art, title, points in gold). Each portrait carries the hand count ("5/5", Inter 8.5px on a dark band along its foot), `--warning` and the name replaced by "OVER BY 2" while the hand is over its maximum. Tags, bad publicity and core damage appear only when relevant, as `.chip.warn` / `.chip` beside the credits, so the strip stays empty in the common case. The tappable credits and tag chip keep a 44px hit area. The strip follows game events within a frame as well as each Render.

Dock (bottom, padding 8/16/20, same gradient upward, hairline top, z 20): prompt row 22px with the context eyebrow (SURE GAMBLE · EVENT · COST 5, or the instruction text when no card is held) and either a hint ("3 clicks left · tap to play · drag up to install") or an outcome chip ("◎ 5 → 9" in gold, "+1 tag" in warning); action row 48px: `[menu 44][PRIMARY flex 1.6][GHOST flex 1]`. The auto-continue timer is a 2px gold line along the dock's top edge; auto-continue is a diamond toggle at the right of the prompt row. The old `#timerbar` and floating auto-continue button are relocated into the dock. In the corp's turn the primary is disabled at .38 and the prompt reads CORP IS THINKING with a 3-dot ember pulse.

Undo (pause menu) lists the turns each state starts with what that side did in it: "Turn 4 · Corp — installed 2, scored 1" (up to three of installed, played, ran, advanced, rezzed, scored, stole, counted from the event bus by who acted), and "Start of game" for the mulligan.

History / log: a `.panel.sheet` list of entries (32px thumbnail, Inter 13px text, time eyebrow), newest at the bottom, opened from the status-strip centre; the inline strip (#history-wrapper) is removed from the board layouts, which measure only `#status` and `#dock`.

Choice dialog (`#modal`): a `.panel.strong` centred with ticks, Marcellus 22px question, the asking card as a 72x100 thumbnail when `currentPhase.context` has one, options as `.row`s with a chip for the cost (credit, click or card icon) and a chevron; cancel is a ghost at the bottom left. Single-option prompts never open a dialog; they go to the dock primary.

Pause / menu sheet: handle, Marcellus 22px PAUSED, rows Resume, Deck info, Settings (speed, sound, narration, card art), Concede (danger text), Main menu.

Deck info sheet: identity hero 120px, ledger (cards left, hand size, agenda points, credits, clicks per turn), a `.gcard` grid without steppers.

Game over: a 1s hold after the last effect, then scrim (`--scrim`) and the results panel (`Hud.BuildResults`, #20) between the status strip and the dock, which keeps the menu: `.panel.strong` at inset 24 with gold ticks (ember for a loss), 120px art strip of the winner's identity fading into the sheet, eyebrow rule GAME OVER · TURN 12, VICTORY / DEFEAT in Marcellus 34px (.3em; gold-bright for a win, `--text` for a loss), a 15px reason that says what happened ("Out-scored 7–4", "Stole out 7–4", "Scored out 7–4", "Flatlined by Neural Katana", "Flatlined the Runner with …", "R&D ran dry"), both identities (24px portraits, "vs", the winner's name in the verdict's tone), and while hints are on (`showHints`) a 12.5px "What happened" line keyed to the ending: a flatline names the ice, the damage, its type and the grip it hit, with net, meat (clear tags) and core advice; a runner out-scored hears where the corp scored, or that it ran too little; a corp out-scored hears where the runner stole; R&D running dry; wins point to the Gauntlet. Each line carries the glossary term it explains (`data-term`, for #55). Then the ledger at 30px rows: agenda points (you · them) with each scored and stolen agenda as a 26px art chip (gold rim yours, ember theirs, points badge), turns, runs with "N successful", cards accessed, damage taken (dealt, for the corp) with "1 net · 2 meat", credits earned, ice rezzed, duration. In the gauntlet a GAUNTLET rule follows with this match's credit rows (Victory +5¢, each agenda stolen +¢, scored −¢ in ember, the floor when it applies), the match's total and "Score so far" (or "Final score" after a loss), and the formula in 11.5px `--text-3` ("5 stolen − 3 scored + 30¢ ÷ 10 (3) = 5"); `GauntletMatchLedger` and `GauntletScore` (utility.js) are what Continue and the recap count with, and the recap and lost summaries show the same formula. The actions (PLAY AGAIN primary and EDIT DECK, or CONTINUE GAUNTLET; ids without spaces, `#footerbutton-play-again`) stay pinned to the sheet's foot while the rest scrolls. A 44px eye button at the top corner lifts the sheet off the board so it can be read and held cards zoom; a RESULTS pill under the status strip brings it back. Landscape: no art, the verdict, reason and actions in the left column and the ledgers scrolling in the right. The numbers come from `MatchStats` (mobile/matchstats.js), fed by the event bus and trimmed on undo, and each game appends one entry to localStorage `chiriboga-matches` (last 200; the prefix is what export and import carry).

Card reader (`mobile/reader.js`): full-screen scrim, the card at 300x418 (hi-res fetched on demand), under it the title in Marcellus 22px, type eyebrow, and in access mode the same button set as the access sheet. Swipe down or ghost CLOSE dismisses.

Loading: field, atmosphere, the wordmark at .56, a 2px gold progress line 200px wide with the diamond marker travelling it, LOADING CARDS · 142 / 300 eyebrow. Update toast (`#update-toast`, z 100001): a `.panel.xs.solid` at the top inset 12 with ticks, "Update ready" in Marcellus 15px, RELOAD text button in accent, dismiss by swipe up.

## 7. Motion and feedback

- Press: 80ms scale .97 and +8% brightness; release 160ms. Haptic `tap` (10ms) on every press, `confirm` on primaries.
- Enter: 240ms `--ease-enter`, fade and 8px rise; sheets slide from the bottom 240ms; dialogs fade 240ms with a 1.02 to 1 settle. Exit 160ms `--ease-exit`. Lists stagger 35ms per row up to six rows.
- Card travel (draw, install, trash, score, steal): 250-400ms by distance (short hops such as a held card lifting 120-180ms), quartic decelerate with no overshoot, time-based from wherever the card is when its destination changes, so a card never jumps; Fast game speed halves it. `MoveCardTriggers` (utility.js) tags each move through `CardRenderer.TagTravel`: a draw arcs above the straight line (30% of the trip, at most 80 board units) and flips at the top of the arc; an install lifts to 1.03 and settles; a discard tumbles ±0.2 rad. Cards leaving the same pile in one step (opening deal, Draw, a mulligan's return, ShuffleInto) stagger 90ms, each with its own deal swish pitched 0.85-1.05 up the hand, and the step after waits for them through a Feel hold. A frame moves a trip on 50 ms at most, so a hitch pauses travel rather than skipping it. Flips are 200ms on scaleX. Reduced motion: no travel, the card fades in where it lands.
- Counters: numerals count toward the new value over 240ms with `--ease-counter`; gold flash on credit gain, ember flash on loss; the existing credit particles stay but tinted to the palette.
- Drag (#16, `engine/cardrenderer/dragfx.js`). Hover is absent. A press on a card you can drag lifts it 40 board units and to 1.05 over 140 ms (overshoot), tilts it up to 3° toward the finger, parts its neighbours in the hand by 12 units and grows a baked contact shadow under it; a touch hold that becomes hold-to-zoom (the long-press pref, 200 ms by default) sets it down again. The drag starts past the tap tolerance (32 px by default). The card chases the finger with a 0.25 lerp per 60 Hz frame and leans into its horizontal speed (0.015 rad per unit a frame, at most 0.3 rad, damped 0.8 a frame). While it is dragged, a select-tinted wash fades up over 90 units above the line a release plays from (`pixi_playY`), brighter once the card is past it. Over a place the card can go, the board lays itself out as if it were there: the column grows or the rig row parts, and a dashed select outline (7 on, 5 off, 10% fill) sits exactly where the card will land. `DragFx` pushes the card into the target array for one Render, and `BoardPlacer.put` hands back its slot instead of moving it. The nearest valid host rises 8 units. A glass chip above the card reads the drop's cost ("−1 click · −4 credits → 5 left", ember when short), and the clicks it would spend dim to .3 in the status strip. A drop that goes through flies into the outline in 200 ms and wobbles (juice 0.2); one that can't go rubber-bands home in 200 ms with an overshoot and a 15 ms buzz. Reduced motion: no lift, lean or chase.
- Hero moments are the only 800ms animations: run start (route draws from the identity outward, ember vignette fades in), agenda scored or stolen (card lifts 40px, gold rim, score numerals count up), game over (hold, scrim, panel).
- Damage: 120ms ember flash on the whole field at .18 and a 6px horizontal shake, haptic `damage`; flatline adds a 600ms fade to black before the results panel.
- `prefers-reduced-motion`: all durations become 0 except opacity fades capped at 120ms; the route dash and timer line are static; shakes are removed.
- Sounds stay WebAudio-synthesised (feedback.js) and are renamed by moment: tap, confirm, deal, credit, run, encounter, break, success, score, damage, win, lose, rez.

## 8. Moments

Each moment is one call to a `mobile/board-fx.js` bus (`Moment(type, payload)`) through `PlayFeedback` (utility.js:1481), so sound, haptic, HUD ticker and board effect happen together and respect hidden information (`GetTitle(card, true)`).

| Moment | Hook | Effect |
|---|---|---|
| Turn start | `AnnounceTurn` utility.js:1461-1474 | phase line crossfades to YOUR TURN / CORP TURN; a 1px parchment line sweeps the dock top; no banner over the board |
| Opponent action | `Log` utility.js:637-653, `finishResolve` mechanics.js:883-892 | ticker line for 4s; opponent card callout as a 72x100 lift at the status-strip centre for 900ms |
| Run start | `MakeRun` mechanics.js:23-30 | run-active, route draws 800ms, vignette-run fades, sound `run` |
| Approach / encounter | phase.js:75-122 | rail advances, strip lifts, sheet content swaps 160ms |
| Rez | mechanics.js:364-366 | strip-back flips to art 200ms, sound `rez`, ticker "Corp rezzed Tithe" |
| Break | mechanics.js:917-933 | row strikes through, chip collapses, credit counter counts down; particles tinted ember |
| Subroutine fires | phase.js:1398-1407 | row flashes ember 120ms; damage moment if applicable |
| Access | phase.js:1528-1546 | access sheet; card flips face up 200ms |
| Score / steal | mechanics.js:1640-1712 | agenda moment (Board moments): lift and flare, arc to the score area, landing wobble and +N, art strip; sound `score` for your points, `conceded` for theirs; ticker |
| Damage | mechanics.js:1026-1062 | flash, shake, haptic; grip cards tumble to the heap 320ms |
| Tag / bad publicity | mechanics.js:1441-1471 | warning chip appears in the strip with a 240ms rise |
| Run end | phase.js:1668-1690, mechanics.js:1569-1630 | route retracts 320ms, opacities restore, sound `success` or none |
| Win / lose | `PlayerWin` utility.js:1491-1575 | hold 1s, results panel |

## 9. Implementation map

File ownership is exact; a workstream edits only the files listed for it. Engine files are CRLF; keep them that way. Element ids `#menubar #header #footer #modal #history-wrapper #loading #turnphase #footerbutton-n #timerbar` are load-bearing and keep their ids.

| Change | File and hook |
|---|---|
| Tokens, legacy aliases removed, `body.run-active` swap, reduced-motion block | `engine/style.css` :root 18-128, 1865-1873 |
| Marcellus font-face, precache | `engine/style.css` 8; `engine/fonts/marcellus-400.woff2`; `scripts/build.mjs` precache list 61-81, 109 |
| Component CSS (`.panel .ticks .rule .btn .ibtn .chip .pips .tag .seg .row .ledger .bar .badge .sheet .subrow .gcard .tile .ice .back .textcard`) | `engine/style.css` new section after :root; `engine/menu.css` and `engine/decks.css` import the same classes |
| Field layers in the DOM behind the canvas | `engine/engine.html` body markup (field, atmo, washes, noise, vignette divs before the Pixi container); `mobile/mobile.css` |
| Menu | `engine/index.html`, `engine/menu.css` |
| Deck builder | `engine/decklauncher.html` (`.deck-stats` 2212, `.deck-heading` 2319, `.deck-actions` 2321, load-deck rows 1558-1564), `engine/decks.css` |
| Gauntlet main, shop, pack, hack, recap modals | `engine/gauntlet.html` (`.decklist-*` 1477-1494, `.shop-summary` 1673-1966, `.deck-stats` 2423-2461, `.deck-category*` 2606-2626); gauntlet modal CSS in `engine/style.css` 1625-1769; `engine/utility.js` 1100-1460 (recap/lost modals) |
| BoardPalette from tokens, re-read on run toggle | `engine/cardrenderer/cardrenderer.js` 8-33; `engine/mechanics.js` 25; `engine/phase.js` 1683 |
| Transparent renderer, field shows through | `mobile/mobile.js` 45-64 (PIXI.Application options), `engine/init.js` application creation |
| Pixi `boardLayer` (plinths, labels, divider, route, slots) at stage index 0, counter-rotated in corp view | new `engine/cardrenderer/board.js` loaded after cardrenderer.js; geometry from `engine/portrait.js` 162-233 and `engine/init.js` 1140-1357; ChangeSide rotation |
| Zone headers removed, labels drawn by boardLayer | `engine/init.js` 1140-1357 server/zone geometry; `engine/portrait.js` 125-138 block heights |
| Tiles and ice strips (crop, name strip, badges, type glyph) | `engine/cardrenderer/cardrenderer.js` Card sprite creation 808-1310, scale curve 1270-1287, strength/cost offsets |
| Code-drawn backs and text-card placeholder (Graphics + Text, cached RenderTexture) | `engine/cardrenderer/cardrenderer.js` showFace 811-814, texture load fallback; `mobile/sw.js` 151-343 SVG placeholder (serif fallback kept for `<img>`) |
| Rim and glow language, availability mapping | `engine/cardrenderer/cardrenderer.js` glowSprite 630-635, UpdateGlow 639-723, iceGlow 1658-1703, serverSelector 1722-1731 and 1844-1884, drop targets 1705-1720; `engine/command.js` GetAvailability 102-212 |
| Hand fan metrics, held-card lift, drag thresholds | `engine/init.js` FanHand 539-563, drag 2479/2511; `engine/portrait.js` pixi_playY 263, handZone/peekZone/counterRow 57-59 |
| Counters as badges, pools removed from the board | `engine/cardrenderer/cardrenderer.js` 165-320; `engine/init.js` 1459-1530, UpdateCounters 2181-2210 |
| Time-based card travel and flips | `engine/cardrenderer/cardrenderer.js` tick (`travel`), `CardRenderer.TagTravel`; tags in `MoveCardTriggers` (`engine/utility.js`) |
| Status strip (replaces #header content and the counter rows) | `engine/engine.html` 531-548; `engine/phase.js` header 1979-1990; `engine/init.js` 770-783, 1114-1137; `engine/portrait.js` 43-55 measurement |
| Dock (replaces #footer, hosts #timerbar and auto-continue) | `engine/command.js` EnumeratePhase 573-718 (buttons 668-707, auto-continue 697-701), footer text 685-713, 852-883; `engine/init.js` ExecuteChosen text 2050-2119; `engine/cardrenderer/cardrenderer.js` auto-continue timer 1978 |
| Choice dialog | `engine/command.js` MakeChoice 749-1041 (modal 1007-1041) |
| Encounter and access sheets | new `mobile/run-sheet.js`; data from `engine/phase.js` 75-122, 437-487, 1398-1407, 1495-1546; subroutine choices `engine/cardrenderer/cardrenderer.js` 2346-2399 (Pixi bars removed); `ChoicesTriggerableAbilities` for break-cost hints |
| Log sheet and ticker | `engine/phase.js` history 1831-1935 (tooltip DOM kept for `AddHistoryBreakIfRequired` 1904-1911 and Score mechanics.js:1663) |
| Pause, deck info, settings sheets | `engine/engine.html` settings markup 607-614; `engine/init.js` speed presets 2580-2634 |
| Game over results panel | `engine/utility.js` PlayerWin 1493-1859 (watermark 1565-1568, buttons 1589-1845) |
| Card reader and access mode | `mobile/reader.js` 190-225 ShowCardReader; `engine/cardrenderer/cardrenderer.js` OnClick 1453-1517 |
| Loading, update toast | `engine/engine.html` 551-552; `engine/cardrenderer/cardrenderer.js` 1762-1787; `mobile/mobile.js` toast |
| Moments bus, haptics, sounds | new `mobile/board-fx.js`; `engine/utility.js` PlayFeedback 1481-1484; `mobile/feedback.js` 99-200; call sites in section 8 |
| Pacing split (opponent pause, post-action delay, moment hold) | `engine/command.js` ResolveChoice 42-97 (timer 90-93); `engine/init.js` Main 2010-2048 |
| Screenshot verification | `scripts/screenshots.mjs` |

### Workstreams

1. Shared tokens and components. Files: `engine/style.css`, `engine/fonts/marcellus-400.woff2`, `scripts/build.mjs`. Lands first; everything else consumes it. Effort: 1 day.
2. Menu. Files: `engine/index.html`, `engine/menu.css`. Effort: 1 day.
3. Deck builder and gauntlet. Files: `engine/decklauncher.html`, `engine/decks.css`, `engine/gauntlet.html`, `engine/utility.js` 1100-1460 only. Effort: 3 days.
4. Board renderer. Files: `engine/cardrenderer/cardrenderer.js`, new `engine/cardrenderer/board.js`, `engine/portrait.js`, `engine/init.js` (geometry, FanHand, counters, application options), `mobile/mobile.js` 45-64, `mobile/sw.js` placeholder. Effort: 5 days.
5. HUD and dialogs. Files: `engine/engine.html`, `mobile/mobile.css`, `engine/command.js`, `engine/phase.js` (header, history), `engine/utility.js` PlayerWin, new `mobile/run-sheet.js`, `mobile/reader.js`. Effort: 4 days.
6. Moments and feedback. Files: new `mobile/board-fx.js`, `mobile/feedback.js`, the call-site lines in `engine/mechanics.js`, `engine/phase.js` and `engine/utility.js` listed in section 8, `engine/command.js` 42-97 pacing. Effort: 2 days.

Workstreams 2, 3 and 4 start in parallel once 1 has landed; 5 depends on 4's status-strip geometry hook (the HUD heights `ApplyPortraitLayout` reads); 6 depends on 5's sheets.

## 10. Judge concerns, resolved

- Cyan accent used as a fill (amplitude): primaries are parchment; cyan is restricted to rims, edges, tap affordances, selection and the segmented on-state.
- Hex lattice reads as sci-fi (amplitude, editorial): removed; the field is gradient, atmosphere, grain, vignette and two side washes.
- Status strip crowded at 412px (amplitude, cinematic): names at Marcellus 11px with .05em tracking inside 120px, the centre is 112px and the phase line is a single short phrase ("Turn 6 · Runner"); hand state rides on the portrait and the name, not as a chip.
- Zone headers duplicate the identities (amplitude): headers removed; the status strip carries both identities; zones are labels and plinths.
- Ice unreadable at tile size (cinematic, nullsignal): 86x40 strips with name, strength badge and a type glyph; unrezzed ice is a strip-back with the word UNREZZED.
- Run state hard to follow (cinematic, editorial): a route line from identity to the current ice, a marker diamond, the attacked column framed, everything else at .42, a docked encounter sheet with the rail and break chips.
- Hand overlapping the rig (amplitude, nullsignal): the runner's left column and rig rows end at y586, the grip label sits at y628 and the fan starts at y654; the held card lifts only 26px.
- Face-down and missing art looked unfinished (all): code-drawn backs with sigil and hatch, strip backs, text-card placeholders in Pixi and sw.js.
- Ghost buttons too faint (editorial): text at `--text-2` above the fill layers, edge at `--line-strong`; .38 is strictly disabled.
- Tags and bad publicity coloured like damage (nullsignal): a warning token and glyph; ember is reserved for runs, damage and traps.
- Deck builder rows too dense (editorial, nullsignal): 120px art-crop tiles with a 44px stepper, three per row.
- Blur over the canvas costs frames (cinematic): backdrop-filter only on the menu quick panel and the deck stats panel.
- Per-frame Pixi filters (cinematic): none; rims are Graphics strokes and tinted sprites; the route animates a dash offset only.
- Game over as a watermark (all): a results panel with reason, best moment, ledger and three actions after a 1s hold.
- Labels below 11px (amplitude): the 11px floor applies to every label and eyebrow; the 9px CORP word on backs and the 10.5px phase line are decorative or paired with a larger element and carry no sole information.

## 11. Verification

`npm run screenshots` must show, at 412x915 and 915x412:

- Menu: the hero art fully under the scrim where the panel and list sit, no card text visible through the glass; the quick panel and the mode list do not overlap; PLAY AS RUNNER is parchment.
- Deck builder: the stats panel with ticks and four bars, PLAY DECK parchment, the text-button row on one line, three `.gcard` tiles per row with 44px steppers.
- Gauntlet: the ladder rows, the gold BUY primary in the shop and nowhere else.
- Board: status strip with both portraits, names unclipped, score centred; four corp columns with labels and plinths; ice strips with glyph and strength; a corp back with sigil; a runner back on the stack; a text card placeholder for a card whose art is blocked (run the harness once with image requests aborted); the fan with the held card lifted; no element of the rig under the hand; the dock with prompt row and three actions.
- Run: `body.run-active` with ember primary, the attacked column framed, other columns at .42, the route and marker, the encounter sheet no taller than 457px with two subroutine rows and chips, JACK OUT ghost danger, CONTINUE ember.
- Dialog: the results panel with gold ticks, VICTORY in gold, the ledger with leaders, PLAY AGAIN parchment and two readable ghosts.
- Reduced motion: the same screens with `prefers-reduced-motion: reduce` show no dash animation and no timer travel.
- Performance: Pixi stats at 60fps on a Pixel 8 during a run with the sheet open; no `backdrop-filter` element intersects the canvas.

## 12. Foundation notes

What workstream 1 landed in `engine/style.css` (CRLF), `engine/fonts/` and `scripts/build.mjs`. The other workstreams use these names; they do not invent their own.

### Fonts

`engine/fonts/marcellus-400.woff2` (`@font-face "Marcellus"`, 400, `font-display: swap`; licence appended to `engine/fonts/OFL.txt`) and `engine/fonts/InterVariable.woff2`. `body` is Inter 16px with `font-feature-settings: "cv11", "ss01", "tnum"`. Both files are precached by the build's directory walk; nothing to add. Every Marcellus class carries `font-synthesis: none` so there is no faux bold; set it on any new Marcellus selector too. The Credits panel still credits only Inter; workstream 2 adds Marcellus (Astigmatic, OFL) when it restyles the menu.

### Tokens

`:root` is §2 verbatim, followed by `body.run-active` and the reduced-motion block (`--t-*` become 0 except `--t-fade: 120ms`; keyframe animations are cut to 0.01ms). The PWA `theme_color`/`background_color` (`scripts/build.mjs` HEAD_INJECT, `mobile/manifest.webmanifest`, `mobile/setup.html`) are `#0b1017` (`--field`).

Fonts: `--font-display --font`. Field: `--field --field-2 --field-edge --surface --surface-2 --surface-3 --glass --glass-2 --sheet --scrim --ghost-fill`. Text: `--ink --text --text-2 --text-3 --text-off`. Hairlines: `--line --line-strong --line-faint --line-ghost`. Accent: `--accent --accent-strong --accent-soft --accent-line --accent-glow`. Primary: `--primary --primary-press --on-primary`. Gold: `--gold --gold-bright --gold-soft --gold-line`. Ember: `--ember --ember-strong --ember-soft --ember-line --ember-glow`. Warning: `--warning --warning-soft --warning-line`. Success: `--success --success-soft --success-line`. Sides and factions: `--corp --runner --anarch --criminal --shaper --hb --jinteki --nbn --weyland --neutral --corp-wash --runner-wash`. Geometry: `--chamfer --chamfer-sm --chamfer-xs --r-card --r-tile`. Shadows: `--shadow-contact --shadow-lift --shadow-sheet`. Motion: `--t-fade --t-press --t-release --t-enter --t-exit --t-travel --t-hero --stagger --ease-enter --ease-exit --ease-travel --ease-counter`.

Legacy aliases, kept in a marked block only because `mobile.css` and `mobile/setup.html` still reference them; each workstream drops its references and the block goes with the last one: `--bg --bg-raised --surface-4 --text-muted --text-faint --on-accent --danger --danger-soft --danger-line --radius-sm --radius --radius-lg --radius-xl --radius-pill --shadow-sm --shadow --shadow-lg --ease --ease-spring --fast --med --slow`. Every other `--crt-*`, `--bg-dark*`, `--border-*`, `--glow-*`, `--text-*-light/info/flavor`, `--corp-blue/cyan`, `--runner-red`, `--modal-*`, `--green-*`, `--white*` alias is gone; `style.css` itself references only the new names.

### Glyphs

CSS mask tokens on `:root`, 16px grid, 1.5px stroke, drawn from `docs/mockups/_glyphs.html`: `--icon-credit --icon-click --icon-mu --icon-tag --icon-agenda --icon-hand --icon-cards --icon-damage --icon-sub --icon-barrier --icon-codegate --icon-sentry --icon-menu --icon-log --icon-close --icon-chev --icon-chevl --icon-chevd --icon-run --icon-jack --icon-lock --icon-search --icon-shuffle --icon-sliders --icon-ladder --icon-book --icon-medal --icon-gear --icon-plus --icon-minus --icon-check --icon-eye --icon-pack --icon-trash --icon-swap --icon-link --icon-deck --icon-expand --icon-bug`; `--icon-chevron` aliases `--icon-chev` for the existing HUD selectors. Use them as `<i class="glyph" style="--icon:var(--icon-credit)"></i>` (`.glyph` is `1em`, `currentColor`; `.s .m .l .xl` = 12/14/18/22px) or on a `::before` with `mask: var(--icon-x) center / contain no-repeat`. `.g` sizes an inline `<svg><use href="#g-…">` from the mockup sprite the same way. `menu.css` and `decks.css` use these; `decks.css` adds only `--icon-chevron-down` and `--icon-back` for the gauntlet dialogs.

### Board renderer

What workstream 4 landed. `engine/portrait.js` holds both layouts (`ApplyPortraitLayout`, `ApplyLandscapeLayout`), which `Render()` in `engine/init.js` picks by window shape; the old desktop field layout is gone. Layouts work in spec px (the mockup's CSS px at 412 wide) and convert through `fieldZoom = Board.U / fit`, where `Board.U` = 150/86 field units per spec px. `BoardPlacer` positions cards, undoes the corp view's half turn and keeps draw order; `MeasureHud` and `FitField` are shared. Every server, and the corp's new-remote slot, gets a rectangle (`xStart xEnd yStart yEnd`) that `MouseIsOverServer` tests.

Each placed card gets a form (`renderer.form`, cleared at the top of `RenderCard`): `kind` `tile`, `ice`, `pile` or `card`, width `w`, height `h`, art `zoom` and `top` offset (spec px at 86 wide, scaled by the layout), and `back`, `stripe`, `count`, `dim`, `hidden`. A `card` form is a full card at `w` spec px; the others take the tile path (`Card.ApplyTile`): the card draws itself once into its own canvas with `Board.DrawTile` and redraws only when face, image, strength, count, counters or fonts change, so a quiet board does no canvas work. Backs and rims (`Board.RimTexture`: contact shadow, and a white rim tinted by the glow when lit) are shared per size. Canvas art is drawn at `Board.RES` (3) pixels per spec px.

`engine/cardrenderer/board.js` draws the zone art (`Plinth`, `Slot`, `Rule`/`Divider`, `Label` from a pool) between `Board.Begin` and `Board.End` on every Render, and owns the corp zone's horizontal scroll in portrait (`ScrollZone`, `ScrollBy`; a pan is not a tap, see `Board.ScrollConsumed`). Labels wait for Marcellus and Inter to load and then redraw in place.

### HUD

What workstream 5 landed. `engine/hud.js` owns the status strip and dock; `engine/engine.html` holds their markup and `engine/style.css` (HUD section) their look.

- `#status` (status strip) is rebuilt by `Hud.Update()` at the end of every `Render()` and whenever `#footer` changes, touching the DOM only where a value changed. Credits and the tag chip are controls: they run `ExecuteChosen("gain")` / `("remove")` when `GetAvailability` of the matching board counter allows it, which is what tapping the old Pixi pools did. The pools themselves (`countersUI` credits, clicks, hand size, MU, tags, bad publicity, core damage) are parked off screen in `Render()`; MU and hand size read from the rig and grip labels. The phase line is coarse state (YOUR TURN, CORP TURN, RUN · SERVER, MULLIGAN, GAME OVER); the opponent-action ticker and turn count are #19's.
- `#dock` wraps `#header` (prompt row; phase.js writes the phase title through `Iconify`) and the action row (`#menubar` with the menu button, then `#footer`). command.js and init.js still write plain buttons into `#footer`; `Hud.DressFooter` (a MutationObserver) turns them into `.btn` primary/ghost, marks Jack out as danger, puts the primary first with CSS `order` (never by moving nodes, which would retrigger it), rewords "Thinking" as "Corp is thinking", and moves the auto-continue toggle (`.autocontinue.on` diamond) and `#timerbar` into the dock frame.
- Sheets: `#menu` (Paused: Resume, Deck info, Undo, Rules, Full screen, debug log, Main menu, then the existing toggles) and `#help-modal` are bottom sheets at z 40 over the HUD; the choice dialog `#modal` gets a heading from `Hud.ChoiceHead()` (the instruction, else the phase title, with the asking card's thumbnail). Stacking, back and focus: see Dialogs.
- Game over: `PlayerWin` calls `Hud.ShowResults(winner, reason)`, a scrim and results panel after a 1s hold; the game-over phase's footer buttons are mirrored into the panel (the dock's copy is hidden). The match ledger is #20's.
- Still to come: the encounter and access sheets (§6 Run state), the deck info sheet's identity hero, ledger and card grid, and the dock's held-card context and outcome chip (#16).

### Prefs and Settings

`mobile/prefs.js` (#38) keeps every Anra setting in one versioned key, `anra.prefs` = {v, values}. It loads first and synchronously. Older keys (`anra-feedback`, `anra.motion`, `anra.dialogPosition`, `anra.confirmLeave`, `anra.soundAsked`) are folded in and removed whenever they appear, including from a restored old backup. `chiriboga-settings` still holds game speed, debug, hi-res art and the gauntlet options.

- **API.** `AnraPrefs.get/set/subscribe/resolved`. A setting with a media query defaults to `system`: motion follows prefers-reduced-motion, contrast follows prefers-contrast, saver follows prefers-reduced-data.
- **`<html>` attributes.** `data-motion`, `data-contrast`, `data-text-scale`, `data-hand`, `data-cvd` and `data-saver` are written before first paint on every page, and follow another tab's changes through the storage event.
- **Backups** carry `anra.prefs` with the chiriboga keys (`AnraPrefs.isBackupKey`).
- **Settings sheet.** A root list fits one screen (two columns in landscape). Each row names its current values; Developer comes last and quieter. Each opens a panel in place, and back (the chevron, Android back, Escape) returns to the list first.
  - Play: speed, confirm leaving, Auto-continue Off/1/2/4 s, Long-press, Tap tolerance.
  - Feel: sound, volumes, vibration, screen shake, motion.
  - Display: dialogs, hi-res art.
  - Content: card sets, gauntlet, opponents in one collapsed group per faction.
  - Data: card images, back up, restore, version.
  - Developer: debug menu.
- **One schema.** Play, Feel and Display rows come from `AnraPrefs.renderRows`. The pause sheet renders the same Feel and Display rows. A row marked `pending` stays hidden until its item lands: text size #69, contrast #70, keep awake and saver #72, hand and orientation #75, colour-blind glyphs (proposal).
- **Engine bindings.** Auto skip in the dock and Play › Auto-continue are one pref (`Hud.ApplyAutoContinue`). Long-press sets the hold-to-read delay, and tap tolerance the drag threshold (`cardrenderer.js`).
- **Pause.** `Hud.Pause` holds the game while the pause menu or card reader is open, or the app is hidden. `Main` and an AI choice that lands meanwhile wait, and auto-continue stops. On close the phase line reads "Resuming" for 600 ms before play goes on.

### Sound and vibration

`mobile/feedback.js` (#26) synthesises every sound with WebAudio; there are no audio files.

- **Mix.** Four buses: sfx, ambient, voice and ui. All but ui pass through a duck stage (gain plus lowpass), then a limiter (DynamicsCompressor), then master. One procedural reverb send. Sliders: Master, Effects, Interface, on a v² curve; each applies live and plays a confirm on release. A Music level and switch drive the ambient bus. Their Settings row arrives with the bed (#74), so no dead control shows today.
- **Duck.** While any Dialog layer is open (sheet, menu, card reader), everything but the interface drops 7 dB behind a 900 Hz lowpass over 150 ms. `mobile/dialog.js` fires `anra-layer` on document for each open and close. The reader whooshes on open and close.
- **Voices.** Each voice pans from the card's screen position (`EventX`), detunes ±4%, and may send to the reverb. The Corp's timbre is glassy, low sine; the Runner's is bright triangle and noise. The opponent's sounds sit lower and 35% quieter. A timbre never comes from a card the viewer can't see.
- **Scheduler.** At most 4 voices start in any 120 ms. A repeated tick within 110 ms merges. Climax cues (score, damage, win, lose) are never dropped.
- **Vocabulary**, by event:

| Event | Sound | Vibration |
|---|---|---|
| draw | swish per card, rising across a multi-draw | 6 |
| install | thud: Corp glass, Runner triangle | 12 |
| play | two-note pluck | 10 |
| trash / discard | tear (three or two highpass grains) | 10 |
| advance | mechanical double click | 8 |
| purge | falling sweep | 20-20-20 |
| expose | glass shimmer | 10 |
| rez / derez | lowpass opening / closing, deeper for a higher rez cost | 10-30-22 / 10 |
| subroutine | square strike with low thump | 30 |
| break | snip | 6-20-6 |
| end-the-run | deep thud with reverb | 60 |
| access | three rising blips | 8-40-8 |
| trace, trace-result | ping; two up on a hit, one falling on a miss | 8-80-8 |
| tags | three-tap echo | 20-30-20-30-20 |
| damage | net zap, meat thump, core drone | by kind |
| turn | two rising glass notes for the viewer, two falling for the opponent | 14 |
| drag | lift swish; a drop where the card can't go plays "blocked" | 6; 15 |

- **Vibration.** Off / Light / Medium / Strong scale the buzz durations (0 / 0.6 / 1 / 1.5); gaps keep their length. A density governor allows 5 a second, then half that after 10 in two seconds.
- **Lifecycle.** The audio context starts on the first tap, or at load in the installed app. It suspends when the page is hidden and resumes when shown. Undo and leaving cut every sounding tail. First launch asks once: "Play with sound?" (`anra.soundAsked`). Prefs live in `anra-feedback` and travel with the backup.

### Board moments

`mobile/board-fx.js` (#6) is the HUD and board half of §8. The game event bus (#7) stands in for the `Moment(type, payload)` bus that §8 describes. Sound and vibration (`feedback.js`), motion timing (`feel.js`) and these effects all subscribe to the same event, so each moment lands once and together.

- **Ticker and toasts.** The opponent's install, play, rez, derez, advance, score, steal, purge or expose replaces the phase line for 4 s as one sentence-case line ("Rezzed Tithe", "Installed ice · R&D"). Hidden cards read "a card"; ice placement is public, so hidden ice reads "ice". `Hud.Ticker(text, ms)` holds it, and the viewer's turn start clears it. The same action shows as a toast under the strip centre (`#fx-toasts`, glass, 8 px radius, 14 px text, the card's art at 40x56 when the viewer can see it): "Corp rezzed Tithe on HQ" for 1.3 s at normal speed. A repeat folds into the newest toast as "×2", at most two show at once, and a tap opens the card in the reader.
- **Opponent turn.** The opponent's played card shows whole at the centre (half the screen's width in portrait, 150 spec px in landscape) and the game holds a second after it lands before it goes to the discard pile. Before the AI installs, rezzes or runs, a 350 ms tell breathes what it is about to touch: its identity (standing in for the hand) on an install, then the target server, the ice it rezzes or the server it runs on. A tap ends a tell or a hold; Fast speed, reduced motion and text mode skip tells. When the viewer's turn starts, `#turn-digest` (sheet panel under the strip, YOUR TURN eyebrow in accent) sums up the opponent's turn in one sentence of about 90 characters built from the event bus: "Corp drew, gained 2 credits and installed 2 ice on R&D and HQ." "+N more" opens the log. It stays 3 s, and a tap dismisses it. With Narrate AI on it is spoken and stays as a caption until tapped. `SummariseLog(lines)` (utility.js) holds Narrate's sentence rewrites.
- **Damage.** Ember flash at .18 for 120 ms and a 6 px horizontal shake (`Feel.shake`); none under reduced motion.
- **Tags and bad publicity.** A strip chip whose count went up rises in over 240 ms (`.chip.rise`).
- **Agenda moment** (#15, `engine/cardrenderer/agendafx.js`). A card moving into a score area travels as an `agenda` trip: it holds 150 ms where it is, lifting to 1.15 over an additive-looking flare (SCREEN blend; gold when the viewer gains the points, a cold ember 0xc65c4a when the opponent does), then flies 500 ms on an eased arc (up to 140 spec px) to the score area with a three-sprite trail 45 ms apart. It lands with a 0.4 wobble, 0.2 trauma and a "+N" floater over the card (gold, or ember for theirs). The game holds for the whole moment, and a seventh point ends the game only once the agenda has landed: `WinAfterMoment` waits for the hold and for the flight (which runs on the travel clock), and meanwhile `ExecuteChosen`, `ResolveChoice` and `Main` let nothing through. Your own points sound `score` with the heavy buzz; the opponent's sound `conceded`, a cold descending two-note with a light tick. Scored and stolen agendas carry a foil sheen: a rainbow at 18% pre-clipped to the tile's rounded corners, 24 frames per tile size stepped along the diagonal as time passes and the phone tilts (deviceorientation), WebGL only, none in text mode and no drift under reduced motion. A masked TilingSprite cost 57 fps in software GL, so the frames are a plain batched sprite.
- **Moment strip** (#15, `mobile/moments.js`). A steal, a score, a flatline or the game's end puts the card's art (the winner's identity at game over) across the top of the board under the status strip: 92 px, the art cropped to its band at `center 24%`, a bottom-up scrim, and one line ("AGENDA STOLEN · Offworld Office · 2 points" in Marcellus small caps, gold for yours and ember for theirs, "Runner stole" or "Corp scored" for theirs). It slides in over 220 ms and leaves after 1.4 s or at the next tap anywhere. It never takes input, and routine accesses never show it. The results panel waits for the game-over strip.
- **Game over.** `Hud.ShowResults` waits 1 s, or longer while a ceremony holds, before the scrim and panel; a tap brings them up at once. If the game ends inside a run, the route fades as on success.
- **Built elsewhere.** These rows deepen in their own items: the run route (#12), damage hit-stop and tumble (#42), rez and subroutine beats (#43), counter roll (#41), and the encounter and access sheets with the fired sub-row flash (#81).

### Feel

`mobile/feel.js` (#8) times all game motion, so speed, reduced motion and the frame budget agree everywhere.

- `Motion.level` (full | reduced, from prefers-reduced-motion or Settings › Reduce motion, `anra.motion`) and `Perf.level` (full | low) are mirrored on `<html data-motion data-perf>`. Reduced motion zeroes the duration tokens and caps opacity fades at 120 ms (style.css). Card moves become a snap plus a 120 ms fade-in (cardrenderer tick). Juice, shake and flashes stop. The turn start shows as a 2 s fade of the dock line.
- Perf watches the ticker. Below 50 fps the touch and action tiers' juice (and idle sway, when it exists: `Perf.allows("sway")`) stop. They come back after two seconds at 57+.
- Four fixed tiers in `Feel.TIERS`: touch (0.05 juice, 160 ms), action (0.12, 280 ms), state (0.2, 450 ms, trauma 0.15), climax (0.35, 900 ms, trauma 0.3). Each moment belongs to one tier and never borrows another's.
- One speed factor from the game speed preset: Slow 0.5, Normal 1, Fast 4. `Feel.ceremonyMs(name, ms)` divides by it, and a ceremony's third and later plays take 40% less. `Feel.hold(ms)` makes the main loop (`command.js`) wait max(mainLoopDelay, hold), so a ceremony outlasts the AI's beat. A tap anywhere snaps running tweens, wobbles, shake and holds to their end.
- `Feel.juice(sprite, amount, rot, tier, ms)` is a Balatro-style wobble. On a card it is an offset that the card's own tick lays over the animated scale and rotation and removes next frame, so it ends exactly where the card is. `Feel.tween` is ms-based on `PIXI.ticker.shared` (never frame-counted; the Pixel 8 runs at 120 Hz). `Feel.flash`, `Feel.floater` and `Feel.trauma` are the screen-level helpers. In text mode everything is a no-op.
- Scoring and stealing are staged by the agenda's own trip (Board moments, Agenda moment), not by a ceremony on the event.

### Game events

`mobile/events.js` (#7) is the game event bus; it is injected first, so `feedback.js` and later modules subscribe at load. The engine emits through `Emit(type, payload)` in `engine/utility.js`, which adds `turn` and stays quiet during an undo. Payloads hold names and numbers, never card objects. Cards are named with `GetTitle(card, true)`, so the opponent's hidden cards are `[hidden card]`.

| Event | Emitted from | Payload |
|---|---|---|
| `turn` | AnnounceTurn | player |
| `phase` | ChangePhase, before the new phase's Init | id, title, resumed |
| `run-start` | MakeRun | server |
| `approach`, `encounter` | ChangePhase into runApproachIce / runEncounterIce | server, ice, position (1 = outermost), of |
| `approach-server`, `run-success`, `run-fail`, `run-end` | ChangePhase into those run phases | server; run-end adds successful |
| `access` | runAccessingCard.Init | server, card, cardType (when visible) |
| `draw`, `install`, `play`, `rez`, `break` | Draw, Install, Play, Rez, Break | player, card, cardType, server / count / ice, subroutine |
| `damage`, `tags`, `trace`, `trace-result` | Damage, AddTags, Trace | kind, amount / amount, total / base / trace, link, successful |
| `score`, `steal` | Score, Steal | card, points (the side's total), agendaPoints |
| `move` | MoveCardTriggers | player, card, from, to (pile names, or "installed") |
| `win` | PlayerWin | winner, reason, viewerWon |
| `history`, `log` | SetHistoryThumbnail, Log | image, text / text |
| `feedback` | PlayFeedback (sounds and haptics are only played from here) | name |

Each rewind state saves `AnraEvents.seq()`. Undo truncates the log to that point and tells `rewind` listeners. `feedback.js` plays `feedback` events and the `success` cue on `run-success`.

### Dialogs

`mobile/dialog.js` (injected into every page, and loaded by `mobile/setup.html`) is the one dialog component (#39).

- Every open dialog, sheet or overlay is a layer on one stack above the HUD (z 50 and up). Only the top layer shows a scrim; no dialog uses `backdrop-filter`. Focus moves into the top layer and Tab stays in it; closing restores focus.
- Android back and Escape close the top layer and never leave the page: while anything is open the page holds one history entry. On the board, back with nothing open asks "Leave this game?" (`Dialog.guardPage`). Chrome skips history entries a page adds before the user touches it, so the guard arms on the first tap.
- `Dialog.open({title, prompt, body, options, cancel})` builds a dialog and resolves with the chosen option (null on cancel); `Dialog.confirm` and `Dialog.alert` wrap it. No page calls the native `alert()` or `confirm()`. A destructive confirm is the danger ghost at the primary's width.
- Existing markup joins the stack through `Dialog.show(el)`/`hide(el)` (`.modal` elements: pause, deck info, debug, hostile takeover, the gauntlet's modals, the builder's save/load/delete/import) or `Dialog.track(el)`/`untrack(el)` for overlays with their own scrim (main-menu panels, deck sheet, lightbox, log sheet, card reader). Back taps the layer's own close control, so each page's close logic still runs.
- The choice dialog (`#modal`) is a layer too. In portrait it is a sheet in the lower 60% so the servers stay visible, and the footer's buttons (Cancel, Access all) are mirrored into its foot. Back cancels it when the choice allows cancelling, and otherwise leaves it open.
- Prefs (localStorage until #38): `anra.dialogPosition` (bottom|centre, Settings › Dialogs) places built dialogs and the choice sheet in portrait; landscape always centres them. `anra.confirmLeave` (Settings › Confirm leaving a game, also in the pause menu): when it is off, Main menu needs a 600 ms hold (`Dialog.hold`, a filling ring) instead of a confirm.

### Components

All in `engine/style.css` after the base block, matching §4-5 and `docs/mockups/_base.css`. Compound modifiers are listed after the base class.

- Field layers: `.field .atmo .noise .vignette .vignette-run .wash-corp .wash-runner` (absolute, inset 0; stack them in that order inside a positioned wrapper behind the content).
- Type roles: `.wordmark .display(.hero) .name(.lg) .title .label(.strong .lg) .eyebrow(.corp .runner .ember) .body .small .num`; colour utilities `.gold .ember .accent .warn .ok`.
- Ornament: `.panel(.sm .xs .solid .raised .sheetfill .strong .gold .ember .accent .blur)` with `--c --fill --edge` overridable per instance; `.ticks(.gold .ember .accent)` as a child; `.rule` (with `<i>` for the diamond, or text content for a labelled rule; `.strong .gold .ember`); `.hr`; `.leader`.
- Buttons: `.btn` (Marcellus 15px .14em, 44px, chamfer 10) with `.primary(.goldfill) .ghost(.glass .accentline) .danger .text(.accent) .sm .block .disabled`/`:disabled`; focus ring is outside the clipped layers. `.ibtn` 44x44 (20px glyph: child `.glyph`/`.g`, or `style="--icon:…"` draws it). `.btnrow` is the hairline-separated text-button row.
- Chips: `.chip(.lg .gold .ember .warn .ok .accent .tap)`, `.chip .k` for a key eyebrow; `.sheet .chip.tap` grows to 32px. `.pips` with `<i>`/`<i class="off">` (`.sm`). `.tag(.ok .warn .ember .gold .accent)` with `<i>` for the diamond.
- `.seg` (36px, scrolls horizontally, `.fade` mask) with `<span>` or `<button>` children, `.on` for the on-state.
- Lists: `.row(.sm)` with `.t .s .chev` (chevron drawn) and a leading `.glyph`/`.g` at 28px; `.ledger > .lr > .k .v(.gold) .hint(.ok .ember) .bar`; `.bar > i(.ok .ember .warn), b` (fill and target marker).
- Cards: `.card(.rim(.gold .ember .ok) .dim .lift)`; faction stripe `.fs.<faction|corp|runner>` inside `.card .tile .ice`. `.tile(.w .id(.corp) .rim(.ember .gold) .dim .slot)` with `.nm`; `.ice(.rim(.ember) .dim .back)` with `.nm` (glyph + `<span>`), `.str`, `.back .word`; `.back(.corp .runner .rim .dim)` with `.inner .sigil .side`, `.pile` wrapper for a stack; `.textcard(.sm)` with `.stripe .ty .t .tx` and `--fc`; `.badge(.str .accent .warn .adv .sm .tl .tr .br)`.
- Deck grid: `.ggrid` (3 x 120px) of `.gcard(.<faction> .out)` with `.art > img, .cost, .cnt(.zero), .price`, `.nm`, `.ty > b`, `.pm > .m .n .p (.off)`.
- Sheets and runs: `.sheet(.tall .closing)` (fixed bottom, 50dvh max, `.handle`, `.foot` with primary at flex 1.6), `.rail > i(.done .cur .srv), s`, `.subrow(.broken .fired) > .glyph, .tx`.
- Motion helpers: `.enter .enter-fade .enter-settle`, `.stagger` parent (35ms per child up to six), keyframes `rise-in fade-in settle-in sheet-up sheet-down`.

Still in the old look but re-tinted to the tokens so every page renders: the legacy `.button` family (`.button.primary`, `.button-red` and the footer buttons are now parchment primaries), `#menubar #header #footer #history`, `.modal*`, `.solo-menu`, form controls, `#timerbar` and the loading bars (gold), the board backdrop (`.content::before` is the field gradient, `::after` the run vignette). Collisions to know about until the pages are restyled: `.tag`, `.ledger` and `.dialog-actions.row` in `decks.css` and `.panel` in `mobile/setup.html` now inherit the new base rules under their own overrides.
