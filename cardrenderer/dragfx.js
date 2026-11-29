//Drag feel (#16, docs/design.md §7 Drag). A press on a card you can drag lifts it 40 units and to 1.05 over 140 ms with
//an overshoot, tilts it up to 3 degrees toward the finger, parts its neighbours in the hand by 12 units and grows a
//contact shadow under it. Dragged, it chases the finger (a 0.25 lerp) and leans into its speed (up to 0.3 rad, damped
//0.8 a frame). A translucent band marks where a release plays, and over a place it can go the board lays itself out as
//if the card were there: the neighbours part, and a ghost outline sits exactly where the card will land
//(BoardPlacer.put hands DragFx the card's slot instead of moving it). The nearest valid host rises 8 units. A chip
//above the card reads what the drop will cost, and the clicks it would spend dim in the status strip. A drop flies
//into the ghost in 200 ms and wobbles; a drop that can't go rubber-bands home in 200 ms with a 15 ms buzz.
var DragFx = (function () {
  var LIFT = 40;
  var LIFT_MS = 140;
  var PART = 12;
  var HOST_RISE = 8;
  var TILT = (3 * Math.PI) / 180;
  var state = {
    press: null, //the renderer pressed or dragged
    tilt: 0,
    previewKey: "",
    preview: null, //{ card, arr, tmp, slot }
    ghost: null,
    band: null,
    bandA: 0,
    shadow: null,
    chip: null,
    chipKey: "",
    spent: [],
  };
  //set while Render lays out a preview: the card and, once BoardPlacer.put has been asked to place it, its slot
  var capturing = null;
  var hooked = false;

  var app = function () {
    return typeof cardRenderer !== "undefined" && cardRenderer && cardRenderer.app ? cardRenderer.app : null;
  };
  var reduced = function () {
    return typeof Motion !== "undefined" && Motion.reduced();
  };
  //+1 when screen-up is field -y (runner view); the corp view turns the field half a circle
  var up = function () {
    return cardRenderer.world.rotation > 1 ? -1 : 1;
  };
  var clamp = function (v, a, b) {
    return Math.max(a, Math.min(b, v));
  };
  var outBack = function (t) {
    var c1 = 1.70158;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  };

  function hook() {
    if (hooked || !app()) return;
    hooked = true;
    app().ticker.add(frame);
    if (window.AnraEvents) AnraEvents.on("rewind", Release);
  }

  // ---------------------------------------------------------------- press and release
  //a press on a draggable card (cardrenderer.js pixi_onDragStart); finger in field units
  function Press(r, finger) {
    hook();
    state.press = r;
    var half = Math.max(1, 0.5 * Math.abs(r.sprite.width));
    state.tilt = reduced() ? 0 : clamp((finger.x - r.sprite.x) / half, -1, 1) * TILT * up();
    r.dragLean = 0;
    r.dragLastX = null;
  }

  //the press or drag ended (pixi_onDragEnd); the drop itself is OnClick's
  function Release() {
    var r = state.press;
    state.press = null;
    chip(null);
    if (state.previewKey) {
      state.previewKey = "";
      state.preview = null;
      if (typeof Render === "function") Render();
    }
    if (state.ghost) state.ghost.visible = false;
    return r;
  }

  //where a let-go card travels next. "snapback": home now. "drop" (OnClick, the drop went through): Install parks the
  //card where it was let go while costs and choices resolve (mechanics.js Install), so the drop marks the card and its
  //next real trip, into the slot the ghost showed, is the 200 ms snap (cardrenderer.js TagTravel)
  function Landing(r, kind) {
    if (kind === "drop") {
      r.travelTag = null;
      r.dropPending = CardRenderer.clock;
    } else r.travelTag = { kind: kind, delay: 0, at: CardRenderer.clock };
  }

  // ---------------------------------------------------------------- the preview layout
  //BoardPlacer.put asks this first: true means "this is the card being previewed: note its slot, don't move it"
  function Capture(card, x, y, form) {
    if (!capturing || capturing.card !== card || capturing.slot) return false;
    capturing.slot = { x: x, y: y, form: form };
    return true;
  }
  //RenderCards asks this: the previewed card is only rendered (face, tint, rotation) where it really is
  function Skip(card, cards) {
    return !!capturing && capturing.card === card && cards !== card.cardLocation;
  }

  //where the dragged card would go if released now: an array to show it in, or null
  function target(r) {
    var card = r.card;
    if (!r.sprite.dragging || typeof pixi_playThreshold !== "function") return null;
    var p = state.preview;
    //a new remote moves the new-server slot along as it is previewed, so keep it while over the previewed column
    if (p && p.tmp && MouseIsOverServer(p.tmp)) return p;
    if (!pixi_playThreshold(r)) return null;
    if (card.player == corp && activePlayer == corp && card.cardType != "operation") {
      for (var i = 0; i < validOptions.length; i++) {
        var o = validOptions[i];
        if (o.card !== card || typeof o.server === "undefined" || !MouseIsOverServer(o.server)) continue;
        if (o.server == null) {
          var tmp = NewServer("Remote", false);
          return { key: "new", card: card, arr: card.cardType == "ice" ? tmp.ice : tmp.root, tmp: tmp };
        }
        return { key: "s" + ServerName(o.server), card: card, arr: InstallDestination(card, o.server) };
      }
      return null;
    }
    if (card.player == runner && typeof card.installOnlyOn !== "function" && ["program", "hardware", "resource"].indexOf(card.cardType) > -1) {
      var opts = typeof phaseOptions !== "undefined" && phaseOptions.install ? phaseOptions.install : [];
      for (var j = 0; j < opts.length; j++) if (opts[j].card === card && !opts[j].host) return { key: "rig", card: card, arr: InstallDestination(card, null) };
    }
    return null;
  }

  //lay the board out as if the card were in t.arr (or as it is, for null), and keep the slot it was given
  function preview(t) {
    state.preview = t;
    state.previewKey = t ? t.key : "";
    if (!t) {
      Render();
      return;
    }
    capturing = { card: t.card, slot: null };
    t.arr.push(t.card);
    if (t.tmp) corp.remoteServers.push(t.tmp);
    try {
      Render();
    } finally {
      var i = t.arr.lastIndexOf(t.card);
      if (i > -1) t.arr.splice(i, 1);
      if (t.tmp) corp.remoteServers.splice(corp.remoteServers.indexOf(t.tmp), 1);
      t.slot = capturing.slot;
      capturing = null;
    }
    //a new remote's hit area is the column it was previewed in, so the drop goes where the ghost is
    if (t.tmp && typeof t.tmp.xStart !== "undefined")
      ["xStart", "xEnd", "yStart", "yEnd", "xCentre", "yCentre", "selectorScaleY", "yCards"].forEach(function (k) {
        if (k in t.tmp) corp.newRemoteSlot[k] = t.tmp[k];
      });
  }

  // ---------------------------------------------------------------- per card, from its tick
  //offsets the card's tick lays over this frame (and takes off at the start of the next): x, y, scale and rotation
  var out = { x: 0, y: 0, s: 0, r: 0 };
  function Card(r, ms) {
    out.x = out.y = out.s = out.r = 0;
    //a touch hold that turned into reading the card (hold-to-zoom) puts it down again
    var pressed = state.press === r && (r.sprite.dragging || pixi_holdCard === r) && !pixi_holdZoom;
    var goal = pressed && !reduced() ? 1 : 0;
    var t = r.dragLiftT || 0;
    if (t !== goal) t = goal > t ? Math.min(1, t + ms / LIFT_MS) : Math.max(0, t - ms / LIFT_MS);
    r.dragLiftT = t;
    var e = goal ? outBack(t) : t;
    var u = up();
    if (e > 0) {
      out.y -= LIFT * e * u;
      out.s = 0.05 * e;
      out.r += state.tilt * e;
    }
    //chase the finger and lean into the speed
    if (r.sprite.dragging && r.dragTo) {
      var k = reduced() ? 1 : 1 - Math.pow(0.75, ms / 16.7);
      r.sprite.x += (r.dragTo.x - r.sprite.x) * k;
      r.sprite.y += (r.dragTo.y - r.sprite.y) * k;
      var vx = r.dragLastX == null ? 0 : ((r.sprite.x - r.dragLastX) / Math.max(1, ms)) * 16.7 * u;
      r.dragLastX = r.sprite.x;
      var goalLean = reduced() ? 0 : clamp(vx * 0.015, -0.3, 0.3);
      var damp = Math.pow(0.8, ms / 16.7);
      r.dragLean = (r.dragLean || 0) * damp + goalLean * (1 - damp);
    } else if (r.dragLean) {
      r.dragLean *= Math.pow(0.8, ms / 16.7);
      if (Math.abs(r.dragLean) < 0.001) r.dragLean = 0;
    }
    out.r += r.dragLean || 0;
    //the pressed card's neighbours in the hand part
    var p = state.press;
    if (p && p !== r && p.dragLiftT > 0 && r.card.cardLocation === p.card.cardLocation && r.card.cardLocation === PlayerHand(viewingPlayer)) {
      var hand = r.card.cardLocation;
      var side = hand.indexOf(r.card) < hand.indexOf(p.card) ? -1 : 1;
      out.x += side * PART * (p.dragLiftT >= 1 ? 1 : p.dragLiftT) * u;
    }
    //the host the drop would go on rises
    var hostGoal = pixi_draggingCard && pixi_draggingCard !== r && r.isClosestHost ? 1 : 0;
    var h = r.hostRise || 0;
    if (h !== hostGoal) h = hostGoal > h ? Math.min(1, h + ms / 120) : Math.max(0, h - ms / 120);
    r.hostRise = h;
    if (h > 0) out.y -= HOST_RISE * h * u;
    if (r === state.press || (state.shadow && state.shadow.owner === r)) shadow(r, e);
    return out;
  }

  //the contact shadow under the lifted card: one baked texture, larger, softer and further down as it lifts
  var shadowTex = null;
  function shadow(r, e) {
    if (!shadowTex) {
      var c = document.createElement("canvas");
      c.width = 380;
      c.height = 500;
      var ctx = c.getContext("2d");
      ctx.filter = "blur(14px)";
      ctx.fillStyle = "rgba(0,0,0,1)";
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(40, 40, 300, 419, 18);
      else ctx.rect(40, 40, 300, 419);
      ctx.fill();
      shadowTex = PIXI.Texture.fromCanvas(c);
    }
    var s = state.shadow;
    if (!s) {
      s = state.shadow = new PIXI.Sprite(shadowTex);
      s.anchor.set(0.5, 0.5);
    }
    if (e <= 0 || r.tileActive) {
      s.visible = false;
      s.owner = null;
      return;
    }
    s.owner = r;
    //right under the card, in whichever layer it is in (a zoomed card is in the ui layer)
    var parent = r.sprite.parent;
    if (s.parent !== parent || parent.getChildIndex(s) !== parent.getChildIndex(r.sprite) - 1) {
      if (s.parent) s.parent.removeChild(s);
      parent.addChildAt(s, parent.getChildIndex(r.sprite));
    }
    //the card's anchor sits 0.293 down a 419-high face, so its centre is (0, d) turned by its rotation
    var sc = Math.abs(r.sprite.scale.y);
    var d = (0.5 - 0.293) * 419 * sc;
    var rot = r.sprite.rotation;
    s.visible = true;
    s.rotation = rot;
    s.scale.set(sc * (1 + 0.06 * e));
    s.x = r.sprite.x - Math.sin(rot) * d;
    s.y = r.sprite.y + Math.cos(rot) * d + 10 * e * up();
    s.alpha = 0.3 * e;
  }

  // ---------------------------------------------------------------- once a frame
  function frame() {
    var r = state.press;
    var dragging = !!(r && r.sprite && r.sprite.dragging);
    //the preview layout follows what the card is over
    if (dragging) {
      var t = target(r);
      var key = t ? t.key : "";
      if (key !== state.previewKey) preview(t);
    }
    ghost(dragging ? state.preview : null);
    band(dragging && r.card.cardLocation === PlayerHand(viewingPlayer) ? r : null);
    chip(dragging ? r : null);
  }

  //the ghost: a dashed outline in the accent where the card will land
  function ghost(p) {
    var g = state.ghost;
    if (!p || !p.slot || !p.slot.form) {
      if (g) g.visible = false;
      return;
    }
    if (!g) {
      g = state.ghost = new PIXI.Graphics();
      app().layers.zones.addChild(g);
    }
    if (g.parent !== app().layers.zones) app().layers.zones.addChild(g);
    var f = p.slot.form;
    var U = Board.U;
    var w = f.w * U;
    var h = (f.kind === "card" ? (f.w * 419) / 300 : f.h) * U;
    var key = p.key + ":" + p.slot.x.toFixed(1) + ":" + p.slot.y.toFixed(1) + ":" + w.toFixed(1) + ":" + h.toFixed(1);
    g.visible = true;
    if (g.key === key) return;
    g.key = key;
    var col = BoardPalette.select;
    var x0 = p.slot.x - w / 2;
    var y0 = p.slot.y - h / 2;
    g.clear();
    g.beginFill(col, 0.1).drawRoundedRect(x0, y0, w, h, 6 * U).endFill();
    //dashes along the edge: 7 on, 5 off
    g.lineStyle(1.5 * U, col, 0.9);
    var dash = function (ax, ay, bx, by) {
      var len = Math.hypot(bx - ax, by - ay);
      var dx = (bx - ax) / len;
      var dy = (by - ay) / len;
      for (var d = 0; d < len; d += 12 * U) {
        var e = Math.min(len, d + 7 * U);
        g.moveTo(ax + dx * d, ay + dy * d).lineTo(ax + dx * e, ay + dy * e);
      }
    };
    dash(x0, y0, x0 + w, y0);
    dash(x0 + w, y0, x0 + w, y0 + h);
    dash(x0 + w, y0 + h, x0, y0 + h);
    dash(x0, y0 + h, x0, y0);
  }

  //the play band: a soft wash above the line a release plays from, brighter while the card is past it
  var bandTex = null;
  function band(r) {
    var a = app();
    var goal = r ? (pixi_playThreshold(r) ? 1 : 0.5) : 0;
    state.bandA += (goal - state.bandA) * (reduced() ? 1 : 0.2);
    if (state.bandA < 0.01 && !r) {
      if (state.band) state.band.visible = false;
      return;
    }
    if (!bandTex) {
      var c = document.createElement("canvas");
      c.width = 4;
      c.height = 64;
      var ctx = c.getContext("2d");
      var g = ctx.createLinearGradient(0, 0, 0, 64);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(1, "rgba(255,255,255,1)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 4, 64);
      bandTex = PIXI.Texture.fromCanvas(c);
    }
    var s = state.band;
    if (!s) {
      s = state.band = new PIXI.Sprite(bandTex);
      s.line = new PIXI.Graphics();
      a.layers.zones.addChild(s);
      a.layers.zones.addChild(s.line);
    }
    //field units, as pixi_playThreshold measures them
    var W = a.renderer.width;
    var corpView = up() < 0;
    //pixi_playThreshold: the runner plays above height - pixi_playY, the corp below pixi_playY (its field is turned)
    var ly = corpView ? pixi_playY : a.renderer.height - pixi_playY;
    var bh = 90 * Board.U;
    s.visible = s.line.visible = true;
    s.tint = BoardPalette.select;
    s.width = W * 2;
    s.x = -W / 2;
    s.height = bh * (corpView ? -1 : 1);
    s.y = corpView ? ly + bh : ly - bh;
    s.alpha = 0.14 * state.bandA;
    s.line.clear().lineStyle(1 * Board.U, BoardPalette.select, 0.6 * state.bandA).moveTo(-W / 2, ly).lineTo(W * 1.5, ly);
  }

  // ---------------------------------------------------------------- the cost chip
  function cost(r) {
    var card = r.card;
    var player = card.player;
    var main = currentPhase && (currentPhase.identifier === "Runner 1.3" || currentPhase.identifier === "Corp 2.2");
    var has = function (list) {
      return !!list && list.some(function (o) {
        return o.card === card;
      });
    };
    var clicks = 0;
    var credits = null;
    if (typeof phaseOptions === "undefined") return null;
    if (has(phaseOptions.play) && (card.cardType == "event" || card.cardType == "operation")) {
      clicks = main ? (CheckSubType(card, "Double") ? 2 : 1) : 0;
      credits = PlayCost(card);
    } else if (has(phaseOptions.install)) {
      clicks = main ? 1 : 0;
      var p = state.preview;
      if (player == runner) credits = InstallCost(card, null);
      else if (p && p.card === card) credits = card.cardType == "ice" ? p.arr.length : InstallCost(card, null);
      else if (card.cardType != "ice") credits = InstallCost(card, null);
    } else return null;
    return { player: player, clicks: clicks, credits: credits };
  }

  function chip(r) {
    var c = r ? cost(r) : null;
    var el = state.chip;
    if (!c) {
      if (el) el.style.display = "none";
      dimPips(null, 0);
      state.chipKey = "";
      return;
    }
    var parts = [];
    if (c.clicks) parts.push("−" + c.clicks + (c.clicks == 1 ? " click" : " clicks"));
    if (c.credits) parts.push("−" + c.credits + (c.credits == 1 ? " credit" : " credits"));
    var left = c.credits != null ? Credits(c.player) - c.credits : null;
    var text = (parts.length ? parts.join(" · ") : "Free") + (left != null ? " → " + left + " left" : "");
    if (!el) {
      el = state.chip = document.createElement("div");
      el.id = "drag-cost";
      el.setAttribute("aria-hidden", "true");
      document.body.appendChild(el);
    }
    if (state.chipKey !== text) {
      state.chipKey = text;
      el.textContent = text;
      el.classList.toggle("short", left != null && left < 0);
    }
    //above the card, kept on screen
    var a = app();
    var b = r.sprite.getBounds();
    var view = a.view.getBoundingClientRect();
    var k = view.width / a.screen.width;
    var cx = view.left + (b.x + b.width / 2) * k;
    var top = view.top + b.y * k;
    el.style.display = "block";
    var w = el.offsetWidth;
    el.style.left = clamp(cx - w / 2, 8, window.innerWidth - w - 8) + "px";
    el.style.top = Math.max(8, top - 36) + "px";
    dimPips(c.player, c.clicks);
  }

  //the clicks the drop would spend dim in the status strip
  function dimPips(player, n) {
    var key = player ? (player == corp ? "corp" : "runner") + n : "";
    //the strip rebuilds its pips when the numbers change; dim the new ones
    if (state.spent.length && !state.spent[0].isConnected) state.spentKey = null;
    if (state.spentKey === key) return;
    state.spentKey = key;
    state.spent.forEach(function (i) {
      i.classList.remove("spend");
    });
    state.spent = [];
    if (!player || !n) return;
    var lit = document.querySelectorAll("#status .side." + (player == corp ? "corp" : "runner") + " .pips i:not(.off)");
    for (var i = lit.length - 1; i >= 0 && state.spent.length < n; i--) {
      lit[i].classList.add("spend");
      state.spent.push(lit[i]);
    }
  }

  return { Press: Press, Release: Release, Landing: Landing, Capture: Capture, Skip: Skip, Card: Card, state: state };
})();
