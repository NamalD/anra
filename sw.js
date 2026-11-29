// Service worker: precaches the app for offline play and serves card art.
//
// Card art is not distributed with this app. Images live in IMAGE_CACHE,
// filled either by the player importing the art pack (mobile/setup.html) or
// by fetching each card's art from NetrunnerDB the first time it's needed.
// Anything still missing is drawn as a placeholder: text cards built from
// carddata.json, plain card backs, and simple UI glyphs.

const VERSION = "c2b4103581fa";
const PRECACHE = ["./",".gitignore",".htaccess","LICENSE","ai_corp.js","ai_runner.js","carddata/carddata.json","cardpreview.js","cardrenderer/Play-Bold-Nisei.ttf","cardrenderer/Play-Bold-Unambig.ttf","cardrenderer/agendafx.js","cardrenderer/board.js","cardrenderer/cardrenderer.js","cardrenderer/dragfx.js","cardrenderer/particlesystems.js","cardrenderer/pixi-particles.min.js","cardrenderer/pixi.min.js","cardrenderer/runfx.js","cardrenderer/webfont.js","checks.js","command.js","config.js","deck/compress.html","deck/lz-string.min.js","deck/seedrandom.min.js","decklauncher.html","deckpage.js","decks.css","decks.js","engine.html","engine_text.html","fonts/InterVariable.woff2","fonts/OFL.txt","fonts/marcellus-400.woff2","gauntlet.html","hud.js","index.html","init.js","jquery/AUTHORS.txt","jquery/LICENSE.txt","jquery/jquery-3.2.1.min.js","jquery/jquery-ui.css","jquery/jquery-ui.min.js","jquery/textarea-helper.js","manifest.webmanifest","mechanics.js","menu.css","mobile/board-fx.js","mobile/dialog.js","mobile/encounter.js","mobile/events.js","mobile/feedback.js","mobile/feel.js","mobile/icons/icon-192.png","mobile/icons/icon-512.png","mobile/icons/icon-maskable-512.png","mobile/icons/icon.svg","mobile/matchstats.js","mobile/mobile.css","mobile/mobile.js","mobile/moments.js","mobile/prefs.js","mobile/reader.js","mobile/setup.html","phase.js","portrait.js","precons/1000 Cuts.js","precons/2013 Worlds Game 3.js","precons/Advancement Factory.js","precons/Agency.js","precons/Bio Builder.js","precons/Bowel Movements.js","precons/Brick Stack.js","precons/Brutal Efficiency.js","precons/Building a Punitive World.js","precons/Built to Occasionally Rush.js","precons/Burning Evolution.js","precons/Cooking Rene.js","precons/Customs Duties.js","precons/Dashing Mad.js","precons/Decoding You.js","precons/Duel BTL vs Kit.js","precons/Duel Kit vs BTL.js","precons/Duel NEH vs Zahya.js","precons/Duel PD vs Steve.js","precons/Duel PD vs Tao.js","precons/Duel Steve vs PE.js","precons/Duel Tao vs PD.js","precons/Duel Zahya vs NEH.js","precons/Economy and Icebreakers.js","precons/Economy, Chaos and FIxed Suit.js","precons/Ending Humanity.js","precons/Enthusiasm.js","precons/Fashion Lab.js","precons/Fast Advance Hub.js","precons/Fight or Flight.js","precons/Gateway Corp.js","precons/Gateway Runner.js","precons/Glyph of Warding.js","precons/Green Power Blue Money Orange Tricks.js","precons/Hams Elevation Corps.js","precons/Headlock Reina.js","precons/High Stakes.js","precons/King of Recursion.js","precons/Lucrative Assets.js","precons/My First Corp.js","precons/My First Runner.js","precons/No Walls.js","precons/Open Gateway.js","precons/Pecularity.js","precons/Pork Chops.js","precons/Precision Aim.js","precons/Prick Thyself.js","precons/ProCo Ayla.js","precons/Professional Opportunities.js","precons/Quick Returns.js","precons/R&Devour.js","precons/Run, bypass, breach, trash, $$!.js","precons/Rushed Launch.js","precons/SG-SU21 Boss.js","precons/Sabbatical.js","precons/Server Restructuring.js","precons/Shootin n Lootin.js","precons/Spike or Strike.js","precons/Spirit Breaker.js","precons/Stealing from HQ.js","precons/Tag Business.js","precons/Taxing Reality.js","precons/The Long Con.js","precons/The Magic Hat.js","precons/The Well-Paced Speedrunner.js","precons/Thorny Grid.js","precons/Tickets Please.js","precons/Tranquil Swap.js","precons/Trash King.js","precons/Tricks, Economy and Icebreakers.js","precons/Wintermute.js","runcalculator.js","sets/automatainitiative.js","sets/cheat.js","sets/coreset.js","sets/downfall.js","sets/elevation.js","sets/gauntlet.js","sets/midnightsun.js","sets/parhelion.js","sets/rebellion.js","sets/systemgateway.js","sets/systemupdate2021.js","sets/tutorial.js","sets/uprising.js","style.css","utility.js"];
const APP_CACHE = "anra-app-" + VERSION;
const IMAGE_CACHE = "anra-images";
const BASE = new URL("./", self.registration.scope);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(APP_CACHE)
      .then((cache) =>
        // One bad file shouldn't stop the whole app from installing. Bypass
        // the HTTP cache (GitHub Pages allows 10 minutes), or a new version
        // can be filled with the previous version's files.
        Promise.all(
          PRECACHE.map((p) =>
            cache
              .add(new Request(new URL(p, BASE), { cache: "reload" }))
              .catch((e) => console.warn("precache failed", p, e)),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("anra-app-") && k !== APP_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== BASE.origin || !url.pathname.startsWith(BASE.pathname)) return;
  const rel = url.pathname.slice(BASE.pathname.length);
  if (rel.startsWith("images/")) {
    event.respondWith(serveImage(rel));
  } else {
    event.respondWith(serveApp(req));
  }
});

async function serveApp(req) {
  const cached = await caches.match(req, { ignoreSearch: true, cacheName: APP_CACHE });
  if (cached) return cached;
  // Navigations to a page with a query string (all game pages use them).
  const url = new URL(req.url);
  if (req.mode === "navigate") {
    const page = await caches.match(new URL(url.pathname, BASE), { cacheName: APP_CACHE });
    if (page) return page;
  }
  return fetch(req);
}

async function serveImage(rel) {
  const key = new URL(rel, BASE).href;
  const hit = await caches.match(key, { cacheName: IMAGE_CACHE });
  if (hit) return hit;
  try {
    const res = await fetch(key);
    const type = res.headers.get("content-type") || "";
    if (res.ok && type.startsWith("image/")) return res;
  } catch (e) {
    // offline; fall through
  }
  const code = cardCode(rel);
  if (code) {
    const art = await fetchCardArt(code);
    if (art) {
      const cache = await caches.open(IMAGE_CACHE);
      await cache.put(key, art.clone());
      return art;
    }
  }
  return placeholder(rel);
}

// "images/01001.png" or "images/hires/01001.jpg" -> "01001"
function cardCode(rel) {
  const m = /^images\/(?:hires\/)?(\d{5})\.(?:png|jpe?g)$/i.exec(rel);
  return m ? m[1] : null;
}

// The card's art from NetrunnerDB (the source carddata.json names). Fetched
// with CORS so the image can be used as a WebGL texture; if that's refused
// or we're offline, the caller falls back to a text card.
async function fetchCardArt(code) {
  try {
    const { template } = await cards();
    if (!template) return null;
    const res = await fetch(template.replace("{code}", code), { mode: "cors", credentials: "omit" });
    const type = res.headers.get("content-type") || "";
    return res.ok && type.startsWith("image/") ? res : null;
  } catch (e) {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Placeholders

// Faction colours from docs/design.md §2 (--anarch ... --neutral).
const FACTION_COLOURS = {
  anarch: "#e8784a",
  criminal: "#5b8be6",
  shaper: "#62c15e",
  "haas-bioroid": "#a070d0",
  jinteki: "#c9506a",
  nbn: "#f0d24a",
  "weyland-consortium": "#5fa870",
  neutral: "#a7a9ac",
  "neutral-runner": "#a7a9ac",
  "neutral-corp": "#a7a9ac",
  adam: "#b59b49",
  apex: "#a33a2b",
  "sunny-lebeau": "#8b8b8b",
};

let cardIndex = null;
async function cards() {
  if (cardIndex) return cardIndex;
  const url = new URL("carddata/carddata.json", BASE);
  const res = (await caches.match(url, { cacheName: APP_CACHE })) || (await fetch(url));
  const json = await res.json();
  cardIndex = {
    byCode: new Map(json.data.map((c) => [c.code, c])),
    template: json.imageUrlTemplate,
  };
  return cardIndex;
}

async function placeholder(rel) {
  const name = rel.split("/").pop().replace(/\.[a-z]+$/i, "");
  let svg;
  if (/^\d{5}$/.test(name)) {
    const card = (await cards()).byCode.get(name);
    svg = card ? cardSvg(card) : blankCardSvg(name);
  } else if (/^(corp|runner)_back$/i.test(name)) {
    svg = backSvg(/^corp/i.test(name));
  } else if (/^\d+$/.test(name)) {
    svg = blankCardSvg("Gauntlet " + name);
  } else {
    svg = glyphSvg(name);
  }
  return new Response(svg, {
    headers: { "content-type": "image/svg+xml", "cache-control": "no-store" },
  });
}

const W = 300;
const H = 419;

function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wrap(text, max) {
  const lines = [];
  for (const para of String(text).split(/\n+/)) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      if (!word) continue;
      if ((line + " " + word).trim().length > max) {
        if (line) lines.push(line);
        line = word;
      } else {
        line = (line + " " + word).trim();
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

function svgDoc(body, bg) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="14" fill="${bg}" stroke="#000" stroke-width="2"/>` +
    body +
    `</svg>`
  );
}

// Text card for a card whose art isn't available (.textcard in docs/mockups/_base.css): faction stripe, type
// eyebrow, title, stat badges and the card text. It is 300x421, a pixel taller than NetrunnerDB's 300x420 art, which
// is how the board knows to draw the card's tiles as text cards (engine/cardrenderer/board.js DrawTile).
function cardSvg(c) {
  const colour = FACTION_COLOURS[c.faction_code] || FACTION_COLOURS.neutral;
  const sans = "font-family='Inter, system-ui, sans-serif'";
  const serif = "font-family='Marcellus, Georgia, serif'";
  const h = 421;
  const parts = [];
  parts.push(`<defs><linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#151e29"/><stop offset="1" stop-color="#0f1620"/></linearGradient>` +
    `<clipPath id="k"><rect width="${W}" height="${h}" rx="17"/></clipPath></defs>`);
  parts.push(`<g clip-path="url(#k)"><rect width="${W}" height="${h}" fill="url(#t)"/><rect width="${W}" height="10" fill="${colour}"/></g>`);
  parts.push(`<rect x="1.5" y="1.5" width="${W - 3}" height="${h - 3}" rx="16" fill="none" stroke="rgba(236,230,214,.18)" stroke-width="3"/>`);

  const type = (c.type_code || "").replace(/-/g, " ").toUpperCase();
  const typeLine = c.keywords ? `${type}: ${c.keywords.toUpperCase()}` : type;
  parts.push(`<text x="24" y="62" ${sans} font-size="17" font-weight="600" letter-spacing="2.4" fill="rgba(236,230,214,.56)">${esc(typeLine)}</text>`);
  const titleLines = wrap(c.title, 15).slice(0, 2);
  titleLines.forEach((t, i) => {
    parts.push(`<text x="24" y="${104 + i * 38}" ${serif} font-size="34" fill="rgba(236,230,214,.92)">${esc(t)}</text>`);
  });

  // Stat badges (.badge): value in gold over a small label.
  const stats = [];
  if (c.cost != null) stats.push([c.type_code === "ice" || c.type_code === "asset" || c.type_code === "upgrade" ? "REZ" : "COST", c.cost]);
  if (c.advancement_cost != null) stats.push(["ADV", c.advancement_cost]);
  if (c.agenda_points != null) stats.push(["PTS", c.agenda_points]);
  if (c.strength != null) stats.push(["STR", c.strength]);
  if (c.memory_cost != null) stats.push(["MU", c.memory_cost]);
  if (c.trash_cost != null) stats.push(["TRASH", c.trash_cost]);
  if (c.base_link != null) stats.push(["LINK", c.base_link]);
  if (c.minimum_deck_size != null) stats.push(["DECK", c.minimum_deck_size]);
  if (c.influence_limit != null) stats.push(["INF", c.influence_limit]);
  const top = 104 + titleLines.length * 38;
  stats.slice(0, 5).forEach(([label, value], i) => {
    const x = 24 + 26 + i * 62;
    parts.push(`<circle cx="${x}" cy="${top + 18}" r="25" fill="rgba(9,13,18,.92)" stroke="rgba(217,179,95,.55)" stroke-width="2.5"/>`);
    parts.push(`<text x="${x}" y="${top + 27}" ${sans} font-size="24" font-weight="700" fill="#f1d389" text-anchor="middle">${esc(value)}</text>`);
    parts.push(`<text x="${x}" y="${top + 64}" ${sans} font-size="12" font-weight="600" letter-spacing="1.4" fill="rgba(236,230,214,.56)" text-anchor="middle">${label}</text>`);
  });

  const text = (c.stripped_text || "").replace(/\s*\[subroutine\]\s*/gi, "\n↳ ");
  let lines = wrap(text, 31);
  const textTop = top + (stats.length ? 100 : 30);
  const maxLines = Math.max(1, Math.floor((h - 50 - textTop) / 20));
  if (lines.length > maxLines) lines = lines.slice(0, maxLines - 1).concat(["…"]);
  lines.forEach((l, i) => {
    parts.push(`<text x="24" y="${textTop + i * 20}" ${sans} font-size="15" fill="rgba(236,230,214,.72)">${esc(l)}</text>`);
  });

  const factionName = (c.faction_code || "").replace(/-/g, " ").toUpperCase();
  const inf = c.faction_cost ? " · " + "●".repeat(Math.min(c.faction_cost, 5)) : "";
  parts.push(`<text x="24" y="${h - 22}" ${sans} font-size="12" font-weight="600" letter-spacing="1.8" fill="${colour}">${esc(factionName + inf)}</text>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}">${parts.join("")}</svg>`;
}

function blankCardSvg(label) {
  return svgDoc(
    `<text x="${W / 2}" y="${H / 2}" font-family="sans-serif" font-size="20" fill="#ccc" text-anchor="middle">${esc(label)}</text>`,
    "#222",
  );
}

// Card back (.back.corp / .back.runner): gradient, hatching (a grid for the corp, diagonals for the runner), inner
// border, the sigil and the side's name. The board draws the same back in code for its tiles (Board.BackTexture).
function backSvg(isCorp) {
  const [top, bottom, hatch] = isCorp ? ["#14212f", "#0b131c", "rgba(110,152,200,.08)"] : ["#261b16", "#140e0b", "rgba(210,144,95,.09)"];
  const label = isCorp ? "CORP" : "RUNNER";
  const k = W / 86; // spec px to image px
  let lines = "";
  if (isCorp) {
    for (let x = 6 * k; x < W; x += 6 * k) lines += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="${hatch}" stroke-width="${k}"/>`;
    for (let y = 6 * k; y < H; y += 6 * k) lines += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="${hatch}" stroke-width="${k}"/>`;
  } else {
    for (let d = -H; d < W + H; d += 5 * k) lines += `<line x1="${d}" y1="0" x2="${d + H}" y2="${H}" stroke="${hatch}" stroke-width="${k}"/>`;
  }
  const s = 0.46 * W; // sigil size
  const cx = W / 2;
  const cy = H / 2;
  const u = s / 64;
  const ink = "rgba(236,230,214,.5)";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<defs><linearGradient id="g" x1=".33" y1="0" x2=".67" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>` +
    `<clipPath id="c"><rect width="${W}" height="${H}" rx="${5 * k}"/></clipPath></defs>` +
    `<g clip-path="url(#c)"><rect width="${W}" height="${H}" fill="url(#g)"/>${lines}</g>` +
    `<rect x="${4.5 * k}" y="${4.5 * k}" width="${W - 9 * k}" height="${H - 9 * k}" rx="${3 * k}" fill="none" stroke="rgba(236,230,214,.12)" stroke-width="${k}"/>` +
    `<rect x="${k / 2}" y="${k / 2}" width="${W - k}" height="${H - k}" rx="${5 * k}" fill="none" stroke="rgba(236,230,214,.18)" stroke-width="${k}"/>` +
    `<g transform="translate(${cx - s / 2} ${cy - s / 2}) scale(${u})" fill="none" stroke="${ink}" stroke-width="1.2">` +
    `<circle cx="32" cy="32" r="24"/><path d="M32 12L52 32 32 52 12 32Z"/><circle cx="32" cy="32" r="3" fill="${ink}" stroke="none"/></g>` +
    `<text x="${cx + 1.35 * k}" y="${H * 0.93}" font-family="Marcellus, Georgia, serif" font-size="${9 * k}" letter-spacing="${2.7 * k}" fill="rgba(236,230,214,.45)" text-anchor="middle">${label}</text>` +
    `</svg>`
  );
}

// Small UI images used by the engine (counters, glows, icons).
function glyphSvg(name) {
  const n = name.toLowerCase();
  const sq = (s, body) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 64 64">${body}</svg>`;
  const disc = (fill, label, fg = "#fff") =>
    sq(64, `<circle cx="32" cy="32" r="29" fill="${fill}"/><circle cx="32" cy="32" r="28" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="2"/><text x="32" y="43" font-family="Inter, system-ui, sans-serif" font-size="30" font-weight="800" fill="${fg}" text-anchor="middle">${label}</text>`);
  // Counter chips: white so the board can tint them per counter type
  // (BoardPalette in cardrenderer.js); the number is drawn on top.
  const chip = () =>
    sq(64, `<circle cx="32" cy="32" r="29" fill="#fff"/><circle cx="32" cy="32" r="27" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="3"/><circle cx="32" cy="32" r="21" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>`);
  // Symbols used inline in text and buttons; "_black" variants sit on light backgrounds.
  if (/^(nisei|nsg)_/.test(n)) {
    const fg = n.includes("_black") ? "#14161a" : "#fff";
    const sym = (body) => sq(64, body.replace(/FG/g, fg));
    if (n.includes("credit"))
      return sym(`<circle cx="32" cy="32" r="24" fill="none" stroke="FG" stroke-width="7"/><path d="M40 24a11 11 0 1 0 0 16" fill="none" stroke="FG" stroke-width="7" stroke-linecap="round"/>`);
    if (n.includes("click"))
      return sym(`<path d="M46 22A18 18 0 1 0 50 34" fill="none" stroke="FG" stroke-width="7" stroke-linecap="round"/><path d="M50 12v14H36" fill="none" stroke="FG" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`);
    if (n.includes("trash"))
      return sym(`<path d="M16 20h32M26 20v-6h12v6M20 20l3 32h18l3-32" fill="none" stroke="FG" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`);
    if (n.includes("agenda"))
      return sym(`<path d="M32 8l7 15 16 2-12 11 3 16-14-8-14 8 3-16L9 25l16-2z" fill="FG"/>`);
    return sym(`<circle cx="32" cy="32" r="12" fill="FG"/>`);
  }
  if (/credit|click|tag|advancement|bad_publicity|core_damage|hand_size|^mu$|generic_/.test(n)) return chip();
  if (n.includes("trash")) return disc("#8b2222", "🗑");
  if (n.includes("strength")) return sq(64, `<circle cx="32" cy="32" r="29" fill="${n.includes("ice") ? "#b8423a" : "#3a6fb8"}"/><circle cx="32" cy="32" r="28" fill="none" stroke="#000" stroke-opacity=".3" stroke-width="2"/>`);
  if (n.includes("known")) return disc("#2a8a5a", "👁");
  if (n.includes("broken")) return disc("#555", "✕");
  if (n.includes("subroutine")) return sq(32, `<path d="M8 16h40l-10-10M48 16l-10 10" transform="scale(0.6)" stroke="#fff" stroke-width="6" fill="none"/>`);
  // Highlights drawn around selectable cards, at the same 0.5 scale as cards: a 1px rim with a soft 14px glow
  // (.card.rim), white so the board tints it (BoardPalette).
  if (n === "glow_white" || n === "glow_white_cropped" || n === "glow_white_ice") {
    const pad = n === "glow_white" ? 30 : 16;
    const gw = W + pad * 2;
    const gh = H + pad * 2;
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${gw}" height="${gh}" viewBox="0 0 ${gw} ${gh}">` +
      `<defs><filter id="b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${pad / 2.5}"/></filter></defs>` +
      `<rect x="${pad - 2}" y="${pad - 2}" width="${W + 4}" height="${H + 4}" rx="16" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="${pad * 0.5}" filter="url(#b)"/>` +
      `<rect x="${pad - 2}" y="${pad - 2}" width="${W + 4}" height="${H + 4}" rx="16" fill="none" stroke="#fff" stroke-width="4"/>` +
      `</svg>`
    );
  }
  if (n.includes("glow_outline")) {
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
      `<rect x="6" y="6" width="${W - 12}" height="${H - 12}" rx="16" fill="none" stroke="#fff" stroke-width="8" stroke-dasharray="28 16"/>` +
      `</svg>`
    );
  }
  if (n.includes("glow") || n.includes("particle")) {
    return sq(64, `<defs><radialGradient id="g"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><circle cx="32" cy="32" r="32" fill="url(#g)"/>`);
  }
  if (n.startsWith("history")) return sq(50, `<rect x="2" y="2" width="60" height="60" rx="6" fill="#26323a"/>`);
  // Anything else: transparent.
  return sq(4, "");
}
