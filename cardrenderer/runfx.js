//RUN FX (tracker #12, docs/design.md §6 Run state): the run drawn on the board.
//
// - Route: a dashed 1.5 px ember line (7/5 dash, a 4 px glow under it) from the runner's identity, round one elbow,
//   through each ice of the attacked server from the outermost in, to the server. It draws out from the identity over
//   800 ms when the run starts, then extends 300 ms at a time to the ice being approached; the dash scrolls at
//   24 px/s. Graphics only, so it needs no image (a fresh install with no image pack still shows it).
// - Marker: a 10 px diamond at the route's head, on the edge of the ice it has reached.
// - Encounter: the encountered ice lifts to 1.1 over 200 ms with an ember rim; every corp card outside the attacked
//   server eases to .6 (cardrenderer.js tick reads renderer.runLift and renderer.runDim).
// - Breach: a ring expands from the server over 400 ms.
// - End: success dissolves the route, end-the-run snaps it red and retracts it, jacking out retracts it blue; 320 ms.
//
// Render calls RunFx.Sync() with the run state; the bus brings the moments. Points are in world-local units, the
// same as card destinations, so the corp view's half turn needs nothing here. A tap finishes the running tweens;
// reduced motion shows the route whole and static.
var RunFx = (function () {
  var EMBER = 0xef6a4f;
  var RED = 0xff4b3e;
  var BLUE = 0x8fd6e3;
  var DRAW_IN_MS = 800;
  var STEP_MS = 300;
  var END_MS = 320;
  var RING_MS = 400;

  var route = null; //Graphics in the zones layer, under the cards
  var divider = null; //where the layout drew the zones' divider: { y } in portrait, { x } in landscape
  var over = null; //Graphics in the fx layer: marker, rim, ring
  var started = false;

  var state = {
    active: false,
    points: [], //route polyline
    stops: [], //cumulative length at each ice entry and at the server, in approach order
    boxes: [], //half extents of the ice at each stop (for the marker on its edge)
    shown: 0, //drawn length now
    from: 0, //tween start length
    to: 0, //tween target length
    t0: 0,
    ms: 0,
    lifted: null, //renderer of the encountered ice
    ending: null, //{ kind, t0 }
    ring: null, //{ x, y, t0 }
    etr: false,
    serverKey: null,
  };

  //the fx clock: real time, but a frame moves it on 33 ms at most, so a hitch pauses the tweens instead of skipping
  //them (cardrenderer.js keeps the same kind of clock for card travel)
  var clock = 0;
  var clockLast = 0;
  function now() {
    return clock;
  }
  function reduced() {
    return typeof Motion !== "undefined" && Motion.reduced();
  }
  function U() {
    return typeof Board !== "undefined" ? Board.U : 1;
  }
  function textMode() {
    return typeof accessibilityMode !== "undefined" && accessibilityMode == "text";
  }

  function ensure() {
    if (started || typeof cardRenderer === "undefined" || !cardRenderer.layers) return !!started;
    route = new PIXI.Graphics();
    over = new PIXI.Graphics();
    cardRenderer.layers.zones.addChild(route);
    cardRenderer.layers.fx.addChild(over);
    cardRenderer.app.ticker.add(frame);
    listen();
    document.addEventListener(
      "pointerdown",
      function () {
        finish();
      },
      { capture: true, passive: true }
    );
    started = true;
    return true;
  }

  //where a card shows, in this layer's units: the centre and half size of its drawn bounds (an encountered ice is
  //anchored off centre, the corp zone scrolls, the corp view turns the world), else its destination
  var P0 = new PIXI.Point();
  var P1 = new PIXI.Point();
  function visual(renderer) {
    var sp = renderer.sprite;
    if (sp && sp.visible && sp.transform && route.parent) {
      var b = sp.getBounds();
      if (b.width > 0) {
        P0.set(b.x, b.y);
        P1.set(b.x + b.width, b.y + b.height);
        var a = route.parent.toLocal(P0);
        var c = route.parent.toLocal(P1);
        return { x: 0.5 * (a.x + c.x), y: 0.5 * (a.y + c.y), box: { x: 0.5 * Math.abs(c.x - a.x), y: 0.5 * Math.abs(c.y - a.y) } };
      }
    }
    return { x: renderer.destinationPosition.x, y: renderer.destinationPosition.y, box: { x: 43 * U(), y: 60 * U() } };
  }
  //where the server itself sits: its main card, else its row or column centre
  function serverAnchor(server) {
    var card = null;
    if (server === corp.HQ) card = corp.identityCard;
    else if (server === corp.RnD) card = corp.RnD.cards[corp.RnD.cards.length - 1];
    else if (server === corp.archives) card = corp.archives.cards[corp.archives.cards.length - 1];
    else if (server.root && server.root.length) card = server.root[0];
    if (card && card.renderer) return visual(card.renderer);
    if (typeof server.xCentre === "number" && server.xCentre > -1e8) return { x: server.xCentre, y: server.yCentre };
    return null;
  }

  //the polyline from the identity to the server, and the length along it at each ice and at the server
  function build(server) {
    var id = runner.identityCard && runner.identityCard.renderer;
    if (!id) return false;
    var S = visual(id);
    var targets = [];
    for (var i = server.ice.length - 1; i >= 0; i--) {
      var r = server.ice[i].renderer;
      if (r) targets.push(visual(r));
    }
    var anchor = serverAnchor(server);
    if (anchor) targets.push({ x: anchor.x, y: anchor.y, box: null });
    if (!targets.length) return false;
    var T = targets[0];
    var pts = [S];
    //portrait stacks the zones: up from the identity to the divider, along it, up the column; landscape sets them
    //side by side: across to the divider, along it, across the server's row
    if (window.innerHeight >= window.innerWidth) {
      var my = divider && divider.y != null ? divider.y : 0.5 * (S.y + T.y);
      pts.push({ x: S.x, y: my }, { x: T.x, y: my });
    } else {
      var mx = divider && divider.x != null ? divider.x : 0.5 * (S.x + T.x);
      pts.push({ x: mx, y: S.y }, { x: mx, y: T.y });
    }
    var stops = [];
    var boxes = [];
    var len = 0;
    var prev = S;
    var all = pts.slice(1).map(function (p) {
      return { p: p, stop: false };
    });
    targets.forEach(function (t) {
      all.push({ p: t, stop: true, box: t.box });
    });
    for (var k = 0; k < all.length; k++) {
      var p = all[k].p;
      var seg = Math.hypot(p.x - prev.x, p.y - prev.y);
      if (all[k].stop) {
        //the head stops on the edge it enters by
        var ux = seg ? (p.x - prev.x) / seg : 0;
        var uy = seg ? (p.y - prev.y) / seg : 0;
        var edge = all[k].box ? Math.abs(ux) * all[k].box.x + Math.abs(uy) * all[k].box.y : 0;
        stops.push(len + Math.max(0, seg - edge));
        boxes.push(all[k].box);
      }
      len += seg;
      if (k >= 2 || all[k].stop) pts.push(p);
      prev = p;
    }
    state.points = pts;
    state.stops = stops;
    state.boxes = boxes;
    return true;
  }

  //how far along the route the run has got: the ice being approached or encountered, else the server (as the run
  //is declared, before approachIce is set, the outermost ice)
  function targetStop() {
    var n = attackedServer.ice.length;
    if (state.declared) return 0;
    if (approachIce > -1 && approachIce < n) return n - 1 - approachIce;
    return state.stops.length - 1;
  }

  function tweenTo(len, ms) {
    if (Math.abs(len - state.to) < 0.5 && state.t0) return;
    state.from = state.shown;
    state.to = len;
    state.t0 = now();
    state.ms = reduced() ? 0 : ms;
  }
  function finish() {
    if (!state.active) return;
    state.shown = state.to;
    state.ms = 0;
  }

  //point at length d along the polyline
  function pointAt(pts, d) {
    var acc = 0;
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1];
      var b = pts[i];
      var seg = Math.hypot(b.x - a.x, b.y - a.y);
      if (acc + seg >= d) {
        var t = seg ? (d - acc) / seg : 0;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      }
      acc += seg;
    }
    return pts[pts.length - 1];
  }

  //dashed polyline from length a to b, dash phase scrolling
  function dashes(g, pts, a, b, phase) {
    var on = 7 * U();
    var off = 5 * U();
    var period = on + off;
    var acc = 0;
    for (var i = 1; i < pts.length; i++) {
      var p = pts[i - 1];
      var q = pts[i];
      var seg = Math.hypot(q.x - p.x, q.y - p.y);
      if (!seg) continue;
      var s0 = Math.max(a, acc);
      var s1 = Math.min(b, acc + seg);
      if (s1 > s0) {
        var d = s0 - ((((s0 + phase) % period) + period) % period);
        for (; d < s1; d += period) {
          var d0 = Math.max(d, s0);
          var d1 = Math.min(d + on, s1);
          if (d1 <= d0) continue;
          var t0 = (d0 - acc) / seg;
          var t1 = (d1 - acc) / seg;
          g.moveTo(p.x + (q.x - p.x) * t0, p.y + (q.y - p.y) * t0);
          g.lineTo(p.x + (q.x - p.x) * t1, p.y + (q.y - p.y) * t1);
        }
      }
      acc += seg;
    }
  }
  function solid(g, pts, a, b) {
    var first = true;
    var acc = 0;
    for (var i = 1; i < pts.length; i++) {
      var p = pts[i - 1];
      var q = pts[i];
      var seg = Math.hypot(q.x - p.x, q.y - p.y);
      var s0 = Math.max(a, acc);
      var s1 = Math.min(b, acc + seg);
      if (seg && s1 > s0) {
        var t0 = (s0 - acc) / seg;
        var t1 = (s1 - acc) / seg;
        if (first) g.moveTo(p.x + (q.x - p.x) * t0, p.y + (q.y - p.y) * t0);
        g.lineTo(p.x + (q.x - p.x) * t1, p.y + (q.y - p.y) * t1);
        first = false;
      }
      acc += seg;
    }
  }
  function ease(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function frame() {
    if (!route) return;
    var real = performance.now();
    clock += clockLast ? Math.min(33, real - clockLast) : 16.7;
    clockLast = real;
    var t = clock;
    if (!state.active && !state.ending && !state.ring && !state.lifted) {
      if (!state.clean) {
        route.clear();
        over.clear();
        state.clean = true;
      }
      return;
    }
    state.clean = false;
    route.clear();
    over.clear();
    var u = U();
    var colour = EMBER;
    var alpha = 1;
    var a = 0;
    var b = state.shown;
    if (state.active && state.ms > 0) {
      var p = Math.min(1, (t - state.t0) / state.ms);
      state.shown = state.from + (state.to - state.from) * ease(p);
      if (p >= 1) state.ms = 0;
      b = state.shown;
    }
    if (state.ending) {
      var e = Math.min(1, (t - state.ending.t0) / (reduced() ? 1 : END_MS));
      if (state.ending.kind === "success") alpha = 1 - e;
      else {
        colour = state.ending.kind === "etr" ? RED : BLUE;
        b = state.shown * (1 - ease(e));
      }
      if (e >= 1) {
        state.ending = null;
        state.points = [];
      }
    }
    //cards move (travel, scrolling, the encountered ice lifting): follow them
    if (state.active && state.serverKey && build(state.serverKey)) {
      var goal = state.stops[Math.min(state.stopIdx || 0, state.stops.length - 1)];
      if (state.ms > 0) state.to = goal;
      else b = state.shown = state.to = goal;
    }
    var pts = state.points;
    if ((state.active || state.ending) && pts.length > 1 && b > 0) {
      route.lineStyle(9.5 * u, colour, 0.12 * alpha);
      solid(route, pts, a, b);
      route.lineStyle(1.5 * u, colour, 0.95 * alpha);
      dashes(route, pts, a, b, reduced() ? 0 : -(t / 1000) * 24 * u);
      //the marker diamond at the head
      var head = pointAt(pts, b);
      var m = 5 * u;
      over.lineStyle(1 * u, 0xece6d6, 0.9 * alpha);
      over.beginFill(colour, alpha);
      over.drawPolygon([head.x, head.y - m, head.x + m, head.y, head.x, head.y + m, head.x - m, head.y]);
      over.endFill();
    }
    //the encountered ice's ember rim, lifted with it
    var lr = state.lifted;
    if (lr && lr.sprite && lr.sprite.visible) {
      var v = visual(lr);
      over.lineStyle(2 * u, EMBER, 0.9);
      over.drawRoundedRect(v.x - v.box.x, v.y - v.box.y, 2 * v.box.x, 2 * v.box.y, 4 * u);
    }
    //the breach ring
    if (state.ring) {
      var r = Math.min(1, (t - state.ring.t0) / RING_MS);
      over.lineStyle(2 * u, EMBER, 0.85 * (1 - r));
      over.drawCircle(state.ring.x, state.ring.y, (20 + 60 * ease(r)) * u);
      if (r >= 1) state.ring = null;
    }
  }

  //the corp cards outside the attacked server
  function inAttacked(card, server) {
    if (server === corp.HQ && card === corp.identityCard) return true;
    if (server === corp.RnD && corp.RnD.cards.indexOf(card) >= 0) return true;
    if (server === corp.archives && corp.archives.cards.indexOf(card) >= 0) return true;
    return typeof GetServer === "function" && GetServer(card) === server;
  }
  function setLift(renderer) {
    if (state.lifted === renderer) return;
    if (state.lifted) state.lifted.runLift = 0;
    state.lifted = renderer;
    if (renderer) renderer.runLift = 1;
  }

  function reset() {
    state.active = false;
    state.points = [];
    state.stops = [];
    state.shown = state.from = state.to = 0;
    state.t0 = state.ms = 0;
    state.ending = null;
    state.ring = null;
    state.etr = false;
    state.serverKey = null;
    state.declared = false;
    setLift(null);
    clearDims();
  }

  //called at the end of every Render
  function Sync() {
    if (!ensure()) return;
    var server = typeof attackedServer !== "undefined" ? attackedServer : null;
    if (!server || textMode()) {
      state.over = null;
      if (state.dimmed) clearDims();
      if (state.active) {
        //the run ended without the bus saying how (a rewind, a forced end): just go
        state.active = false;
        if (!state.ending) state.points = [];
        setLift(null);
      }
      return;
    }
    //the run has ended; its server stays set until the run's last step clears it
    if (state.over === server) return;
    var fresh = !state.active || state.serverKey !== server;
    if (fresh) {
      var declared = state.declared;
      reset();
      state.declared = declared;
      state.active = true;
      state.serverKey = server;
    }
    if (!build(server)) return;
    state.stopIdx = Math.max(0, Math.min(state.stops.length - 1, targetStop()));
    var stop = state.stops[state.stopIdx];
    if (fresh) {
      state.shown = 0;
      tweenTo(stop, DRAW_IN_MS);
    } else tweenTo(stop, STEP_MS);
    //lift the encountered ice; dim the rest of the corp's board
    var enc = typeof CheckEncounter === "function" && CheckEncounter() && approachIce > -1 && approachIce < server.ice.length;
    setLift(enc ? server.ice[approachIce].renderer : null);
    ApplyToAllCards(function (c) {
      if (c.renderer) c.renderer.runDim = c.player === corp && !inAttacked(c, server);
    });
    state.dimmed = true;
  }
  function clearDims() {
    state.dimmed = false;
    if (typeof ApplyToAllCards === "function")
      ApplyToAllCards(function (c) {
        if (c.renderer) c.renderer.runDim = false;
      });
  }

  //the bus (mobile/events.js) loads after this file, so listen from the first Render
  function listen() {
    if (typeof AnraEvents === "undefined") return;
    //the route starts drawing as the run is declared, not after the run-begins window
    AnraEvents.on("run-start", function () {
      state.active = false;
      state.over = null;
      state.declared = true;
      Sync();
    });
    AnraEvents.on("phase", function () {
      if (state.declared && approachIce > -1) state.declared = false;
    });
    AnraEvents.on("end-the-run", function () {
      state.etr = true;
    });
    AnraEvents.on("run-success", function () {
      if (!state.active || !state.serverKey) return;
      var a = serverAnchor(state.serverKey);
      if (a && !reduced()) state.ring = { x: a.x, y: a.y, t0: now() };
    });
    //the game can end inside a run (a seventh point, a flatline) without a run-end: the route fades as on success
    AnraEvents.on("win", function () {
      end("success");
    });
    AnraEvents.on("run-end", function (e) {
      end(e.successful ? "success" : state.etr ? "etr" : "jackout");
    });
    function end(kind) {
      if (!state.active) return;
      finish();
      state.ending = { kind: kind, t0: now() };
      state.active = false;
      state.etr = false;
      state.over = state.serverKey;
      setLift(null);
      clearDims();
    }
    AnraEvents.on("rewind", function () {
      reset();
    });
  }

  return {
    Sync: Sync,
    state: state,
    SetDivider: function (d) {
      divider = d;
    },
  };
})();
