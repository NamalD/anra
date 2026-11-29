//BOARD
//The Anra board frame (plinths, zone labels, divider, empty slots) and the art the board draws in code instead of
//loading: card backs, unrezzed ice, tile shadows and highlight rims. docs/design.md §6 Board has the geometry.
//
//Layout works in spec px, the CSS px of the 412x915 mockups (docs/mockups/board.html). Board.U converts them to field
//units: a full card at sprite scale 0.5 is 150 field units wide, which the spec draws 86px wide.
//Textures are drawn once per size on a 2D canvas (gradients, hatching and blurs that Pixi Graphics can't do cheaply)
//and cached, so nothing here costs anything per frame.

var Board = {
  U: 150 / 86,
  RES: 3, //canvas px per spec px for drawn textures (covers 2x screens at up to 1.5x board scale)
  layer: null,
  frame: null, //Graphics: plinths, divider, slot outlines
  labels: [], //pooled label texts, reused every Render
  labelsUsed: 0,

  //colours from docs/design.md §2 (hex, alpha)
  ink: 0xece6d6,
  factionColours: {
    anarch: "#e8784a",
    criminal: "#5b8be6",
    shaper: "#62c15e",
    "haas-bioroid": "#a070d0",
    jinteki: "#c9506a",
    nbn: "#f0d24a",
    "weyland consortium": "#5fa870",
    neutral: "#a7a9ac",
  },

  FactionColour: function (card) {
    var f = String((card && card.faction) || "neutral").toLowerCase();
    return this.factionColours[f] || this.factionColours.neutral;
  },

  //called once by the Renderer after its layers exist
  Init: function (renderer) {
    this.renderer = renderer;
    this.layer = new PIXI.Container();
    renderer.layers.bg.addChild(this.layer);
    this.frame = new PIXI.Graphics();
    this.layer.addChild(this.frame);
    //the corp zone scrolls sideways when its columns don't fit, so it has its own container
    this.zone = new PIXI.Container();
    this.zoneFrame = new PIXI.Graphics();
    this.zone.addChild(this.zoneFrame);
    this.layer.addChild(this.zone);
    this.Into("main");
    this.InitScroll(renderer);
    //labels and drawn textures use the web fonts: redraw them once the fonts have loaded (tiles redraw themselves,
    //since Board.fontsReady is part of what they show)
    if (document.fonts && document.fonts.load) {
      var self = this;
      Promise.all([
        document.fonts.load('11px "Marcellus"'),
        document.fonts.load('600 11px "Inter"'),
        document.fonts.load('700 11px "Inter"'),
      ]).then(function () {
        self.fontsReady = true;
        for (var key in self.drawn) {
          var d = self.drawn[key];
          d.draw(d.texture.baseTexture.source);
          d.texture.baseTexture.update();
        }
        for (var i = 0; i < self.labels.length; i++) {
          self.labels[i].nameText.dirty = true;
          self.labels[i].countText.dirty = true;
        }
      }, function () {});
    }
  },

  //start a new frame of zone art (called at the start of a layout)
  Begin: function (visible) {
    this.frame.clear();
    this.zoneFrame.clear();
    this.zone.x = 0;
    this.Into("main");
    this.labelsUsed = 0;
    this.layer.visible = this.over.visible = visible;
    this.layer.rotation = this.over.rotation = 0;
    this.fadeBand = null;
    this.fadeL.visible = this.fadeR.visible = false;
    this.scroll.max = 0;
    this.scroll.cards = [];
    this.scroll.servers = [];
    this.scrollHit.hitArea.width = 0;
  },

  //Board draws in screen terms: undo the corp view's half turn of the world for its layers
  Orient: function (w, h, corpView) {
    var layers = [this.layer, this.over];
    for (var i = 0; i < layers.length; i++) {
      layers[i].pivot.set(w * 0.5, h * 0.5);
      layers[i].position.set(w * 0.5, h * 0.5);
      layers[i].rotation = corpView ? Math.PI : 0;
    }
  },

  //hide pooled labels that weren't used this time
  End: function () {
    for (var i = this.labelsUsed; i < this.labels.length; i++) this.labels[i].visible = false;
  },

  //draw what follows into the corp zone (which scrolls) or the rest of the board
  Into: function (target) {
    this.g = target === "zone" ? this.zoneFrame : this.frame;
    this.target = target === "zone" ? this.zone : this.layer;
  },

  //CORP ZONE SCROLL. Past four columns (squeezed to 76px) the corp zone scrolls sideways behind a fade at either edge
  //and follows the attacked server (docs/design.md §6 Board). The layout registers the zone with ScrollZone; dragging
  //across the plinths pans the zone's art, its cards and its servers' hit areas, without a full Render.
  scroll: { x: 0, max: 0, moved: false, active: false, cards: [], servers: [], mirror: false },

  InitScroll: function (renderer) {
    var self = this;
    var sc = this.scroll;
    this.scrollHit = new PIXI.Container();
    this.scrollHit.hitArea = new PIXI.Rectangle(0, 0, 0, 0);
    this.scrollHit.interactive = true;
    this.layer.addChildAt(this.scrollHit, 0);
    //edge fades over the cards, in screen terms like this.layer
    this.over = new PIXI.Container();
    renderer.layers.fx.addChild(this.over);
    this.fadeL = new PIXI.Sprite(this.FadeTexture());
    this.fadeR = new PIXI.Sprite(this.FadeTexture());
    this.fadeR.scale.x = -1;
    this.over.addChild(this.fadeL);
    this.over.addChild(this.fadeR);
    var lastX = 0;
    var travelled = 0;
    this.scrollHit.on("pointerdown", function (e) {
      sc.moved = false;
      if (sc.max <= 0) return;
      sc.active = true;
      lastX = e.data.global.x;
      travelled = 0;
    });
    this.scrollHit.on("pointermove", function (e) {
      if (!sc.active) return;
      var dx = e.data.global.x - lastX;
      lastX = e.data.global.x;
      travelled += Math.abs(dx);
      if (travelled > 6 * self.U) sc.moved = true;
      self.ScrollBy(dx / self.U);
    });
    var end = function () {
      sc.active = false;
    };
    this.scrollHit.on("pointerup", end);
    this.scrollHit.on("pointerupoutside", end);
  },

  //true if the pointer gesture that just ended panned the corp zone (so it isn't also a tap on a server)
  ScrollConsumed: function () {
    return this.scroll.moved;
  },

  //o: { left, right, top, bottom } of the visible band in screen field units, content width (spec px), the cards and
  //servers placed in it, mirror (corp view: the field runs the other way), follow (spec px range to keep in view)
  ScrollZone: function (o) {
    var sc = this.scroll;
    sc.max = Math.max(0, o.content - o.view);
    sc.cards = o.cards;
    sc.servers = o.servers;
    sc.mirror = o.mirror;
    this.scrollHit.hitArea.x = o.left;
    this.scrollHit.hitArea.y = o.top;
    this.scrollHit.hitArea.width = sc.max > 0 ? o.right - o.left : 0;
    this.scrollHit.hitArea.height = o.bottom - o.top;
    this.fadeBand = o;
  },

  //the scroll offset (spec px) for this layout: clamped, and moved to show `follow` (a column's [from, to] in zone
  //spec px) when that changes, e.g. a new run
  ScrollOffset: function (content, view, follow, followKey) {
    var sc = this.scroll;
    var max = Math.max(0, content - view);
    if (follow && followKey !== sc.followKey) {
      if (follow[0] < sc.x) sc.x = follow[0];
      else if (follow[1] > sc.x + view) sc.x = follow[1] - view;
    }
    sc.followKey = followKey;
    sc.x = Math.max(0, Math.min(max, sc.x));
    return sc.x;
  },

  ScrollBy: function (dx) {
    var sc = this.scroll;
    var nx = Math.max(0, Math.min(sc.max, sc.x - dx));
    var d = (sc.x - nx) * this.U; //screen field units to the right
    if (!d) return;
    sc.x = nx;
    this.zone.x += d;
    var m = sc.mirror ? -1 : 1;
    for (var i = 0; i < sc.cards.length; i++) {
      var r = sc.cards[i];
      r.destinationPosition.x += m * d;
      r.storedPosition.x += m * d;
      if (!r.zoomed) r.sprite.x += m * d;
    }
    for (var i = 0; i < sc.servers.length; i++) {
      var sv = sc.servers[i];
      sv.xStart += m * d;
      sv.xEnd += m * d;
      sv.xCentre += m * d;
    }
    this.UpdateFades();
  },

  //fades at whichever edge has columns beyond it
  UpdateFades: function () {
    var b = this.fadeBand;
    var sc = this.scroll;
    if (!b) return;
    var fw = 24 * this.U;
    var h = b.bottom - b.top;
    this.fadeL.visible = sc.x > 0.5;
    this.fadeR.visible = sc.x < sc.max - 0.5;
    this.fadeL.x = b.left;
    this.fadeR.x = b.right;
    this.fadeL.y = this.fadeR.y = b.top;
    this.fadeL.width = fw;
    this.fadeR.width = -fw;
    this.fadeL.height = this.fadeR.height = h;
  },

  //field colour to transparent, left to right
  FadeTexture: function () {
    return this.Cached("fade", function (canvas) {
      var c = canvas || document.createElement("canvas");
      c.width = 32;
      c.height = 4;
      var ctx = c.getContext("2d");
      var g = ctx.createLinearGradient(0, 0, 32, 0);
      g.addColorStop(0, "rgba(11,16,23,1)");
      g.addColorStop(1, "rgba(11,16,23,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 32, 4);
      return c;
    });
  },

  //all positions and sizes in field units
  Plinth: function (x, y, w, h, framed) {
    this.g.lineStyle(0);
    this.g.beginFill(this.ink, 0.028);
    this.g.drawRoundedRect(x, y, w, h, 6 * this.U);
    this.g.endFill();
    if (framed) {
      this.g.lineStyle(1.5 * this.U, framed.colour, framed.alpha);
      this.g.drawRoundedRect(x, y, w, h, 6 * this.U);
      this.g.lineStyle(0);
    }
  },

  //dashed 1px outline for an empty slot
  Slot: function (x, y, w, h) {
    var dash = 4 * this.U;
    var gap = 3 * this.U;
    var r = 5 * this.U;
    this.g.lineStyle(1 * this.U, this.ink, 0.16);
    var edge = function (g, x1, y1, x2, y2) {
      var len = Math.sqrt((x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1));
      var dx = (x2 - x1) / len;
      var dy = (y2 - y1) / len;
      for (var d = 0; d < len; d += dash + gap) {
        var e = Math.min(d + dash, len);
        g.moveTo(x1 + dx * d, y1 + dy * d);
        g.lineTo(x1 + dx * e, y1 + dy * e);
      }
    };
    edge(this.g, x + r, y, x + w - r, y);
    edge(this.g, x + w, y + r, x + w, y + h - r);
    edge(this.g, x + w - r, y + h, x + r, y + h);
    edge(this.g, x, y + h - r, x, y + r);
    this.g.lineStyle(0);
  },

  //hairline rule that fades at both ends with a small diamond in the middle (.rule), from (ax, ay) to (bx, by)
  Rule: function (ax, ay, bx, by) {
    var U = this.U;
    var g = this.g;
    var len = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
    var ux = (bx - ax) / len;
    var uy = (by - ay) / len;
    var pt = function (d) {
      return { x: ax + ux * d, y: ay + uy * d };
    };
    var line = function (d1, d2, alpha) {
      var p1 = pt(d1);
      var p2 = pt(d2);
      g.lineStyle(1 * U, Board.ink, alpha);
      g.moveTo(p1.x, p1.y);
      g.lineTo(p2.x, p2.y);
    };
    var mid = 0.5 * len;
    var gap = 10 * U;
    var fade = 0.18 * (mid - gap);
    var steps = 12;
    for (var i = 0; i < steps; i++) {
      var alpha = (0.16 * (i + 0.5)) / steps;
      line((fade * i) / steps, (fade * (i + 1)) / steps, alpha);
      line(len - (fade * (i + 1)) / steps, len - (fade * i) / steps, alpha);
    }
    line(fade, mid - gap, 0.16);
    line(mid + gap, len - fade, 0.16);
    var c = pt(mid);
    var d = 2.5 * Math.SQRT2 * U;
    g.lineStyle(1 * U, this.ink, 0.42);
    g.moveTo(c.x, c.y - d);
    g.lineTo(c.x + d, c.y);
    g.lineTo(c.x, c.y + d);
    g.lineTo(c.x - d, c.y);
    g.lineTo(c.x, c.y - d);
    g.lineStyle(0);
  },

  Divider: function (x1, x2, y) {
    this.Rule(x1, y, x2, y);
  },

  //Marcellus 11px .18em uppercase label, with an optional count in --text-2 (.zone-label b)
  Label: function (x, y, text, count, opts) {
    opts = opts || {};
    var scale = (opts.scale || 1) * this.U;
    var item = this.labels[this.labelsUsed];
    if (!item) {
      item = new PIXI.Container();
      var style = {
        fontFamily: "Marcellus, Georgia, serif",
        fontSize: 11,
        letterSpacing: 1.98,
        fill: "#ece6d6",
      };
      item.nameText = new PIXI.Text("", style);
      item.countText = new PIXI.Text("", style);
      item.addChild(item.nameText);
      item.addChild(item.countText);
      this.labels.push(item);
    }
    if (item.parent !== this.target) this.target.addChild(item);
    this.labelsUsed++;
    item.visible = true;
    item.nameText.text = String(text).toUpperCase();
    item.nameText.alpha = opts.colour ? 1 : 0.56;
    item.nameText.tint = opts.colour || 0xffffff;
    item.countText.text = count === undefined || count === null || count === "" ? "" : String(count);
    item.countText.alpha = 0.72;
    item.countText.x = item.nameText.width + 5;
    item.scale.x = item.scale.y = scale;
    item.x = x;
    item.y = y;
    item.rotation = opts.rotation || 0;
    return item;
  },

  //CANVAS TEXTURES

  //a canvas w x h spec px (or reuse `canvas`), with its context scaled to spec px
  Canvas: function (w, h, canvas) {
    var c = canvas || document.createElement("canvas");
    c.width = Math.ceil(w * this.RES);
    c.height = Math.ceil(h * this.RES);
    var ctx = c.getContext("2d");
    ctx.setTransform(this.RES, 0, 0, this.RES, 0, 0);
    return { canvas: c, ctx: ctx };
  },

  RoundRect: function (ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  },

  //a texture drawn once by draw(canvas) and kept; redrawn in place when the fonts arrive
  drawn: {},
  Cached: function (key, draw) {
    var d = this.drawn[key];
    if (!d) {
      d = { draw: draw, texture: PIXI.Texture.fromCanvas(draw(null)) };
      this.drawn[key] = d;
    }
    return d.texture;
  },

  //16px glyphs from engine/style.css (--icon-*), stroked at the given size
  glyphPaths: {
    barrier: ["M2 3.5h12M2 8h12M2 12.5h12M5 3.5V8M11 3.5V8M8 8v4.5"],
    codegate: ["M6 3L2.5 8 6 13M10 3l3.5 5L10 13"],
    sentry: ["M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z", "M10 8a2 2 0 1 1-4 0a2 2 0 1 1 4 0z"],
    lock: ["M4.5 7h7a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z", "M5.5 7V5a2.5 2.5 0 0 1 5 0v2"],
    sub: ["M3.5 2.5v8h8", "M8.5 7.5l3 3-3 3"],
  },
  Glyph: function (ctx, name, x, y, size, colour) {
    var paths = this.glyphPaths[name];
    if (!paths || typeof Path2D === "undefined") return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 16, size / 16);
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (var i = 0; i < paths.length; i++) ctx.stroke(new Path2D(paths[i]));
    ctx.restore();
  },

  //the sigil: ring, diamond and dot (.back .sigil)
  Sigil: function (ctx, cx, cy, size, alpha) {
    var s = size / 64;
    ctx.save();
    ctx.translate(cx - size / 2, cy - size / 2);
    ctx.scale(s, s);
    ctx.strokeStyle = "rgba(236,230,214," + alpha + ")";
    ctx.fillStyle = "rgba(236,230,214," + alpha + ")";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(32, 32, 24, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(32, 12);
    ctx.lineTo(52, 32);
    ctx.lineTo(32, 52);
    ctx.lineTo(12, 32);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(32, 32, 3, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();
  },

  //code-drawn card back (.back.corp / .back.runner), w x h spec px.
  //kind: "card" (sigil 46%, side word on tall backs), "pile" (stack: smaller sigil), "ice" (unrezzed strip: lock and UNREZZED)
  BackTexture: function (isCorp, w, h, kind) {
    var key = "back:" + (isCorp ? "c" : "r") + ":" + w + "x" + h + ":" + kind;
    var self = this;
    return this.Cached(key, function (canvas) {
      var cv = self.Canvas(w, h, canvas);
      var ctx = cv.ctx;
      var r = 5;
      ctx.save();
      self.RoundRect(ctx, 0, 0, w, h, r);
      ctx.clip();
      //160deg gradient
      var g = ctx.createLinearGradient(w * 0.33, 0, w * 0.67, h);
      if (isCorp) {
        g.addColorStop(0, "#14212f");
        g.addColorStop(1, "#0b131c");
      } else {
        g.addColorStop(0, "#261b16");
        g.addColorStop(1, "#140e0b");
      }
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      //hatching: a grid for the corp, diagonals for the runner
      ctx.lineWidth = 1;
      if (kind !== "ice") {
        if (isCorp) {
          ctx.strokeStyle = "rgba(110,152,200,.08)";
          ctx.beginPath();
          for (var x = 0.5; x < w; x += 6) {
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
          }
          for (var y = 0.5; y < h; y += 6) {
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
          }
          ctx.stroke();
        } else {
          ctx.strokeStyle = "rgba(210,144,95,.09)";
          ctx.beginPath();
          for (var d = -h; d < w + h; d += 5) {
            ctx.moveTo(d, 0);
            ctx.lineTo(d + h, h);
          }
          ctx.stroke();
        }
      }
      if (kind === "ice") {
        var word = "UNREZZED";
        ctx.font = '11px "Marcellus", Georgia, serif';
        //.18em tracking, tightened if the strip is too narrow for it
        var spacing = 1.98;
        if ("letterSpacing" in ctx) ctx.letterSpacing = spacing + "px";
        var tw = ctx.measureText(word).width;
        while ("letterSpacing" in ctx && spacing > 0.05 && 12 + 6 + tw > w - 6) {
          spacing -= 0.2;
          ctx.letterSpacing = spacing + "px";
          tw = ctx.measureText(word).width;
        }
        if (12 + 6 + tw > w - 4) {
          //too narrow for the word: the lock alone says it
          self.Glyph(ctx, "lock", w / 2 - 6, h / 2 - 6, 12, "rgba(236,230,214,.56)");
        } else {
          var sx = (w - 12 - 6 - tw) / 2;
          self.Glyph(ctx, "lock", sx, h / 2 - 6, 12, "rgba(236,230,214,.56)");
          ctx.fillStyle = "rgba(236,230,214,.56)";
          ctx.textBaseline = "middle";
          ctx.fillText(word, sx + 18, h / 2 + 0.5);
        }
      } else {
        //inner border
        ctx.strokeStyle = "rgba(236,230,214,.12)";
        self.RoundRect(ctx, 4.5, 4.5, w - 9, h - 9, 3);
        ctx.stroke();
        var sigil = (kind === "pile" ? 0.3 : 0.46) * w;
        self.Sigil(ctx, w / 2, h / 2, sigil, 0.5);
        if (h >= 100) {
          ctx.font = '9px "Marcellus", Georgia, serif';
          if ("letterSpacing" in ctx) ctx.letterSpacing = "2.7px";
          ctx.fillStyle = "rgba(236,230,214,.45)";
          ctx.textAlign = "center";
          ctx.textBaseline = "alphabetic";
          ctx.fillText(isCorp ? "CORP" : "RUNNER", w / 2 + 1.35, h * 0.93);
        }
      }
      ctx.restore();
      //outer hairline and top highlight
      ctx.strokeStyle = "rgba(236,230,214,.18)";
      self.RoundRect(ctx, 0.5, 0.5, w - 1, h - 1, r);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,.08)";
      ctx.beginPath();
      ctx.moveTo(r, 1.5);
      ctx.lineTo(w - r, 1.5);
      ctx.stroke();
      return cv.canvas;
    });
  },

  //the cost printed on a card (play, install or rez), or null
  PrintedCost: function (card) {
    if (typeof card.playCost !== "undefined") return card.playCost;
    if (typeof card.installCost !== "undefined") return card.installCost;
    if (typeof card.rezCost !== "undefined") return card.rezCost;
    return null;
  },

  //the glyph for an ice's first subtype
  IceGlyph: function (card) {
    var types = (card && card.subTypes) || [];
    if (types.includes("Barrier")) return "barrier";
    if (types.includes("Code Gate")) return "codegate";
    if (types.includes("Sentry")) return "sentry";
    return null;
  },

  //Paint one card's tile into its own canvas (o.w x o.h spec px): the art crop with rounded corners, inset hairline,
  //name strip (.tile .nm / .ice .nm with the type glyph), faction stripe, strength badge and pile count.
  //Face down, it paints the back with the count over it. The image is scaled to o.w * o.zoom spec px wide,
  //centred, and shifted up by o.top spec px, like the mockup's img margins.
  DrawTile: function (canvas, o) {
    var R = this.RES;
    var w = o.w;
    var h = o.h;
    canvas.width = Math.ceil(w * R);
    canvas.height = Math.ceil(h * R);
    var ctx = canvas.getContext("2d");
    ctx.setTransform(R, 0, 0, R, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var font = function (weight, size, family) {
      return weight + " " + size + "px " + family;
    };
    var inter = '"Inter", system-ui, sans-serif';
    if (!o.face) {
      ctx.drawImage(o.back, 0, 0, w, h);
    } else if (o.image && o.imageW === 300 && o.imageH === 421) {
      //no art: the service worker's text-card placeholder is 300x421 (mobile/sw.js cardSvg), so draw a text card
      o.textCard = true;
      this.DrawTextCard(ctx, o, font, inter);
    } else {
      ctx.save();
      this.RoundRect(ctx, 0, 0, w, h, 5);
      ctx.clip();
      ctx.fillStyle = "#121a24";
      ctx.fillRect(0, 0, w, h);
      if (o.image) {
        var iw = w * o.zoom;
        var ih = (iw * o.imageH) / o.imageW;
        ctx.drawImage(o.image, 0.5 * (w - iw), -o.top, iw, ih);
      }
      var stripH = o.kind === "ice" ? 17 : 18;
      ctx.fillStyle = "rgba(11,16,23,.92)";
      ctx.fillRect(0, h - stripH, w, stripH);
      if (o.stripe) {
        ctx.fillStyle = o.stripe;
        ctx.fillRect(0, 0, 2, h);
      }
      ctx.restore();
      //inset hairline and top highlight
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(236,230,214,.16)";
      this.RoundRect(ctx, 0.5, 0.5, w - 1, h - 1, 4.5);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,.08)";
      ctx.beginPath();
      ctx.moveTo(5, 1.5);
      ctx.lineTo(w - 5, 1.5);
      ctx.stroke();
      //name
      var x = 5;
      var midY = h - stripH / 2;
      if (o.glyph) {
        this.Glyph(ctx, o.glyph, x, midY - 5.5, 11, "rgba(236,230,214,.72)");
        x += 15;
      }
      ctx.font = font(600, 11, inter);
      ctx.fillStyle = "rgba(236,230,214,.92)";
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      var name = String(o.name || "");
      var room = w - 5 - x;
      if (ctx.measureText(name).width > room) {
        while (name.length > 1 && ctx.measureText(name + "…").width > room) name = name.slice(0, -1);
        name = name.trimEnd() + "…";
      }
      ctx.fillText(name, x, midY + 0.5);
      //18px strength badge at the top right
      if (o.strength !== "") {
        var bx = w - 4 - 9;
        var by = (o.kind === "ice" ? 3 : 4) + 9;
        this.BadgeDisc(ctx, bx, by, 9, "rgba(236,230,214,.42)");
        ctx.font = font(700, 10, inter);
        ctx.fillStyle = "rgba(236,230,214,.92)";
        ctx.textAlign = "center";
        ctx.fillText(o.strength, bx, by + 0.5);
      }
    }
    //pile count pill (.cnt) at the top right
    if (o.count !== "") {
      ctx.font = font(700, 11, inter);
      var pw = Math.max(20, ctx.measureText(o.count).width + 10);
      var px = w - 4 - pw;
      var py = 4;
      ctx.fillStyle = "rgba(9,13,18,.92)";
      this.RoundRect(ctx, px, py, pw, 20, 10);
      ctx.fill();
      ctx.strokeStyle = "rgba(236,230,214,.42)";
      ctx.lineWidth = 1;
      this.RoundRect(ctx, px - 0.5, py - 0.5, pw + 1, 21, 10.5);
      ctx.stroke();
      ctx.fillStyle = "rgba(236,230,214,.92)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(o.count, px + pw / 2, py + 10.5);
    }
    if (o.threats && o.threats.length) this.DrawThreats(ctx, o, font, inter);
    if (o.counters && o.counters.length) this.DrawCounters(ctx, o, inter);
  },

  //an ice strip's subroutine threats (mobile/encounter.js Threats, #18): 12px chips along the top, in subroutine
  //order, ending beside the strength badge; a broken one fades to .35 and is struck through. Those that don't fit
  //fold into "+N".
  ThreatColours: { etr: "#ef6a4f", damage: "#ef6a4f", trash: "#ef6a4f", credits: "#d9b35f", click: "#d9b35f", tag: "#e3a64a", trace: "rgba(236,230,214,.92)", other: "rgba(236,230,214,.6)" },
  DrawThreats: function (ctx, o, font, inter) {
    var w = o.w;
    var right = o.face && o.strength !== "" ? w - 4 - 18 - 3 : w - 4;
    var left = 4;
    var y = 3;
    var hh = 12;
    var pad = 3.5;
    var gap = 2;
    ctx.font = font(700, 7.5, inter);
    var ws = o.threats.map(function (t) {
      return ctx.measureText(t.label).width + 2 * pad;
    });
    var n = o.threats.length;
    var more = function (k) {
      return k < o.threats.length ? ctx.measureText("+" + (o.threats.length - k)).width + 2 * pad + gap : 0;
    };
    var total = function (k) {
      var s = 0;
      for (var i = 0; i < k; i++) s += ws[i] + (i ? gap : 0);
      return s + more(k);
    };
    while (n > 0 && total(n) > right - left) n--;
    var x = right - total(n);
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    for (var i = 0; i < n; i++) {
      var t = o.threats[i];
      var c = this.ThreatColours[t.kind] || this.ThreatColours.other;
      ctx.globalAlpha = t.broken ? 0.35 : 1;
      ctx.fillStyle = "rgba(9,13,18,.86)";
      this.RoundRect(ctx, x, y, ws[i], hh, 6);
      ctx.fill();
      ctx.strokeStyle = c;
      ctx.lineWidth = 0.75;
      this.RoundRect(ctx, x + 0.375, y + 0.375, ws[i] - 0.75, hh - 0.75, 5.6);
      ctx.stroke();
      ctx.fillStyle = c;
      ctx.fillText(t.label, x + ws[i] / 2, y + hh / 2 + 0.5);
      if (t.broken) {
        ctx.beginPath();
        ctx.moveTo(x + 2, y + hh / 2);
        ctx.lineTo(x + ws[i] - 2, y + hh / 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      x += ws[i] + gap;
    }
    if (n < o.threats.length) {
      var mw = more(n) - gap;
      ctx.fillStyle = "rgba(9,13,18,.86)";
      this.RoundRect(ctx, x, y, mw, hh, 6);
      ctx.fill();
      ctx.fillStyle = "rgba(236,230,214,.72)";
      ctx.fillText("+" + (o.threats.length - n), x + mw / 2, y + hh / 2 + 0.5);
    }
  },

  //.textcard: dark gradient, 3px faction stripe on top, type eyebrow, Marcellus title, cost badge at the bottom right
  DrawTextCard: function (ctx, o, font, inter) {
    var w = o.w;
    var h = o.h;
    ctx.save();
    this.RoundRect(ctx, 0, 0, w, h, 5);
    ctx.clip();
    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#151e29");
    g.addColorStop(1, "#0f1620");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = o.faction;
    ctx.fillRect(0, 0, w, 3);
    ctx.restore();
    ctx.strokeStyle = "rgba(236,230,214,.18)";
    ctx.lineWidth = 1;
    this.RoundRect(ctx, 0.5, 0.5, w - 1, h - 1, 4.5);
    ctx.stroke();
    var x = 6;
    var room = w - 12;
    var fit = function (text) {
      if (ctx.measureText(text).width <= room) return text;
      while (text.length > 1 && ctx.measureText(text + "…").width > room) text = text.slice(0, -1);
      return text.trimEnd() + "…";
    };
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = font(600, 8, inter);
    if ("letterSpacing" in ctx) ctx.letterSpacing = "0.96px";
    ctx.fillStyle = "rgba(236,230,214,.56)";
    if (o.strength !== "") room -= 20;
    ctx.fillText(fit(String(o.type || "").toUpperCase()), x, 8);
    if (o.strength !== "") room += 20;
    if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
    //title: as many 12px lines as fit above the badge
    ctx.font = '11px "Marcellus", Georgia, serif';
    ctx.fillStyle = "rgba(236,230,214,.92)";
    var words = String(o.name || "").split(/\s+/);
    var lines = [];
    var line = "";
    for (var i = 0; i < words.length; i++) {
      var next = line ? line + " " + words[i] : words[i];
      if (line && ctx.measureText(next).width > room) {
        lines.push(line);
        line = words[i];
      } else line = next;
    }
    if (line) lines.push(line);
    var maxLines = Math.max(1, Math.floor((h - 20 - 22) / 12.5));
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      lines[maxLines - 1] = fit(lines[maxLines - 1] + "…").replace(/……$/, "…");
    }
    for (var i = 0; i < lines.length; i++) ctx.fillText(fit(lines[i]), x, 20 + i * 12.5);
    if (o.strength !== "") {
      //ice and breakers: strength at the top right, as on an art tile
      var sx = w - 4 - 9;
      var sy = 3 + 9;
      this.BadgeDisc(ctx, sx, sy, 9, "rgba(236,230,214,.42)");
      ctx.font = font(700, 10, inter);
      ctx.fillStyle = "rgba(236,230,214,.92)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(o.strength, sx, sy + 0.5);
    } else if (o.cost !== null && o.cost !== undefined && o.cost !== "") {
      var bx = w - 4 - 9;
      var by = h - 4 - 9;
      this.BadgeDisc(ctx, bx, by, 9, "rgba(217,179,95,.55)");
      ctx.font = font(700, 10, inter);
      ctx.fillStyle = "#f1d389";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(o.cost), bx, by + 0.5);
    }
  },

  //COUNTERS ON TILES (docs/design.md §6: badges in the tile's top corners; credits gold, virus/power/agenda accent,
  //advancement an 18px gold diamond at the bottom right)
  counterKeys: ["credits", "virus", "power", "agenda", "advancement"],
  //a short string that changes when any counter on the card does ("" when it has none); built on state changes only
  CounterKey: function (card) {
    var key = "";
    for (var i = 0; i < this.counterKeys.length; i++) {
      var n = card[this.counterKeys[i]];
      if (n) key += this.counterKeys[i].charAt(0) + n;
    }
    return key;
  },
  Counters: function (card) {
    var out = [];
    for (var i = 0; i < this.counterKeys.length; i++) {
      var n = card[this.counterKeys[i]];
      if (n) out.push({ key: this.counterKeys[i], n: n });
    }
    return out;
  },
  DrawCounters: function (ctx, o, inter) {
    var R = this.RES;
    var x = 4 + 9;
    var rowY = o.textCard ? o.h - 4 - 9 : 4 + 9; //a text card keeps its top for the type and title
    for (var i = 0; i < o.counters.length; i++) {
      var c = o.counters[i];
      ctx.font = "700 10px " + inter;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (c.key === "advancement") {
        //gold diamond: at the bottom right of a card, beside the strength badge on a strip
        var dx = o.h >= 100 ? o.w - 8 - 9 : o.kind === "ice" ? o.w - 4 - 18 - 6 - 9 : o.w - 4 - 9;
        var dy = o.h >= 100 ? o.h - 10 - 9 : o.kind === "ice" ? 3 + 9 : 4 + 9;
        if (o.kind !== "ice" && o.h < 100 && o.strength !== "") dx -= 22;
        ctx.save();
        ctx.translate(dx, dy);
        ctx.rotate(Math.PI / 4);
        ctx.shadowColor = "rgba(0,0,0,.6)";
        ctx.shadowBlur = 3 * R;
        ctx.shadowOffsetY = 1 * R;
        ctx.fillStyle = "rgba(9,13,18,.92)";
        ctx.fillRect(-9, -9, 18, 18);
        ctx.shadowColor = "transparent";
        ctx.strokeStyle = "rgba(217,179,95,.55)";
        ctx.lineWidth = 1;
        ctx.strokeRect(-9.5, -9.5, 19, 19);
        ctx.restore();
        ctx.fillStyle = "#f1d389";
        ctx.font = "700 11px " + inter;
        ctx.fillText(String(c.n), dx, dy + 0.5);
      } else {
        var credit = c.key === "credits";
        this.BadgeDisc(ctx, x, rowY, 9, credit ? "rgba(217,179,95,.55)" : "rgba(143,214,227,.62)");
        ctx.fillStyle = credit ? "#f1d389" : "#8fd6e3";
        ctx.fillText(String(c.n), x, rowY + 0.5);
        x += 22;
      }
    }
  },

  //badge disc with a hairline ring and a small drop shadow (.badge)
  BadgeDisc: function (ctx, x, y, r, ring) {
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.6)";
    ctx.shadowBlur = 3 * this.RES;
    ctx.shadowOffsetY = 1 * this.RES;
    ctx.fillStyle = "rgba(9,13,18,.92)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = ring;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, r + 0.5, 0, 2 * Math.PI);
    ctx.stroke();
  },

  //Shadow (--shadow-contact) and, when lit, a white 1px rim with a 12px glow, for a w x h tile. Tinted per highlight;
  //the shadow is black so tinting leaves it alone. The texture has `pad` spec px around the tile on every side.
  pad: 18,
  RimTexture: function (w, h, lit) {
    var key = "rim:" + w + "x" + h + ":" + (lit ? 1 : 0);
    var self = this;
    return this.Cached(key, function (canvas) {
      var p = self.pad;
      var cv = self.Canvas(w + 2 * p, h + 2 * p, canvas);
      var ctx = cv.ctx;
      var R = self.RES;
      ctx.translate(p, p);
      //contact shadow: 0 1px 2px .55 and 0 3px 8px .45
      ctx.fillStyle = "#000";
      ctx.shadowColor = "rgba(0,0,0,.45)";
      ctx.shadowBlur = 8 * R;
      ctx.shadowOffsetY = 3 * R;
      self.RoundRect(ctx, 1, 1, w - 2, h - 2, 5);
      ctx.fill();
      ctx.shadowColor = "rgba(0,0,0,.55)";
      ctx.shadowBlur = 2 * R;
      ctx.shadowOffsetY = 1 * R;
      ctx.fill();
      ctx.shadowOffsetY = 0;
      if (lit) {
        ctx.shadowColor = "rgba(255,255,255,.55)";
        ctx.shadowBlur = 12 * R;
        ctx.strokeStyle = "rgba(255,255,255,.9)";
        ctx.lineWidth = 2;
        self.RoundRect(ctx, -1, -1, w + 2, h + 2, 6);
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.25;
        self.RoundRect(ctx, -0.6, -0.6, w + 1.2, h + 1.2, 5.5);
        ctx.stroke();
      }
      return cv.canvas;
    });
  },
};
