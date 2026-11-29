//BOARD LAYOUTS
//Render() lays the board out with ApplyPortraitLayout when the window is taller than it is wide (phones held upright)
//and ApplyLandscapeLayout otherwise, both to docs/design.md §6 Board. Portrait: the corp's servers as columns of
//plinths across the top (server card, then upgrades, then ice with the outermost lowest), a divider, the runner's
//identity, stack and heap down the left with the rig rows beside them, and the hand fanned at the bottom. Landscape:
//the same as rows, corp on the left and runner on the right. Cards on the board are tiles (CardRenderer.Card form).

function IsPortraitLayout() {
  return window.innerHeight > window.innerWidth;
}

//true if any of the current options is a card in this hand
function HandHasChoices(hand) {
  for (var i = 0; i < validOptions.length; i++) {
    if (validOptions[i].card && hand.includes(validOptions[i].card)) return true;
  }
  return false;
}

//clear per-render server geometry (the layout sets it again)
function ResetServerGeometry() {
  var servers = [corp.archives, corp.RnD, corp.HQ].concat(corp.remoteServers);
  for (var i = 0; i < servers.length; i++) {
    servers[i].yStart = undefined;
    servers[i].yEnd = undefined;
    servers[i].yCentre = undefined;
    servers[i].selectorScaleY = undefined;
  }
  corp.newRemoteSlot = null;
}

//Portrait geometry in spec px (docs/design.md §6 Board, the 412px-wide mockup), measured from the top of the play
//area, which is the bottom of the status strip. Board.U turns spec px into field units.
var PortraitSpec = {
  width: 412,
  margin: 16,
  col: 86, //corp column; columns are 98 apart
  colStep: 98,
  labelY: 12,
  plinthY: 24,
  cardY: 32,
  plinthBottom: 256, //at least this; grows with the tallest column
  strip: 40, //ice and extra root cards
  stripGap: 8,
  iceOverlap: 14, //five or more ice overlap
  dividerGap: 14,
  //runner zone, from the divider
  runner: {
    labelY: 16,
    idY: 30,
    idH: 110,
    stackLabelY: 154,
    stackY: 168,
    stackH: 56,
    heapLabelY: 240,
    heapY: 254,
    heapH: 50,
    height: 304,
    rigX: 114,
    rigRight: 396,
    tile: { w: 78, h: 60 },
    tileStep: 90,
    rowLabelY: [16, 102, 188],
    rowY: [30, 116, 202],
  },
  gripLabel: 26, //label sits this far above the hand
  hand: { w: 104, h: 145, room: 155, lower: 16, maxStep: 56, spread: 300, maxTilt: 5, totalTilt: 24 },
};

//The HUD is drawn at its natural size (mobile.css sizes it), so measure it to keep cards clear of it. CSS px.
function MeasureHud() {
  $("#footer, #header, #menubar, #history-wrapper, .historycontents").css("transform", "none");
  $("#history-wrapper").css({ width: "", top: "" });
  $("#history").css("width", "");
  $(".historyentry").css({ height: "", width: "" });
  return {
    top: Math.max($("#menubar").outerHeight() || 0, $("#header").outerHeight() || 0),
    bottom: $("#footer").outerHeight() || 0,
    side: $("#history-wrapper").is(":visible") ? $("#history-wrapper").outerWidth() || 0 : 0,
  };
}

//Size the field for `fit` CSS px per spec px: fieldZoom is field units per CSS px, so a card at sprite scale 0.5 is
//86 spec px wide. Returns the field size.
function FitField(fit) {
  var cssW = window.innerWidth;
  var cssH = window.innerHeight;
  fieldZoom = Board.U / fit;
  var w = cssW * fieldZoom;
  var h = cssH * fieldZoom;
  cardRenderer.app.view.style.width = cssW + "px";
  cardRenderer.app.view.style.height = cssH + "px";
  cardRenderer.app.renderer.resize(w, h);
  cardRenderer.world.pivot.x = w * 0.5;
  cardRenderer.world.pivot.y = h * 0.5;
  cardRenderer.world.x = w * 0.5;
  cardRenderer.world.y = h * 0.5;
  return { w: w, h: h };
}

//Places cards for a layout that works out positions on screen in spec px: fx/fy map spec px to field units, and the
//corp view's half turn of the field is undone here. put() sets a card's form, position and tilt and re-adds it to its
//layer, so placement order is draw order (as in Cascade.Apply); hosted cards go over their host and set-aside cards
//peek out behind. pile() stacks cards at one spot with the last on top (carrying the count) and hides the rest.
//While placer.track is an array, every card placed is pushed to it.
function BoardPlacer(corpView, w, h, fx, fy) {
  var placer = { track: null };
  var at = function (renderer, sx, sy) {
    var x = fx(sx);
    var y = fy(sy);
    renderer.destinationPosition.x = corpView ? w - x : x;
    renderer.destinationPosition.y = corpView ? h - y : y;
  };
  var layerUp = function (renderer) {
    var layer = cardRenderer.layers.cards;
    if (renderer.zoomed) {
      if (renderer.dummy.parent) layer.addChild(renderer.dummy);
      layer = cardRenderer.layers.ui;
    }
    layer.addChild(renderer.glowSprite);
    layer.addChild(renderer.sprite);
  };
  var put = function (card, sx, sy, form, deg) {
    var r = card.renderer;
    r.form = form;
    if (placer.track) placer.track.push(r);
    at(r, sx, sy);
    r.SetRotation((deg || 0) + (corpView ? 180 : 0));
    if (form && form.kind !== "card") r.Tint(0, 0, 100);
    layerUp(r);
    var k = form && form.kind !== "card" ? form.w / 86 : 1;
    if (card.hostedCards) {
      for (var j = 0; j < card.hostedCards.length; j++)
        put(card.hostedCards[j], sx + 10 * k * (j + 1), sy + 8 * k * (j + 1), form, deg);
    }
    if (card.setAsideCards) {
      for (var j = 0; j < card.setAsideCards.length; j++) {
        var sr = card.setAsideCards[j].renderer;
        sr.form = form;
        if (placer.track) placer.track.push(sr);
        at(sr, sx - 6 * k * (j + 1), sy - 6 * k * (j + 1));
        sr.SetRotation(corpView ? 180 : 0);
      }
    }
  };
  placer.put = put;
  placer.pile = function (cards, sx, sy, form, countOnTop) {
    var under = Object.assign({ hidden: true }, form);
    var top = countOnTop === undefined ? form : Object.assign({ count: countOnTop }, form);
    for (var i = 0; i < cards.length; i++) put(cards[i], sx, sy, i == cards.length - 1 ? top : under);
  };
  return placer;
}

//Lays the board out to the spec and draws its frame (plinths, labels, divider) with Board. L holds the cascades built
//in Render(). Positions are worked out on screen (spec px) and mapped into the field, which is turned half a circle
//for the corp; Board's layer is turned back so its labels read upright. Returns the field size and where the pool
//counters go (they move into the status strip with the HUD workstream).
function ApplyPortraitLayout(L) {
  var corpView = viewingPlayer == corp;
  var U = Board.U;
  var S = PortraitSpec;
  var R = S.runner;

  var hud = MeasureHud();
  var hudTop = hud.top;
  var hudBottom = hud.bottom;
  var hudSide = hud.side;

  //CORP COLUMNS: centrals, remotes, then the score piles; at least four so the grid keeps its shape
  var cols = [
    { kind: "archives", label: "Archives", count: corp.archives.cards.length, server: corp.archives, upgrades: corp.archives.root },
    { kind: "rnd", label: "R&D", count: corp.RnD.cards.length, server: corp.RnD, upgrades: corp.RnD.root },
    { kind: "hq", label: "HQ", count: corp.HQ.cards.length, server: corp.HQ, upgrades: corp.HQ.root },
  ];
  for (var i = 0; i < corp.remoteServers.length; i++) {
    var remote = corp.remoteServers[i];
    cols.push({ kind: "remote", label: "Server " + (i + 1), server: remote, upgrades: remote.root.slice(1) });
  }
  if (corp.scoreArea.length > 0) cols.push({ kind: "score", label: "Scored", count: AgendaPoints(corp), cards: corp.scoreArea });
  if (runner.scoreArea.length > 0) cols.push({ kind: "score", label: "Stolen", count: AgendaPoints(runner), cards: runner.scoreArea });
  if (corpView) cols.push({ kind: "new", label: "New server" });
  while (cols.length < 4) cols.push({ kind: "empty" });

  //more than four columns squeeze the corp zone, down to 76px columns; past that it scrolls (Board.ScrollBy)
  var zoneView = S.width - 2 * S.margin;
  var cs = Math.max(76 / 86, Math.min(1, (zoneView + (S.colStep - S.col)) / (cols.length * S.colStep)));
  var zoneContent = cols.length * S.colStep * cs - (S.colStep - S.col) * cs;
  var iceStep = function (n) {
    return n >= 5 ? S.strip - S.iceOverlap : S.strip + S.stripGap;
  };
  var tallest = 0;
  for (var i = 0; i < cols.length; i++) {
    var col = cols[i];
    col.topH = col.kind === "archives" ? 60 : col.kind === "score" ? 60 + 22 * (col.cards.length - 1) : col.kind === "empty" ? 0 : 120;
    var h = col.topH;
    var strips = col.upgrades ? col.upgrades.length : 0;
    h += strips * (S.stripGap + S.strip);
    var ice = col.server ? col.server.ice.length : 0;
    if (ice > 0) h += S.stripGap + (ice - 1) * iceStep(ice) + S.strip;
    col.height = h;
    tallest = Math.max(tallest, h);
  }
  var plinthBottom = Math.max(S.plinthBottom, S.cardY + (tallest + 8) * cs);
  var corpBlock = plinthBottom + S.dividerGap; //top of the play area to the divider
  var content = corpBlock + R.height + S.gripLabel + S.hand.room;

  //FIT: spec px to CSS px, then field units per CSS px
  var cssW = window.innerWidth;
  var cssH = window.innerHeight;
  var availW = Math.max(cssW - hudSide, 1);
  var availH = Math.max(cssH - hudTop - hudBottom, 1);
  var fit = Math.min(availW / S.width, availH / content, 1.6);
  var size = FitField(fit);
  var w = size.w;
  var h = size.h;

  //spec px on screen -> field units
  var ox = 0.5 * (availW / fit - S.width);
  var playH = availH / fit; //spec px between the HUD bars
  var top0 = hudTop * fieldZoom;
  var fx = function (sx) {
    return (ox + sx) * U;
  };
  var fy = function (sy) {
    return top0 + sy * U;
  };
  var placer = BoardPlacer(corpView, w, h, fx, fy);
  var put = placer.put;
  var pile = placer.pile;
  //screen bands: runner view has the corp zone on top and the grip at the bottom; the corp view swaps them
  var corpZoneTop = corpView ? R.height + S.dividerGap - 2 : 0; //spec px from the top of the play area
  var dividerY = corpView ? corpZoneTop - 2 : corpBlock;
  var runnerTop = corpView ? -4 : corpBlock; //runner zone offsets are from here (its labels sit 16 below)
  var handTop = playH - S.hand.room;
  var handLabelY = handTop - S.gripLabel;

  Board.Begin(true);
  Board.Orient(w, h, corpView);
  var BX = function (sx) {
    return fx(sx);
  };
  var BY = function (sy) {
    return fy(sy);
  };

  //CORP ZONE (scrolled to keep the attacked server in view when a run starts)
  var attackedCol = -1;
  for (var c = 0; c < cols.length; c++) if (cols[c].server && attackedServer == cols[c].server) attackedCol = c;
  var scrollX = Board.ScrollOffset(
    zoneContent,
    zoneView,
    attackedCol < 0 ? null : [attackedCol * S.colStep * cs, attackedCol * S.colStep * cs + S.col * cs],
    attackedCol
  );
  var zoneLeft = S.margin - scrollX;
  var zoneCards = (placer.track = []);
  var zoneServers = [];
  Board.Into("zone");
  var plinthTop = corpZoneTop + S.plinthY;
  var plinthH = plinthBottom - S.plinthY;
  var cardTop = corpZoneTop + S.cardY;
  var colW = S.col * cs;
  var attackedServerGlow = { x: 0, y: 0 };
  corp.newRemoteSlot = { xStart: -1e9, xEnd: -1e9, yStart: -1e9, yEnd: -1e9, xCentre: -1e9, yCentre: -1e9, selectorScaleY: 1 };
  for (var c = 0; c < cols.length; c++) {
    var col = cols[c];
    var x = zoneLeft + c * S.colStep * cs;
    var cx = x + 0.5 * colW;
    var attacked = col.server && attackedServer == col.server;
    Board.Plinth(BX(x), BY(plinthTop), colW * U, plinthH * U, attacked ? { colour: 0xef6a4f, alpha: 0.6 } : null);
    if (col.kind !== "empty")
      Board.Label(BX(x + 6 * cs), BY(corpZoneTop + S.labelY), col.label, col.count, { scale: cs, colour: attacked ? 0xef6a4f : null });
    var y = cardTop;
    var tileForm = function (hh, zoom, top) {
      return { kind: "tile", w: colW, h: hh * cs, zoom: zoom || 1, top: (top || 13) * cs };
    };
    if (col.kind === "archives") {
      if (corp.archives.cards.length == 0) Board.Slot(BX(x), BY(y), colW * U, 60 * cs * U);
      pile(corp.archives.cards, cx, y + 30 * cs, tileForm(60), corp.archives.cards.length);
    } else if (col.kind === "rnd") {
      pile(corp.RnD.cards, cx, y + 60 * cs, { kind: "pile", w: colW, h: 120 * cs, back: "card" }, corp.RnD.cards.length);
    } else if (col.kind === "hq") {
      put(corp.identityCard, cx, y + 60 * cs, tileForm(120, 1.5, 28));
    } else if (col.kind === "remote") {
      if (col.server.root.length > 0) {
        var main = col.server.root[0];
        put(main, cx, y + 60 * cs, tileForm(120, 1.5, 28));
      } else Board.Slot(BX(x), BY(y), colW * U, 120 * cs * U);
    } else if (col.kind === "score") {
      for (var i = 0; i < col.cards.length; i++) put(col.cards[i], cx, y + (30 + 22 * i) * cs, tileForm(60));
    } else if (col.kind === "new") {
      Board.Slot(BX(x), BY(y), colW * U, 120 * cs * U);
    }
    y += col.topH * cs;
    //upgrades and further root cards as strips
    if (col.upgrades) {
      for (var i = 0; i < col.upgrades.length; i++) {
        y += S.stripGap * cs;
        put(col.upgrades[i], cx, y + 0.5 * S.strip * cs, tileForm(S.strip));
        y += S.strip * cs;
      }
    }
    //ice: innermost first, so the outermost (closest to the runner) is lowest
    if (col.server && col.server.ice.length > 0) {
      var n = col.server.ice.length;
      y += S.stripGap * cs;
      for (var i = 0; i < n; i++) {
        put(col.server.ice[i], cx, y + 0.5 * S.strip * cs, { kind: "ice", w: colW, h: S.strip * cs, zoom: 1, top: 46 * cs });
        if (i < n - 1) y += iceStep(n) * cs;
      }
      y += S.strip * cs;
    }
    //hit areas for choosing and dragging to servers, in field units (screen order for the corp view is handled by
    //mapping both corners)
    var x0 = fx(x - 0.5 * (S.colStep - S.col) * cs);
    var x1 = fx(x + colW + 0.5 * (S.colStep - S.col) * cs);
    var y0 = fy(plinthTop);
    var y1 = fy(plinthTop + plinthH);
    if (corpView) {
      var t = w - x1;
      x1 = w - x0;
      x0 = t;
      t = h - y1;
      y1 = h - y0;
      y0 = t;
    }
    var geometry = {
      xStart: x0,
      xEnd: x1,
      yStart: y0,
      yEnd: y1,
      yCards: corpView ? h - fy(cardTop) : fy(cardTop),
      yCentre: corpView ? h - fy(cardTop + 60 * cs) : fy(cardTop + 60 * cs),
      xCentre: 0.5 * (x0 + x1),
      selectorScaleY: (y1 - y0) / 44.0,
    };
    if (col.server) {
      Object.assign(col.server, geometry);
      zoneServers.push(col.server);
      if (attacked) {
        attackedServerGlow.x = geometry.xCentre;
        attackedServerGlow.y = geometry.yCentre;
      }
    } else if (col.kind === "new") {
      corp.newRemoteSlot = geometry;
      zoneServers.push(geometry);
    }
  }
  Board.Into("main");
  Board.ScrollZone({
    left: fx(0),
    right: fx(S.width),
    top: fy(corpZoneTop),
    bottom: fy(plinthTop + plinthH),
    content: zoneContent,
    view: zoneView,
    cards: zoneCards,
    servers: zoneServers,
    mirror: corpView,
  });
  Board.UpdateFades();
  placer.track = null;
  cardRenderer.archivesIndicator.y = corp.archives.yCentre;
  if (corpView) cardRenderer.newRemoteIndicator.y = corp.newRemoteSlot.yCentre;
  cardRenderer.serverSelector.scale.y = corp.archives.selectorScaleY;

  //DIVIDER (shortened on the right while the corp's pool counters sit on it)
  var poolRoom = 125;
  Board.Divider(BX(S.margin), BX(S.width - S.margin - poolRoom), BY(dividerY));

  //RUNNER ZONE
  var rx = R.rigX;
  var labelX = S.margin + 6;
  Board.Label(BX(labelX), BY(runnerTop + R.labelY), "Identity");
  put(runner.identityCard, S.margin + 43, runnerTop + R.idY + 0.5 * R.idH, { kind: "tile", w: 86, h: R.idH, zoom: 1.5, top: 28 });
  Board.Label(BX(labelX), BY(runnerTop + R.stackLabelY), "Stack", runner.stack.length);
  pile(runner.stack, S.margin + 43, runnerTop + R.stackY + 0.5 * R.stackH, { kind: "pile", w: 86, h: R.stackH, back: "pile" });
  runner.stack.xStart = fx(S.margin);
  runner.stack.xEnd = fx(S.margin + 86);
  runner.stack.yCards = fy(runnerTop + R.stackY);
  Board.Label(BX(labelX), BY(runnerTop + R.heapLabelY), "Heap", runner.heap.length);
  if (runner.heap.length == 0) Board.Slot(BX(S.margin), BY(runnerTop + R.heapY), 86 * U, R.heapH * U);
  pile(runner.heap, S.margin + 43, runnerTop + R.heapY + 0.5 * R.heapH, { kind: "tile", w: 86, h: R.heapH, zoom: 1, top: 13, dim: true });
  runner.heap.xStart = fx(S.margin);
  runner.heap.xEnd = fx(S.margin + 86);
  runner.heap.yCards = fy(runnerTop + R.heapY);
  if (corpView) {
    runner.stack.xStart = w - fx(S.margin + 86);
    runner.stack.xEnd = w - fx(S.margin);
    runner.stack.yCards = h - fy(runnerTop + R.stackY + R.stackH);
    runner.heap.xStart = w - fx(S.margin + 86);
    runner.heap.xEnd = w - fx(S.margin);
    runner.heap.yCards = h - fy(runnerTop + R.heapY + R.heapH);
  }

  var rows = [
    { label: "Programs", cards: runner.rig.programs },
    { label: "Hardware", cards: runner.rig.hardware, extra: "· MU " + InstalledMemoryCost() + "/" + MemoryUnits() },
    { label: "Resources", cards: runner.rig.resources },
  ];
  var tile = R.tile;
  for (var r = 0; r < rows.length; r++) {
    var row = rows[r];
    var label = Board.Label(BX(rx + 6), BY(runnerTop + R.rowLabelY[r]), row.label, row.cards.length || "");
    if (row.extra) Board.Label(label.x + label.width + 8 * U, BY(runnerTop + R.rowLabelY[r]), row.extra);
    var n = row.cards.length;
    var step = n > 1 ? Math.min(R.tileStep, (R.rigRight - rx - tile.w) / (n - 1)) : R.tileStep;
    var ty = runnerTop + R.rowY[r];
    for (var i = 0; i < n; i++) put(row.cards[i], rx + tile.w / 2 + step * i, ty + tile.h / 2, { kind: "tile", w: tile.w, h: tile.h, zoom: 1, top: 13, stripe: true });
    //an empty slot where the next card would go, while the row has room
    if (n < 3) Board.Slot(BX(rx + step * n), BY(ty), tile.w * U, tile.h * U);
  }

  //RESOLVING cards: over the middle of the runner zone, the size of a hand card
  var midY = corpView ? corpZoneTop + 0.5 * plinthBottom : runnerTop + 0.5 * R.height;
  var resolving = runner.resolvingCards.concat(corp.resolvingCards);
  for (var i = 0; i < resolving.length; i++) {
    var off = (i - 0.5 * (resolving.length - 1)) * 40;
    put(resolving[i], 0.5 * S.width + off, midY, { kind: "card", w: S.hand.w });
  }

  //HANDS: the viewer's fanned at the bottom; the opponent's off screen above unless it holds a choice (accessing HQ)
  var fan = function (cards, centreY, cardW, flip) {
    var n = cards.length;
    if (n == 0) return;
    var step = n > 1 ? Math.min(S.hand.maxStep * cardW / S.hand.w, (S.hand.spread * cardW) / S.hand.w / (n - 1)) : 0;
    var tilt = n > 1 ? Math.min(S.hand.maxTilt, S.hand.totalTilt / (n - 1)) : 0;
    var half = 0.5 * (n - 1);
    for (var i = 0; i < n; i++) {
      var k = i - half;
      var lower = half > 0 ? S.hand.lower * (k / half) * (k / half) : 0;
      put(cards[i], 0.5 * S.width + k * step, centreY + (flip ? -lower : lower), { kind: "card", w: cardW }, (flip ? -1 : 1) * k * tilt);
    }
  };
  var mine = corpView ? corp.HQ.cards : runner.grip;
  var theirs = corpView ? runner.grip : corp.HQ.cards;
  Board.Label(BX(labelX), BY(handLabelY), corpView ? "HQ" : "Grip", mine.length + " / " + MaxHandSize(viewingPlayer));
  fan(mine, handTop + 0.5 * S.hand.h, S.hand.w, false);
  if (HandHasChoices(theirs)) fan(theirs, corpView ? playH - 160 : 90, 86, true);
  else for (var i = 0; i < theirs.length; i++) put(theirs[i], 0.5 * S.width, corpView ? playH + 260 : -260, { kind: "card", w: 86 });
  Board.End();

  //server labels and tutorial text over the field but under hands and resolving cards
  cardRenderer.serverText.rotation = corpView ? Math.PI : 0;
  cardRenderer.layers.cards.addChild(cardRenderer.serverText);
  cardRenderer.tutorialText.x = corpView ? w - 15 : 15;
  cardRenderer.tutorialText.y = corpView ? h - fy(midY) : fy(midY);
  cardRenderer.tutorialText.rotation = corpView ? Math.PI : 0;
  if (URIParameter("t") === "1") cardRenderer.layers.cards.addChild(cardRenderer.tutorialText);

  //dragging a hand card up past the hand's top edge plays it (pixi_playThreshold counts from the bottom for the
  //runner and from the top for the corp, in field units)
  pixi_playY = h - fy(handTop - 12);

  //pool counters until the status strip carries them: corp's along the right of the divider, runner's beside the
  //grip label
  var corpPoolX = fx(S.width - S.margin);
  var corpPoolY = fy(dividerY);
  var runnerPoolX = fx(150);
  var runnerPoolY = fy(handLabelY + 6);
  return {
    w: w,
    h: h,
    corpCounters: corpView ? { right: w - fx(S.width - S.margin - poolRoom), y: h - corpPoolY } : { right: corpPoolX, y: corpPoolY },
    runnerCounters: corpView ? { left: w - runnerPoolX - 0, y: h - fy(runnerTop + 8) } : { left: runnerPoolX, y: runnerPoolY },
    attackedServerGlow: attackedServerGlow,
  };
}

//Landscape geometry in spec px (docs/design.md §6 Board, landscape 915x412): the corp's servers as rows across the
//left 55% with ice to the right of each server card, the runner's rows on the right 45%, a vertical divider between,
//and the hand fanned along the bottom.
var LandscapeSpec = {
  width: 915,
  margin: 16,
  split: 503, //right edge of the corp zone (55%)
  runnerLeft: 527,
  rowsTop: 10,
  row: 40, //row height: server cards, ice and rig tiles are 40 tall
  rowStep: 48,
  labelW: 100, //row labels in the left of each zone
  card: 60, //server card and pile width
  ice: 64,
  iceStep: 68,
  tile: 64,
  tileStep: 70,
  hand: { w: 88, h: 123, room: 104, gap: 12, maxStep: 48, spread: 260, maxTilt: 5, totalTilt: 24, lower: 12 },
};

function ApplyLandscapeLayout(L) {
  var corpView = viewingPlayer == corp;
  var U = Board.U;
  var S = LandscapeSpec;
  var hud = MeasureHud();

  //CORP ROWS: centrals, remotes, score piles (and the new remote for the corp)
  var rows = [
    { kind: "archives", label: "Archives", count: corp.archives.cards.length, server: corp.archives, upgrades: corp.archives.root },
    { kind: "rnd", label: "R&D", count: corp.RnD.cards.length, server: corp.RnD, upgrades: corp.RnD.root },
    { kind: "hq", label: "HQ", count: corp.HQ.cards.length, server: corp.HQ, upgrades: corp.HQ.root },
  ];
  for (var i = 0; i < corp.remoteServers.length; i++) {
    var remote = corp.remoteServers[i];
    rows.push({ kind: "remote", label: "Server " + (i + 1), server: remote, upgrades: remote.root.slice(1) });
  }
  if (corp.scoreArea.length > 0) rows.push({ kind: "score", label: "Scored", count: AgendaPoints(corp), cards: corp.scoreArea });
  if (runner.scoreArea.length > 0) rows.push({ kind: "score", label: "Stolen", count: AgendaPoints(runner), cards: runner.scoreArea });
  if (corpView) rows.push({ kind: "new", label: "New server" });
  var nRows = Math.max(rows.length, 4); //the runner side always has four rows
  var rowsH = S.rowsTop + nRows * S.rowStep;
  var content = rowsH + S.hand.gap + S.hand.room;

  //FIT
  var availW = Math.max(window.innerWidth - hud.side, 1);
  var availH = Math.max(window.innerHeight - hud.top - hud.bottom, 1);
  var fit = Math.min(availW / S.width, availH / content, 2);
  var size = FitField(fit);
  var w = size.w;
  var h = size.h;
  var ox = 0.5 * (availW / fit - S.width);
  var playH = availH / fit;
  var top0 = hud.top * fieldZoom;
  var fx = function (sx) {
    return (ox + sx) * U;
  };
  var fy = function (sy) {
    return top0 + sy * U;
  };
  var placer = BoardPlacer(corpView, w, h, fx, fy);
  var put = placer.put;
  var pile = placer.pile;
  Board.Begin(true);
  Board.Orient(w, h, corpView);
  var flip = function (x0, y0, x1, y1) {
    //a screen rectangle as a server's hit area in field units
    var g = { xStart: fx(x0), xEnd: fx(x1), yStart: fy(y0), yEnd: fy(y1) };
    if (corpView) g = { xStart: w - g.xEnd, xEnd: w - g.xStart, yStart: h - g.yEnd, yEnd: h - g.yStart };
    g.xCentre = 0.5 * (g.xStart + g.xEnd);
    g.yCentre = 0.5 * (g.yStart + g.yEnd);
    g.yCards = g.yStart;
    g.selectorScaleY = (g.yEnd - g.yStart) / 44.0;
    return g;
  };
  var tile = function (kind, tw, zoom, top, extra) {
    //crop offsets are tuned at 86px wide; scale them to this width
    return Object.assign({ kind: kind, w: tw, h: S.row, zoom: zoom || 1, top: ((top === undefined ? 13 : top) * tw) / 86 }, extra || {});
  };

  var attackedServerGlow = { x: 0, y: 0 };
  corp.newRemoteSlot = { xStart: -1e9, xEnd: -1e9, yStart: -1e9, yEnd: -1e9, xCentre: -1e9, yCentre: -1e9, selectorScaleY: 1 };
  var cardX = S.margin + S.labelW + 4;
  for (var r = 0; r < rows.length; r++) {
    var row = rows[r];
    var y = S.rowsTop + r * S.rowStep;
    var cy = y + 0.5 * S.row;
    var attacked = row.server && attackedServer == row.server;
    Board.Plinth(fx(S.margin - 4), fy(y - 4), (S.split - S.margin + 8) * U, (S.row + 8) * U, attacked ? { colour: 0xef6a4f, alpha: 0.6 } : null);
    Board.Label(fx(S.margin + 2), fy(cy - 6), row.label, row.count, { colour: attacked ? 0xef6a4f : null });
    var x = cardX;
    var cx = x + 0.5 * S.card;
    if (row.kind === "archives") {
      if (corp.archives.cards.length == 0) Board.Slot(fx(x), fy(y), S.card * U, S.row * U);
      pile(corp.archives.cards, cx, cy, tile("tile", S.card), corp.archives.cards.length);
    } else if (row.kind === "rnd") {
      pile(corp.RnD.cards, cx, cy, tile("pile", S.card, 1, 13, { back: "card" }), corp.RnD.cards.length);
    } else if (row.kind === "hq") {
      put(corp.identityCard, cx, cy, tile("tile", S.card, 1.5, 28));
    } else if (row.kind === "remote") {
      if (row.server.root.length > 0) put(row.server.root[0], cx, cy, tile("tile", S.card, 1.5, 28));
      else Board.Slot(fx(x), fy(y), S.card * U, S.row * U);
    } else if (row.kind === "score") {
      var step = Math.min(S.card + 4, (S.split - x - S.card) / Math.max(1, row.cards.length - 1));
      for (var i = 0; i < row.cards.length; i++) put(row.cards[i], cx + i * step, cy, tile("tile", S.card));
    } else if (row.kind === "new") {
      Board.Slot(fx(x), fy(y), S.card * U, S.row * U);
    }
    x += S.card;
    if (row.upgrades) {
      for (var i = 0; i < row.upgrades.length; i++) {
        x += 4;
        put(row.upgrades[i], x + 0.5 * S.card, cy, tile("tile", S.card));
        x += S.card;
      }
    }
    //ice: innermost next to the server, the outermost (closest to the runner's side) furthest right
    if (row.server && row.server.ice.length > 0) {
      var n = row.server.ice.length;
      x += 8;
      var iceStep = n > 1 ? Math.min(S.iceStep, (S.split - x - S.ice) / (n - 1)) : S.iceStep;
      for (var i = 0; i < n; i++) put(row.server.ice[i], x + 0.5 * S.ice + i * iceStep, cy, tile("ice", S.ice, 1, 46));
    }
    var g = flip(S.margin - 4, y - 4, S.split + 4, y + S.row + 4);
    if (row.server) {
      Object.assign(row.server, g);
      if (attacked) {
        attackedServerGlow.x = g.xCentre;
        attackedServerGlow.y = g.yCentre;
      }
    } else if (row.kind === "new") corp.newRemoteSlot = g;
  }
  cardRenderer.archivesIndicator.y = corp.archives.yCentre;
  if (corpView) cardRenderer.newRemoteIndicator.y = corp.newRemoteSlot.yCentre;
  cardRenderer.serverSelector.scale.y = corp.archives.selectorScaleY;

  //DIVIDER between the zones
  var splitX = 0.5 * (S.split + S.runnerLeft);
  Board.Rule(fx(splitX), fy(S.rowsTop - 4), fx(splitX), fy(S.rowsTop + nRows * S.rowStep - 4));

  //RUNNER ROWS: identity with stack and heap, then the rig
  var rl = S.runnerLeft;
  var tx = rl + S.labelW + 4;
  var right = S.width - S.margin;
  var y = S.rowsTop;
  var cy = y + 0.5 * S.row;
  Board.Plinth(fx(rl - 4), fy(y - 4), (right - rl + 8) * U, (S.row + 8) * U);
  Board.Label(fx(rl + 2), fy(cy - 6), "Identity");
  put(runner.identityCard, tx + 0.5 * S.tile, cy, tile("tile", S.tile, 1.5, 28));
  var stackX = tx + S.tileStep + 12;
  pile(runner.stack, stackX + 0.5 * S.tile, cy, tile("pile", S.tile, 1, 13, { back: "pile" }), runner.stack.length);
  var heapX = stackX + S.tileStep;
  if (runner.heap.length == 0) Board.Slot(fx(heapX), fy(y), S.tile * U, S.row * U);
  pile(runner.heap, heapX + 0.5 * S.tile, cy, tile("tile", S.tile, 1, 13, { dim: true }), runner.heap.length);
  runner.stack.xStart = fx(stackX);
  runner.stack.xEnd = fx(stackX + S.tile);
  runner.stack.yCards = fy(y);
  runner.heap.xStart = fx(heapX);
  runner.heap.xEnd = fx(heapX + S.tile);
  runner.heap.yCards = fy(y);
  if (corpView) {
    runner.stack.xStart = w - fx(stackX + S.tile);
    runner.stack.xEnd = w - fx(stackX);
    runner.stack.yCards = h - fy(y + S.row);
    runner.heap.xStart = w - fx(heapX + S.tile);
    runner.heap.xEnd = w - fx(heapX);
    runner.heap.yCards = h - fy(y + S.row);
  }
  var rig = [
    { label: "Programs", cards: runner.rig.programs },
    { label: "Hardware", cards: runner.rig.hardware, sub: "MU " + InstalledMemoryCost() + "/" + MemoryUnits() },
    { label: "Resources", cards: runner.rig.resources },
  ];
  for (var r = 0; r < rig.length; r++) {
    var row = rig[r];
    y = S.rowsTop + (r + 1) * S.rowStep;
    cy = y + 0.5 * S.row;
    Board.Plinth(fx(rl - 4), fy(y - 4), (right - rl + 8) * U, (S.row + 8) * U);
    Board.Label(fx(rl + 2), fy(row.sub ? cy - 12 : cy - 6), row.label, row.cards.length || "");
    if (row.sub) Board.Label(fx(rl + 2), fy(cy + 2), row.sub);
    var n = row.cards.length;
    var step = n > 1 ? Math.min(S.tileStep, (right - tx - S.tile) / (n - 1)) : S.tileStep;
    for (var i = 0; i < n; i++) put(row.cards[i], tx + 0.5 * S.tile + i * step, cy, tile("tile", S.tile, 1, 13, { stripe: true }));
    if (n * S.tileStep + S.tile <= right - tx) Board.Slot(fx(tx + n * step), fy(y), S.tile * U, S.row * U);
  }

  //RESOLVING cards over the middle of the board
  var midY = S.rowsTop + 0.5 * nRows * S.rowStep;
  var resolving = runner.resolvingCards.concat(corp.resolvingCards);
  for (var i = 0; i < resolving.length; i++) {
    var off = (i - 0.5 * (resolving.length - 1)) * 40;
    put(resolving[i], 0.5 * S.width + off, midY, { kind: "card", w: S.hand.w });
  }

  //HANDS along the bottom; the lowest part of the cards runs under the dock
  var handTop = Math.max(rowsH + S.hand.gap, playH - S.hand.room);
  var fan = function (cards, centreY, cardW, up) {
    var n = cards.length;
    if (n == 0) return;
    var step = n > 1 ? Math.min(S.hand.maxStep * (cardW / S.hand.w), (S.hand.spread * cardW) / S.hand.w / (n - 1)) : 0;
    var tilt = n > 1 ? Math.min(S.hand.maxTilt, S.hand.totalTilt / (n - 1)) : 0;
    var half = 0.5 * (n - 1);
    for (var i = 0; i < n; i++) {
      var k = i - half;
      var lower = half > 0 ? S.hand.lower * (k / half) * (k / half) : 0;
      put(cards[i], 0.5 * S.width + k * step, centreY + (up ? -lower : lower), { kind: "card", w: cardW }, (up ? -1 : 1) * k * tilt);
    }
  };
  var mine = corpView ? corp.HQ.cards : runner.grip;
  var theirs = corpView ? runner.grip : corp.HQ.cards;
  var handLabel = Board.Label(fx(S.margin + 2), fy(handTop + 4), corpView ? "HQ" : "Grip", mine.length + " / " + MaxHandSize(viewingPlayer));
  fan(mine, handTop + 0.5 * S.hand.h, S.hand.w, false);
  if (HandHasChoices(theirs)) fan(theirs, midY, 72, true);
  else for (var i = 0; i < theirs.length; i++) put(theirs[i], 0.5 * S.width, -200, { kind: "card", w: 72 });
  Board.End();

  cardRenderer.serverText.rotation = corpView ? Math.PI : 0;
  cardRenderer.layers.cards.addChild(cardRenderer.serverText);
  cardRenderer.tutorialText.x = corpView ? w - fx(S.margin) : fx(S.margin);
  cardRenderer.tutorialText.y = corpView ? h - fy(midY) : fy(midY);
  cardRenderer.tutorialText.rotation = corpView ? Math.PI : 0;
  if (URIParameter("t") === "1") cardRenderer.layers.cards.addChild(cardRenderer.tutorialText);

  pixi_playY = h - fy(handTop - 12);

  //pool counters until the status strip carries them: under the grip label, the corp's at the bottom right
  return {
    w: w,
    h: h,
    corpCounters: corpView ? { right: w - fx(S.width - S.margin - 130), y: h - fy(handTop + 30) } : { right: fx(S.width - S.margin), y: fy(handTop + 30) },
    runnerCounters: corpView ? { left: w - fx(S.margin + 130), y: h - fy(handTop + 30) } : { left: fx(S.margin + 10), y: fy(handTop + 30) },
    attackedServerGlow: attackedServerGlow,
  };
}
