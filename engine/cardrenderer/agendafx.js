//Agenda moments on the board (#15, docs/design.md §7 Agenda moment). A card moving into a score area is tagged
//"agenda" (utility.js MoveCardTriggers): the card renderer holds it for 150 ms lifted to 1.15, then flies it 500 ms
//on an arc to the score area. AgendaFx draws what goes with that: an additive flare under the card (gold for your own
//points, a cold ember for the opponent's), a three-sprite trail on the flight, and the landing (a 0.4 wobble, 0.2
//trauma and a "+2" floater over the card). Scored and stolen agendas also carry a foil sheen: a rainbow sprite,
//pre-clipped to the tile, at 18%, its hues drifting with time and with the phone's tilt. Glows use SCREEN (WebGL
//only): Pixi v4's ADD is ONE, DST_ALPHA, which darkens the transparent board canvas round a glow.
var AgendaFx = (function () {
  var GOLD = 0xf3d27e;
  var COLD = 0xc65c4a; //a cold ember: the opponent's gain
  var HOLD = 150;
  var FLY = 500;
  var LAND_MS = 450;
  var live = [];
  var flareTex = null;
  var hooked = false;
  var tilt = { x: 0, y: 0 };
  var drift = { x: 0, y: 0 };
  var lastClock = 0;

  var app = function () {
    return typeof cardRenderer !== "undefined" && cardRenderer && cardRenderer.app ? cardRenderer.app : null;
  };
  var reduced = function () {
    return typeof Motion !== "undefined" && Motion.reduced();
  };
  var textMode = function () {
    return typeof accessibilityMode !== "undefined" && accessibilityMode == "text";
  };
  var webgl = function () {
    var a = app();
    return !!a && a.renderer.type === PIXI.RENDERER_TYPE.WEBGL;
  };

  function radial() {
    if (flareTex) return flareTex;
    var c = document.createElement("canvas");
    c.width = c.height = 128;
    var ctx = c.getContext("2d");
    var g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,.45)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    flareTex = PIXI.Texture.fromCanvas(c);
    return flareTex;
  }

  //The sheen's frames for one tile size: the rainbow (diagonal hue bands) already clipped to the tile's rounded
  //corners, stepped along the diagonal through one period. A frame is a plain sprite texture, so the foil costs a
  //batched quad: a masked TilingSprite took headless software GL from 60 fps to 3 with four on the board.
  var FRAMES = 24;
  var PERIOD = 120; //spec px along the diagonal for one cycle of the hues
  var sheets = {};
  function sheet(w, h) {
    var key = w + "x" + h;
    if (sheets[key]) return sheets[key];
    var R = 2;
    var c = document.createElement("canvas");
    c.width = Math.ceil(w * R);
    c.height = Math.ceil(h * R) * FRAMES;
    var ctx = c.getContext("2d");
    var fh = Math.ceil(h * R);
    for (var k = 0; k < FRAMES; k++) {
      ctx.save();
      ctx.translate(0, k * fh);
      ctx.scale(R, R);
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(0, 0, w, h, 6);
      else ctx.rect(0, 0, w, h);
      ctx.clip();
      //hue = 360 * (x + y + 2 off) / PERIOD: the last frame's offset of a period is two whole cycles, so it wraps
      var off = (k / FRAMES) * PERIOD;
      var L = w + h + PERIOD;
      var g = ctx.createLinearGradient(-off, -off, -off + L, -off + L); //t = (x + y + 2 off) / 2L
      for (var i = 0; (i * PERIOD) / (12 * L) <= 1; i++) g.addColorStop((i * PERIOD) / (12 * L), "hsl(" + ((i * 60) % 360) + ",100%,62%)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    var base = PIXI.BaseTexture.fromCanvas(c);
    var frames = [];
    for (var f = 0; f < FRAMES; f++) frames.push(new PIXI.Texture(base, new PIXI.Rectangle(0, f * fh, c.width, fh)));
    return (sheets[key] = { frames: frames, w: c.width, h: fh });
  }

  function hook() {
    if (hooked || !app()) return;
    hooked = true;
    app().ticker.add(frame);
    if (window.AnraEvents)
      AnraEvents.on("rewind", function () {
        while (live.length) drop(live[0]);
      });
    window.addEventListener("deviceorientation", function (e) {
      if (e.gamma == null) return;
      tilt.x = Math.max(-30, Math.min(30, e.gamma)) * 4;
      tilt.y = Math.max(-30, Math.min(30, e.beta - 45)) * 4;
    });
  }

  function sprite(tex, tint) {
    var s = new PIXI.Sprite(tex);
    s.anchor.set(0.5, 0.5);
    s.tint = tint;
    s.alpha = 0;
    if (webgl()) s.blendMode = PIXI.BLEND_MODES.SCREEN;
    app().layers.fx.addChild(s);
    return s;
  }

  //a card is on its way into a score area (cardrenderer.js TagTravel); mine when the viewer gains the points
  function Start(renderer, mine) {
    if (!app() || textMode()) return;
    hook();
    for (var i = live.length - 1; i >= 0; i--) if (live[i].r === renderer) drop(live[i]);
    var tint = mine ? GOLD : COLD;
    var m = { r: renderer, mine: mine, t0: CardRenderer.clock, flew: false, hist: [], flare: null, trail: [] };
    if (!reduced()) {
      m.flare = sprite(radial(), tint);
      for (var k = 0; k < 3; k++) m.trail.push(sprite(radial(), tint));
    }
    live.push(m);
  }

  function drop(m) {
    var i = live.indexOf(m);
    if (i > -1) live.splice(i, 1);
    if (m.flare) m.flare.destroy();
    m.trail.forEach(function (s) {
      s.destroy();
    });
  }

  //where the card is drawn, in the fx layer's space and on screen (CSS px), and its drawn width in the fx layer
  function place(s) {
    var layer = app().layers.fx;
    var b = s.getBounds();
    var tl = layer.toLocal(new PIXI.Point(b.x, b.y));
    var br = layer.toLocal(new PIXI.Point(b.x + b.width, b.y + b.height));
    return { x: (tl.x + br.x) / 2, y: (tl.y + br.y) / 2, w: Math.abs(br.x - tl.x), h: Math.abs(br.y - tl.y), gx: b.x + b.width / 2, gy: b.y + b.height / 2 };
  }

  function land(m) {
    var s = m.r.sprite;
    var pts = m.r.card && m.r.card.agendaPoints;
    if (typeof Feel !== "undefined") {
      Feel.juice(s, 0.4, 0.06, "climax", LAND_MS);
      Feel.trauma(0.2);
      if (pts) {
        var p = place(s);
        var view = app().view.getBoundingClientRect();
        var scale = view.width / app().screen.width;
        Feel.floater("+" + pts, view.left + p.gx * scale, view.top + p.gy * scale - 12, m.mine ? "var(--gold-bright)" : "var(--ember)");
      }
    }
    drop(m);
  }

  function frame() {
    var now = CardRenderer.clock;
    var dt = lastClock ? Math.min(50, now - lastClock) : 16;
    lastClock = now;
    if (!reduced()) {
      drift.x += dt * 0.018;
      drift.y += dt * 0.011;
    }
    for (var i = live.length - 1; i >= 0; i--) {
      var m = live[i];
      var s = m.r.sprite;
      if (!s || !s.transform || !s.parent) {
        drop(m);
        continue;
      }
      var tw = m.r.travel;
      if (tw) m.flew = true;
      var age = now - m.t0;
      //lands when its flight ends, or at once when it had nowhere to fly (reduced motion, already in place)
      if ((m.flew && !tw) || (!m.flew && age > HOLD + 200) || age > 4000) {
        land(m);
        continue;
      }
      if (!m.flare) continue;
      var p = place(s);
      var size = Math.max(p.w, p.h) / 128;
      var peak = m.mine ? 0.85 : 0.6;
      var fly = tw && now >= tw.t0 ? Math.min(1, (now - tw.t0) / tw.ms) : 0;
      var a = fly > 0 ? peak * (1 - 0.7 * fly) : peak * Math.min(1, age / HOLD);
      m.flare.position.set(p.x, p.y);
      m.flare.scale.set(size * 1.7);
      m.flare.alpha = a;
      if (fly > 0) m.hist.push({ x: p.x, y: p.y, t: now, size: size });
      while (m.hist.length && now - m.hist[0].t > 200) m.hist.shift();
      for (var k = 0; k < m.trail.length; k++) {
        var ts = m.trail[k];
        var want = now - (k + 1) * 45;
        var h = null;
        for (var j = m.hist.length - 1; j >= 0; j--)
          if (m.hist[j].t <= want) {
            h = m.hist[j];
            break;
          }
        if (!h || fly <= 0) {
          ts.alpha = 0;
          continue;
        }
        ts.position.set(h.x, h.y);
        ts.scale.set(h.size * (1.1 - 0.2 * k));
        ts.alpha = [0.35, 0.22, 0.12][k] * (1 - fly);
      }
    }
  }

  //the foil on a scored or stolen agenda's tile; the card renderer calls this each frame for cards in a score area
  //(and once more as one leaves, to hide it)
  function Sheen(r, on) {
    var f = r.form;
    var show = on && webgl() && !textMode() && r.tileActive && f && r.faceUp && !r.travel;
    if (!show) {
      if (r.sheen) r.sheen.visible = false;
      return;
    }
    hook();
    var sh = sheet(f.w, f.h);
    if (!r.sheen) {
      r.sheen = new PIXI.Sprite(sh.frames[0]);
      r.sheen.anchor.set(0.5, 0.5);
      r.sheen.alpha = 0.18;
      r.sheen.blendMode = PIXI.BLEND_MODES.SCREEN;
      r.sprite.addChild(r.sheen);
    }
    //the tile's texture is drawn at Board.RES per spec px; the sheet at 2
    var tex = r.sprite.texture.frame;
    r.sheen.scale.set(tex.width / sh.w, tex.height / sh.h);
    var off = (((drift.x + drift.y + tilt.x + tilt.y) % PERIOD) + PERIOD) % PERIOD;
    r.sheen.texture = sh.frames[Math.floor((off / PERIOD) * FRAMES) % FRAMES];
    r.sheen.visible = true;
  }

  return { Start: Start, Sheen: Sheen, HOLD: HOLD, FLY: FLY, LAND_MS: LAND_MS, live: live };
})();
