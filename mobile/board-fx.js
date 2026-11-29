// Board moments (tracker #6, docs/design.md §8): the HUD and board half of each game moment. Sound and vibration
// come from mobile/feedback.js and motion timing from mobile/feel.js; all three subscribe to the same event on the
// bus (mobile/events.js), so a moment's sound, haptic, ticker and board effect land together, once.
//
// - Ticker: the opponent's last action as one short line in the status strip's phase line ("Rezzed Tithe") for 4 s,
//   and as a toast under the strip centre ("Corp rezzed Tithe on HQ", with the art when the viewer can see it).
// - Opponent turn (#10): tells before the AI installs, rezzes or runs, and a one-sentence digest of its turn when the
//   viewer's turn starts. The AI's played cards sit large at centre for about a second (engine/utility.js
//   MoveCardTriggers, engine/portrait.js).
// - Damage: an ember flash over the field (120 ms at .18) and a 6 px horizontal shake.
// - Tags and bad publicity: the strip chip rises in (engine/hud.js); the results panel waits 1 s after the last
//   effect (Hud.ShowResults).
// Rows owned by their own items build on this: the run route (#12), agenda moment (#15), damage hit-stop (#42), rez
// and subroutine beats (#43), counters (#41) and the access/encounter sheets (#81).
(function () {
  if (!window.AnraEvents) return;
  var TICK_MS = 4000;

  function opponent(side) {
    return typeof viewingPlayer !== "undefined" && typeof EventSide === "function" && side && EventSide(viewingPlayer) !== side;
  }
  function name(card) {
    return !card || card === "[hidden card]" ? "a card" : card;
  }
  function textMode() {
    return typeof accessibilityMode !== "undefined" && accessibilityMode == "text";
  }

  function sideName(side) {
    return side === "corp" ? "Corp" : side === "runner" ? "Runner" : "";
  }
  function speed() {
    return window.Feel ? Feel.speed() : 1;
  }

  // ---- toasts (#10): the opponent's action as a sentence with the card's art under the strip centre, 1.3 s at
  // normal speed; a repeat of the same action folds into the newest toast (x2), at most two show at once, and a tap
  // opens the card in the reader
  var TOAST_MS = 1300;
  function toastBox() {
    var box = document.getElementById("fx-toasts");
    if (!box) {
      box = document.createElement("div");
      box.id = "fx-toasts";
      box.setAttribute("aria-live", "polite");
      document.body.appendChild(box);
    }
    return box;
  }
  function cardFor(image) {
    var found = null;
    if (!image || typeof ApplyToAllCards !== "function") return null;
    ApplyToAllCards(function (c) {
      if (!found && c.imageFile === image && PlayerCanLook(viewingPlayer, c)) found = c;
    });
    return found;
  }
  function dropToast(el) {
    clearTimeout(el.anraTimer);
    if (!el.parentNode) return;
    el.classList.add("out");
    setTimeout(function () {
      el.remove();
    }, 160);
  }
  function toast(text, image, key) {
    if (textMode()) return;
    var box = toastBox();
    var ms = Math.max(500, TOAST_MS / speed());
    var last = box.lastElementChild;
    if (last && last.anraKey === key && !last.classList.contains("out")) {
      last.anraCount++;
      last.querySelector(".fx-toast-text").textContent = text + " ×" + last.anraCount;
      clearTimeout(last.anraTimer);
      last.anraTimer = setTimeout(function () {
        dropToast(last);
      }, ms);
      return;
    }
    var live = box.querySelectorAll(".fx-toast:not(.out)");
    for (var i = 0; i <= live.length - 2; i++) dropToast(live[i]);
    var el = document.createElement("button");
    el.type = "button";
    el.className = "fx-toast";
    el.anraKey = key;
    el.anraCount = 1;
    if (image) {
      var img = document.createElement("img");
      img.alt = "";
      img.src = "images/" + image;
      el.appendChild(img);
    }
    var span = document.createElement("span");
    span.className = "fx-toast-text";
    span.textContent = text;
    el.appendChild(span);
    el.addEventListener("click", function () {
      var card = cardFor(image);
      dropToast(el);
      if (card && typeof ShowCardReader === "function") ShowCardReader(card);
    });
    box.appendChild(el);
    el.anraTimer = setTimeout(function () {
      dropToast(el);
    }, ms);
  }

  // the phase line ticker (4 s) and a toast for one opponent action
  function tick(side, verb, what, where, image) {
    var line = verb + " " + what + (where ? " · " + where : "");
    if (window.Hud && Hud.Ticker) Hud.Ticker(line, TICK_MS);
    toast(sideName(side) + " " + verb.toLowerCase() + " " + what + (where ? (what === "ice" ? " on " : " in ") + where : ""), image, verb + "|" + what + "|" + (where || ""));
    note(verb.toLowerCase(), what, where);
  }

  // ---- opponent actions
  AnraEvents.on("install", function (e) {
    if (!opponent(e.player)) return;
    tick(e.player, "Installed", e.ice ? "ice" : name(e.card), e.server, e.image);
  });
  //the played card sits large at the centre (engine/portrait.js) for a second after it is revealed, before the
  //next step puts it in the discard pile; a tap ends the hold
  AnraEvents.on("play", function (e) {
    if (!opponent(e.player)) return;
    tick(e.player, "Played", name(e.card), null, e.image);
    if (!window.Feel || textMode()) return;
    //a second at the centre after its trip there (up to 400 ms, which starts on the next frame)
    var trip = typeof CardRenderer !== "undefined" ? 400 / CardRenderer.TravelSpeed() : 0;
    Feel.hold(1000 / speed() + trip);
  });
  AnraEvents.on("rez", function (e) {
    if (opponent("corp")) tick("corp", "Rezzed", name(e.card), e.server, e.image);
  });
  AnraEvents.on("derez", function (e) {
    if (opponent("runner")) tick("runner", "Derezzed", name(e.card), null, null);
  });
  AnraEvents.on("advance", function (e) {
    if (opponent("corp")) tick("corp", "Advanced", name(e.card), e.server, null);
  });
  AnraEvents.on("score", function (e) {
    if (opponent("corp")) tick("corp", "Scored", name(e.card), null, e.image);
  });
  AnraEvents.on("steal", function (e) {
    if (opponent("runner")) tick("runner", "Stole", name(e.card), null, e.image);
  });
  AnraEvents.on("purge", function () {
    if (opponent("corp")) tick("corp", "Purged", "viruses", null, null);
  });
  AnraEvents.on("expose", function (e) {
    if (opponent("runner")) tick("runner", "Exposed", name(e.card), null, null);
  });

  // ---- tells (#10): before the AI installs, rezzes or runs, what it is about to touch breathes for 350 ms (the
  // identity standing for its hand on an install, the card it rezzes, the server it installs in or runs on). A tap
  // ends it; Fast speed, reduced motion and text mode skip it. Engine call sites: Main and SelectChoice.
  var TELL_MS = 350;
  var tellFor = null; //the AI's last command, waiting for the choice that names its target
  function spriteOf(card) {
    var r = card && card.renderer;
    return r && r.sprite && r.sprite.visible && r.sprite.transform ? r.sprite : null;
  }
  function serverSprites(server) {
    var out = [];
    if (!server) return out;
    (server.ice || []).concat(server.root || []).forEach(function (c) {
      var sp = spriteOf(c);
      if (sp) out.push(sp);
    });
    if (typeof corp !== "undefined" && server === corp.HQ) {
      var id = spriteOf(corp.identityCard);
      if (id) out.push(id);
    } else if (server.cards && server.cards.length) {
      var top = spriteOf(server.cards[server.cards.length - 1]);
      if (top) out.push(top);
    }
    return out;
  }
  function tellSkipped() {
    return textMode() || (window.Motion && Motion.reduced()) || speed() >= 2 || typeof viewingPlayer === "undefined" || activePlayer == viewingPlayer;
  }
  function breathe(sprites, done) {
    if (!sprites.length || !window.Feel) return done();
    var ms = TELL_MS / speed();
    sprites.forEach(function (sp, i) {
      setTimeout(function () {
        Feel.juice(sp, 0.05, 0, "action", ms);
      }, i * 40);
    });
    var fired = false;
    var timer;
    function go() {
      if (fired) return;
      fired = true;
      clearTimeout(timer);
      document.removeEventListener("pointerdown", go, true);
      done();
    }
    timer = setTimeout(go, ms + 40 * (sprites.length - 1));
    document.addEventListener("pointerdown", go, true);
  }
  window.BoardFx = {
    //the AI chose a command (Main): an install ripples its identity, standing in for the hand it plays from
    command: function (command, done) {
      tellFor = command === "install" || command === "rez" || command === "run" ? command : null;
      if (command !== "install" || tellSkipped()) return done();
      breathe([spriteOf(activePlayer.identityCard)].filter(Boolean), done);
    },
    //the AI resolved a choice (SelectChoice): the first that names a server or an installed card after an install,
    //rez or run command is its target
    choice: function (option, done) {
      if (!tellFor || !option || tellSkipped()) return done();
      var sprites = [];
      if (option.server) sprites = serverSprites(option.server);
      else if (option.card && typeof CheckInstalled === "function" && CheckInstalled(option.card)) {
        var sp = spriteOf(option.card);
        if (sp) sprites = [sp];
      }
      if (!sprites.length) return done();
      tellFor = null;
      breathe(sprites, done);
    },
  };

  // ---- turn digest (#10): the opponent's turn in one sentence when the viewer's turn starts ("Corp drew, gained
  // 2 credits, installed ice on R&D and advanced a card in Remote 2"), about 90 characters with "+N more" opening the
  // log. Built from the bus, whose payloads already hide face-down cards. With Narrate AI on it is spoken and stays
  // as a caption until dismissed.
  var DIGEST_MS = 3000;
  var digest = null;
  function creditsOf(side) {
    if (typeof corp === "undefined") return 0;
    return side === "corp" ? corp.creditPool : runner.creditPool;
  }
  //the opponent's turn starts with its first phase ("Corp 1.1"), which turn 1 has too though it fires no turn event;
  //the setup and mulligans before it stay out of the digest
  AnraEvents.on("phase", function (e) {
    if (opponent(e.turn) && / 1\.1$/.test(e.id || "") && !e.resumed) digest = { side: e.turn, credits: creditsOf(e.turn), parts: [], drew: 0, runs: [] };
  });
  //one part per verb and card ("installed ice"), listing its servers: "installed ice on R&D and HQ"
  function note(verb, what, where) {
    if (!digest) return;
    var key = verb + "|" + what;
    var part = null;
    for (var i = 0; i < digest.parts.length; i++) if (digest.parts[i].key === key) part = digest.parts[i];
    if (!part) digest.parts.push((part = { key: key, verb: verb, what: what, wheres: [], n: 0 }));
    part.n++;
    if (where && part.wheres.indexOf(where) < 0) part.wheres.push(where);
  }
  AnraEvents.on("draw", function (e) {
    if (digest && opponent(e.player) && e.count > 0) digest.drew += e.count;
  });
  AnraEvents.on("run-start", function (e) {
    if (digest && opponent("runner") && e.server) digest.runs.push(e.server);
  });
  var TIMES = ["", "", " twice", " three times"];
  function phrase(p) {
    var where = p.wheres.length ? (p.what === "ice" ? " on " : " in ") + join(p.wheres) : "";
    var what = p.what;
    if (p.n > 1 && (what === "a card" || what === "ice") && p.verb !== "advanced") what = what === "ice" ? p.n + " ice" : p.n + " cards";
    else if (p.n > 1) where += TIMES[p.n] || " " + p.n + " times";
    return p.verb + " " + what + where;
  }
  function Summarise(d) {
    var parts = [];
    if (d.drew) parts.push(d.drew > 1 ? "drew " + d.drew + " cards" : "drew");
    var gained = creditsOf(d.side) - d.credits;
    if (gained > 0) parts.push("gained " + gained + (gained === 1 ? " credit" : " credits"));
    d.parts.forEach(function (p) {
      parts.push(phrase(p));
    });
    var runs = {};
    d.runs.forEach(function (s) {
      runs[s] = (runs[s] || 0) + 1;
    });
    for (var s in runs) parts.push("ran on " + s + (runs[s] > 1 ? TIMES[runs[s]] || " " + runs[s] + " times" : ""));
    if (!parts.length) return null;
    var head = sideName(d.side) + " ";
    var shown = [];
    for (var i = 0; i < parts.length; i++) {
      var trial = shown.concat(parts[i]);
      if (shown.length && (head + join(trial)).length > 90) break;
      shown = trial;
    }
    return { text: head + join(shown), more: parts.length - shown.length, full: head + join(parts) };
  }
  function join(list) {
    return list.length < 2 ? list.join("") : list.slice(0, -1).join(", ") + " and " + list[list.length - 1];
  }
  window.SummariseTurn = Summarise;

  function narrating() {
    var n = document.getElementById("narration");
    return !!(n && n.checked);
  }
  function showDigest(sum) {
    var old = document.getElementById("turn-digest");
    if (old) old.remove();
    if (!sum || textMode()) return;
    var caption = narrating();
    var el = document.createElement("div");
    el.id = "turn-digest";
    el.className = caption ? "caption" : "";
    el.setAttribute("role", "status");
    el.innerHTML = '<div class="eyebrow">Your turn</div><p></p>';
    el.querySelector("p").textContent = sum.text + ".";
    if (sum.more > 0) {
      var more = document.createElement("button");
      more.type = "button";
      more.className = "digest-more";
      more.textContent = "+" + sum.more + " more";
      more.addEventListener("click", function (ev) {
        ev.stopPropagation();
        close();
        if (window.Hud && Hud.ToggleLog) Hud.ToggleLog(true);
      });
      el.appendChild(more);
    }
    function close() {
      clearTimeout(el.anraTimer);
      el.classList.add("out");
      setTimeout(function () {
        el.remove();
      }, 160);
    }
    el.addEventListener("click", close);
    document.body.appendChild(el);
    if (caption) {
      if (window.speechSynthesis && typeof SpeechSynthesisUtterance !== "undefined") {
        var u = new SpeechSynthesisUtterance("Your turn. " + sum.full);
        u.lang = "en-US";
        speechSynthesis.speak(u);
      }
    } else el.anraTimer = setTimeout(close, DIGEST_MS);
  }

  // ---- damage
  AnraEvents.on("damage", function (e) {
    if (!(e.amount > 0) || !window.Feel) return;
    Feel.flash("var(--ember)", 120, 0.18);
    Feel.shake(6, 320);
  });

  // the viewer's turn start takes the phase line back (YOUR TURN) and sums up the opponent's turn
  AnraEvents.on("turn", function (e) {
    if (opponent(e.player)) return;
    if (window.Hud && Hud.Ticker) Hud.Ticker(null);
    var d = digest;
    digest = null;
    if (d) showDigest(Summarise(d));
  });

  // an undo clears what was on screen for the undone moments
  AnraEvents.on("rewind", function () {
    if (window.Hud && Hud.Ticker) Hud.Ticker(null);
    var box = document.getElementById("fx-toasts");
    if (box) box.innerHTML = "";
    var d = document.getElementById("turn-digest");
    if (d) d.remove();
    digest = null;
  });
})();
