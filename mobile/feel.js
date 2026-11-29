// Feel (tracker #8): the one place game motion is timed, so every effect agrees on speed, reduced motion and the
// frame budget.
//
// - Motion.level "full" | "reduced": prefers-reduced-motion, or the "anra.motion" pref (auto | full | reduced).
//   Perf.level "full" | "low": below 50 fps the touch and action tiers' juice and idle sway stop until the frame rate
//   is back at 57+ for two seconds. Both are mirrored on <html data-motion data-perf> for CSS.
// - Feel.speed(): one factor from the game speed preset (Slow 0.5, Normal 1, Fast 4). Ceremonies and holds divide
//   their time by it; a ceremony played three or more times takes 40% less (Feel.ceremonyMs).
// - Feel.tween(target, to, {ms, delay, ease, onUpdate, onComplete}): ms-based (never frame-counted; the Pixel 8 runs
//   at 120 Hz) on PIXI.ticker.shared; Feel.kill(target); Feel.skip() finishes everything now. Any tap skips.
// - Feel.juice(sprite, amount, rot, tier, ms): a Balatro-style wobble that ends exactly where it started. A card's
//   sprite (sprite.anraJuice, set in its constructor) is wobbled by its own tick; other sprites directly.
// - Feel.flash(colour, ms), Feel.floater(text, x, y, colour), Feel.trauma(amount): screen flash, a rising number, shake.
// - Feel.hold(ms): the main loop (engine/command.js) waits max(mainLoopDelay, hold) before the next step, so a
//   ceremony outlasts the AI's 350 ms beat.
// - Feel.TIERS: four fixed strengths. Each moment belongs to one tier; tiers are never borrowed for another moment.
//
// Everything is a no-op in text mode (accessibilityMode "text"), and juice, shake, flashes and particles stop under
// reduced motion; card moves become 120 ms fades there (cardrenderer.js).
(function () {
  var html = document.documentElement;
  var now = function () {
    return performance.now();
  };
  var textMode = function () {
    return typeof accessibilityMode !== "undefined" && accessibilityMode == "text";
  };

  // ---------------------------------------------------------------- Motion
  var reducedQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var Motion = {
    level: "full",
    pref: function () {
      try {
        return localStorage.getItem("anra.motion") || "auto";
      } catch (e) {
        return "auto";
      }
    },
    setPref: function (v) {
      try {
        localStorage.setItem("anra.motion", v);
      } catch (e) {}
      Motion.update();
    },
    update: function () {
      var p = Motion.pref();
      Motion.level = p === "reduced" || (p === "auto" && reducedQuery && reducedQuery.matches) ? "reduced" : "full";
      html.setAttribute("data-motion", Motion.level);
    },
    reduced: function () {
      return Motion.level === "reduced";
    },
  };
  if (reducedQuery && reducedQuery.addEventListener) reducedQuery.addEventListener("change", Motion.update);
  Motion.update();

  // ---------------------------------------------------------------- Perf
  var Perf = {
    level: "full",
    fps: 60,
    forced: null, //a test can pin the measured rate: Perf.force(40), Perf.force(null)
    windowMs: 0,
    frames: 0,
    goodWindows: 0,
    force: function (fps) {
      Perf.forced = fps;
      Perf.windowMs = 0;
      Perf.frames = 0;
    },
    //T1/T2 effects (touch and action juice, idle sway) only run with the frame budget to spare
    allows: function (tier) {
      return Perf.level === "full" || (tier !== "touch" && tier !== "action" && tier !== "sway");
    },
    sample: function (elapsedMS) {
      Perf.windowMs += elapsedMS;
      Perf.frames++;
      if (Perf.windowMs < 1000) return;
      Perf.fps = Perf.forced != null ? Perf.forced : (Perf.frames * 1000) / Perf.windowMs;
      Perf.windowMs = 0;
      Perf.frames = 0;
      if (Perf.fps < 50) {
        Perf.goodWindows = 0;
        Perf.set("low");
      } else if (Perf.fps >= 57) {
        if (++Perf.goodWindows >= 2) Perf.set("full");
      } else Perf.goodWindows = 0;
    },
    set: function (level) {
      if (Perf.level === level) return;
      Perf.level = level;
      html.setAttribute("data-perf", level);
    },
  };
  html.setAttribute("data-perf", Perf.level);

  // ---------------------------------------------------------------- speed and tiers
  var TIERS = Object.freeze({
    touch: Object.freeze({ juice: 0.05, rot: 0, ms: 160, trauma: 0 }), //a tap landed
    action: Object.freeze({ juice: 0.12, rot: 0.03, ms: 280, trauma: 0 }), //a card was played, installed, rezzed
    state: Object.freeze({ juice: 0.2, rot: 0.05, ms: 450, trauma: 0.15 }), //the game changed shape: damage, tags, a run's end
    climax: Object.freeze({ juice: 0.35, rot: 0.08, ms: 900, trauma: 0.3 }), //points scored or stolen, the game won
  });

  function speed() {
    var d = typeof mainLoopDelay === "number" ? mainLoopDelay : 350;
    if (d >= 1000) return 0.5;
    if (d <= 100) return 4;
    return 350 / d;
  }

  var plays = {};
  function ceremonyMs(name, ms) {
    plays[name] = (plays[name] || 0) + 1;
    if (plays[name] >= 3) ms *= 0.6; //familiar ceremonies get out of the way
    return ms / speed();
  }

  // ---------------------------------------------------------------- tweens
  var EASE = {
    linear: function (t) {
      return t;
    },
    outQuad: function (t) {
      return 1 - (1 - t) * (1 - t);
    },
    outCubic: function (t) {
      return 1 - Math.pow(1 - t, 3);
    },
    inOutCubic: function (t) {
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    },
    outBack: function (t) {
      var c1 = 1.70158;
      var c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },
  };

  var tweens = [];
  var juices = [];

  function finishTween(tw) {
    for (var k in tw.to) tw.target[k] = tw.to[k];
    if (tw.onUpdate) tw.onUpdate(1);
    if (tw.onComplete) tw.onComplete();
  }

  // ---------------------------------------------------------------- juice
  function applyJuice(j, s, r) {
    var sp = j.sprite;
    if (sp.anraJuice) {
      //a card: its tick applies the offset on top of where it is animating to
      sp.anraJuice.s = s;
      sp.anraJuice.r = r;
    } else if (sp.scale) {
      sp.scale.x = j.base.sx * (1 + s);
      sp.scale.y = j.base.sy * (1 + s);
      sp.rotation = j.base.r + r;
    }
  }

  // ---------------------------------------------------------------- trauma (screen shake on the canvas element)
  var trauma = 0;
  function shakeTarget() {
    return typeof cardRenderer !== "undefined" && cardRenderer.app ? cardRenderer.app.view : null;
  }

  // ---------------------------------------------------------------- hold
  var holdUntil = 0;

  // ---------------------------------------------------------------- the frame
  var started = false;
  function start() {
    if (started || typeof PIXI === "undefined" || !PIXI.ticker) return;
    started = true;
    PIXI.ticker.shared.add(frame);
  }

  function frame() {
    var dt = PIXI.ticker.shared.elapsedMS;
    Perf.sample(dt);
    var t = now();
    for (var i = tweens.length - 1; i >= 0; i--) {
      var tw = tweens[i];
      if (t < tw.begin) continue;
      if (!tw.from) {
        tw.from = {};
        for (var k in tw.to) tw.from[k] = tw.target[k];
      }
      var p = tw.ms > 0 ? Math.min(1, (t - tw.begin) / tw.ms) : 1;
      var e = tw.ease(p);
      for (var k2 in tw.to) tw.target[k2] = tw.from[k2] + (tw.to[k2] - tw.from[k2]) * e;
      if (tw.onUpdate) tw.onUpdate(p);
      if (p >= 1) {
        tweens.splice(i, 1);
        if (tw.onComplete) tw.onComplete();
      }
    }
    for (var j = juices.length - 1; j >= 0; j--) {
      var ju = juices[j];
      var el = (t - ju.begin) / 1000;
      var p2 = Math.min(1, (t - ju.begin) / ju.ms);
      var decay = 1 - p2;
      if (p2 >= 1 || !ju.sprite.transform) {
        if (ju.sprite.transform) applyJuice(ju, 0, 0);
        juices.splice(j, 1);
        continue;
      }
      applyJuice(ju, ju.amount * Math.sin(50.8 * el) * decay * decay * decay, ju.rot * Math.sin(40.8 * el) * decay * decay);
    }
    if (trauma > 0) {
      var view = shakeTarget();
      trauma = Math.max(0, trauma - dt / 700);
      if (view) {
        if (trauma > 0) {
          var shake = trauma * trauma;
          view.style.transform =
            "translate(" + (8 * shake * (Math.random() * 2 - 1)).toFixed(1) + "px," + (8 * shake * (Math.random() * 2 - 1)).toFixed(1) + "px)";
        } else view.style.transform = "";
      }
    }
  }

  // ---------------------------------------------------------------- DOM effects
  function layer(cls) {
    var el = document.createElement("div");
    el.className = cls;
    document.body.appendChild(el);
    return el;
  }

  var Feel = {
    TIERS: TIERS,
    EASE: EASE,
    speed: speed,
    ceremonyMs: ceremonyMs,

    tween: function (target, to, opts) {
      opts = opts || {};
      start();
      var ms = opts.ms == null ? 240 : opts.ms;
      if (Motion.reduced() || textMode()) ms = to && "alpha" in to && Object.keys(to).length === 1 ? Math.min(ms, 120) : 0;
      Feel.kill(target, false, Object.keys(to));
      var tw = {
        target: target,
        to: to,
        ms: ms,
        begin: now() + (opts.delay || 0),
        ease: typeof opts.ease === "function" ? opts.ease : EASE[opts.ease || "outCubic"],
        onUpdate: opts.onUpdate,
        onComplete: opts.onComplete,
      };
      tweens.push(tw);
      return tw;
    },

    //stop the target's tweens (only those touching keys, when given); complete=true jumps them to their end
    kill: function (target, complete, keys) {
      for (var i = tweens.length - 1; i >= 0; i--) {
        var tw = tweens[i];
        if (tw.target !== target) continue;
        if (keys && !keys.some(function (k) { return k in tw.to; })) continue;
        tweens.splice(i, 1);
        if (complete) finishTween(tw);
      }
    },

    //finish every tween, wobble, shake and hold now (a tap anywhere)
    skip: function () {
      var list = tweens;
      tweens = [];
      list.forEach(finishTween);
      juices.forEach(function (j) {
        if (j.sprite.transform) applyJuice(j, 0, 0);
      });
      juices = [];
      trauma = 0;
      var view = shakeTarget();
      if (view) view.style.transform = "";
      holdUntil = 0;
      var f = document.querySelectorAll(".feel-flash, .feel-floater");
      for (var i = 0; i < f.length; i++) f[i].remove();
    },

    busy: function () {
      return tweens.length > 0 || juices.length > 0 || trauma > 0 || holdUntil > now();
    },

    juice: function (sprite, amount, rot, tier, ms) {
      if (!sprite || Motion.reduced() || textMode()) return;
      if (!Perf.allows(tier || "action")) return;
      start();
      for (var i = juices.length - 1; i >= 0; i--) if (juices[i].sprite === sprite) juices.splice(i, 1);
      var j = {
        sprite: sprite,
        amount: amount == null ? 0.2 : amount,
        rot: rot || 0,
        ms: ms || 400,
        begin: now(),
        base: sprite.anraJuice ? null : { sx: sprite.scale.x, sy: sprite.scale.y, r: sprite.rotation },
      };
      juices.push(j);
    },

    //a horizontal shake of the board, px at its widest, decaying over ms (damage, design.md §7)
    shake: function (px, ms) {
      var view = shakeTarget();
      if (!view || Motion.reduced() || textMode()) return;
      var o = { p: 0 };
      Feel.tween(o, { p: 1 }, {
        ms: ms || 320,
        ease: "linear",
        onUpdate: function () {
          var x = px * Math.sin(o.p * Math.PI * 6) * (1 - o.p);
          view.style.transform = o.p >= 1 ? "" : "translateX(" + x.toFixed(1) + "px)";
        },
      });
    },

    trauma: function (amount) {
      if (Motion.reduced() || textMode() || !amount) return;
      start();
      trauma = Math.min(1, trauma + amount);
    },

    flash: function (colour, ms, alpha) {
      if (Motion.reduced() || textMode()) return;
      var el = layer("feel-flash");
      el.style.background = colour || "var(--gold)";
      var a = el.animate([{ opacity: alpha == null ? 0.22 : alpha }, { opacity: 0 }], { duration: ms || 300, easing: "ease-out" });
      a.onfinish = function () {
        el.remove();
      };
    },

    floater: function (text, x, y, colour) {
      if (textMode()) return;
      var el = layer("feel-floater");
      el.textContent = text;
      el.style.left = x + "px";
      el.style.top = y + "px";
      if (colour) el.style.color = colour;
      var rise = Motion.reduced() ? 0 : -28;
      var a = el.animate(
        [
          { opacity: 0, transform: "translate(-50%, -50%)" },
          { opacity: 1, transform: "translate(-50%, -50%)", offset: 0.15 },
          { opacity: 0, transform: "translate(-50%, calc(-50% + " + rise + "px))" },
        ],
        { duration: Motion.reduced() ? 900 : 900 / speed(), easing: "ease-out" }
      );
      a.onfinish = function () {
        el.remove();
      };
    },

    hold: function (ms) {
      holdUntil = Math.max(holdUntil, now() + ms);
    },

    holdRemaining: function () {
      return Math.max(0, holdUntil - now());
    },
  };

  //a tap anywhere snaps running motion to its end (the tap itself still does its job)
  document.addEventListener(
    "pointerdown",
    function () {
      if (Feel.busy()) Feel.skip();
    },
    { capture: true, passive: true }
  );

  // ---------------------------------------------------------------- ceremonies on the event bus
  //Points scored or stolen (the climax tier): the agenda wobbles, the screen warms and shakes, a floater names the
  //total, and the game holds until it is over. #15 builds the full agenda moment on this.
  function agendaCeremony(side, e) {
    if (typeof corp === "undefined" || textMode()) return;
    var area = side === "runner" ? runner.scoreArea : corp.scoreArea;
    var card = area[area.length - 1];
    var tier = TIERS.climax;
    var ms = ceremonyMs("agenda", tier.ms);
    if (card && card.renderer) Feel.juice(card.renderer.sprite, tier.juice, tier.rot, "climax", ms);
    Feel.flash("var(--gold)", ms * 0.6, 0.18);
    Feel.trauma(tier.trauma);
    if (e && e.agendaPoints) {
      var status = document.getElementById("status");
      var r = status ? status.getBoundingClientRect() : null;
      if (r) Feel.floater("+" + e.agendaPoints, r.left + r.width / 2, r.bottom + 18, "var(--gold-bright)");
    }
    Feel.hold(ms);
  }

  if (window.AnraEvents) {
    AnraEvents.on("steal", function (e) {
      agendaCeremony("runner", e);
    });
    AnraEvents.on("score", function (e) {
      agendaCeremony("corp", e);
    });
  }

  window.Motion = Motion;
  window.Perf = Perf;
  window.Feel = Feel;
  //the frame-budget watch runs from load on pages with Pixi (the board)
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
