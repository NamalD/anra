//HUD (docs/design.md §6 HUD): the status strip across the top and the dock along the bottom.
//
//The status strip (#status) shows both sides: identity portrait with its faction stripe and hand count ("5/5"), name,
//credits and click pips, with the side whose turn it isn't at .62; the centre carries the agenda race (one pip per
//point to AgendaPointsToWin(), each side filling towards the centre glyph, pulsing as points land) over the phase line
//("Turn 6 · Runner"), and opens the log sheet, which leads with each side's scored and stolen agendas (#19).
//Tags, bad publicity and core damage appear as chips only when they matter. An over-full hand turns the portrait's
//count warning and the name to "Over by 2", and in that side's discard phase the phase line reads "Discard 2 · 7/5". Credits and tags are
//controls as well as readouts: tapping your credits takes the click-for-a-credit action and tapping tags removes one,
//where the board's pool counters used to do it.
//
//The dock (#dock) holds the prompt row (#header, which phase.js fills with the phase or instruction, plus the
//auto-continue toggle) and the action row (#menubar's menu button, then #footer's buttons, which command.js writes).
//A MutationObserver styles whatever lands in #footer: one primary (Continue, else the first button that isn't Cancel
//or Jack out), the rest ghosts, Jack out as danger, and moves the auto-continue toggle and timer into the dock frame.
//It never reorders #footer's buttons (that would retrigger it); CSS puts the primary first.
var Hud = {
  built: false,
  last: {},
  seen: {}, //tag and bad-publicity counts at the last update, so a new one rises in
  ticker: null,

  Build: function () {
    if (this.built) return;
    this.built = true;
    var side = function (who) {
      return (
        '<div class="side ' + who + (who === "runner" ? " r" : "") + '">' +
        '<div class="port"><img alt=""><i></i><b class="hand"></b></div>' +
        '<div class="stats"><div class="nm"></div><div class="res"></div></div>' +
        "</div>"
      );
    };
    $("#status").html(
      side("corp") +
        '<button class="centre" aria-label="Agendas and game log" onclick="Hud.ToggleLog();">' +
        '<span class="score"><span class="ap cp"></span><i class="glyph" style="--icon:var(--icon-agenda)"></i><span class="ap rp"></span></span>' +
        '<span class="phase"></span>' +
        '<span class="run-line"></span><span class="run-track"></span></button>' +
        side("runner")
    );
    var self = this;
    $("#status").on("click", ".res .c.tap", function () {
      if (GetAvailability(viewingPlayer == corp ? countersUI.credits.corp : countersUI.credits.runner) > 0) ExecuteChosen("gain");
    });
    $("#status").on("click", ".chip.tag.tap", function () {
      if (GetAvailability(countersUI.tag.runner) > 0) ExecuteChosen("remove");
    });
    //the run strip follows every phase change, not only Render, and goes as the run ends (#13)
    if (window.AnraEvents)
      AnraEvents.on("phase", function () {
        self.RunStrip();
      });
    var runClass = document.body.classList.contains("run-active");
    new MutationObserver(function () {
      var now = document.body.classList.contains("run-active");
      if (now !== runClass) {
        runClass = now;
        self.RunStrip();
      }
    }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    //values follow game events within a frame, not only the next Render
    if (window.AnraEvents)
      AnraEvents.on("*", function () {
        if (self.frameQueued) return;
        self.frameQueued = true;
        requestAnimationFrame(function () {
          self.frameQueued = false;
          self.Update();
        });
      });
    this.footerObserver = new MutationObserver(function () {
      self.DressFooter();
    });
    this.footerObserver.observe(document.getElementById("footer"), { childList: true });
    this.DressFooter();
  },

  //one side's resources, in reading order for its end of the strip
  SideHtml: function (player) {
    var isCorp = player == corp;
    var id = player.identityCard;
    var hide = runner.identityCard || {};
    var parts = [];
    var mine = player == viewingPlayer;
    var canGain = mine && GetAvailability(isCorp ? countersUI.credits.corp : countersUI.credits.runner) > 0;
    if (!hide.hideCredits)
      parts.push(
        '<span class="c' + (canGain ? " tap" : "") + '"><i class="glyph" style="--icon:var(--icon-credit)"></i>' + player.creditPool + "</span>"
      );
    if (!hide.hideClicks) {
      var base = isCorp ? 3 : 4;
      var clicks = player.clickTracker || 0;
      var pips = "";
      if (playerTurn == player) for (var i = 0; i < Math.max(base, clicks); i++) pips += i < clicks ? "<i></i>" : '<i class="off"></i>';
      parts.push('<span class="k"><span class="pips sm">' + pips + "</span>" + (playerTurn == player ? clicks : "") + "</span>");
    }
    //chips only when they matter
    //a chip whose count just went up rises in (design.md §8, tags and bad publicity)
    var rise = function (key, n) {
      var up = n > (Hud.seen[key] || 0);
      Hud.seen[key] = n;
      return up ? " rise" : "";
    };
    var tagRise = isCorp ? "" : rise("tags", runner.tags);
    var bpRise = isCorp ? rise("bp", corp.badPublicity) : "";
    if (!isCorp && runner.tags > 0 && !hide.hideTags) {
      var canRemove = mine && GetAvailability(countersUI.tag.runner) > 0;
      parts.push('<span class="chip warn tag' + tagRise + (canRemove ? " tap" : "") + '"><i class="glyph" style="--icon:var(--icon-tag)"></i><span>' + runner.tags + "</span></span>");
    }
    if (isCorp && corp.badPublicity > 0 && !hide.hideBadPublicity)
      parts.push('<span class="chip warn' + bpRise + '"><span>BP ' + corp.badPublicity + "</span></span>");
    if (!isCorp && runner.coreDamage > 0 && !hide.hideCoreDamage)
      parts.push('<span class="chip ember"><i class="glyph" style="--icon:var(--icon-damage)"></i><span>' + runner.coreDamage + "</span></span>");
    var hand = isCorp ? corp.HQ.cards.length : runner.grip.length;
    var max = MaxHandSize(player);
    //an over-full hand: the portrait's count turns warning and the name reads "Over by 2" (a chip would not fit the
    //side at 412 px); in that side's discard phase the centre's phase line counts down instead (PhaseLine)
    var over = hand > max && !hide.hideHandSize;
    //the runner's end of the strip reads right to left
    if (!isCorp) parts.reverse();
    return { id: id, html: parts.join(""), hand: hide.hideHandSize ? "" : hand + "/" + max, over: over, name: over ? "Over by " + (hand - max) : id.title };
  },

  //RUN STRIP (#13): while a run is on, the centre's two rows become "Run · Remote 2" and the run's progress: one pip
  //per ice from the outermost in (hollow unrezzed, filled rezzed, faint passed, ember the one encountered, accent the
  //one approached) and a square for the server, the step, "access N" at breach, and a jack-out glyph while jacking
  //out is an option. For the first three runs each step's hint shows under the strip; it is always the label.
  RunSteps: [
    [/^Run Accessing/, "Access", "Access each card in turn: steal, trash or leave it"],
    [/^Run 2/, "Approach", "The Corp may rez this ice"],
    [/^(Run 3|Encounter)/, "Encounter", "Break subroutines or let them fire"],
    [/^Run Subroutines/, "Subroutines", "Unbroken subroutines fire"],
    [/^Run 4\.6/, "Approach", "The Corp may rez cards in the server"],
    [/^Run 4/, "Movement", "You may jack out, or go on"],
    [/^Run 5/, "Breach", "You get in: access the cards"],
    [/^Run 6/, "Run ends", ""],
  ],
  RunStep: function () {
    var id = (currentPhase && currentPhase.identifier) || "";
    for (var i = 0; i < this.RunSteps.length; i++) if (this.RunSteps[i][0].test(id)) return (this.lastStep = this.RunSteps[i]);
    return this.lastStep || [null, "Run", ""]; //a card's own step mid-run (Stolen, a trace) keeps the run's
  },
  RunTrack: function () {
    var ice = attackedServer.ice;
    var pips = "";
    for (var i = ice.length - 1; i >= 0; i--) {
      var cls = ice[i].rezzed ? "rez" : "unrez";
      if (approachIce > -1 && i > approachIce) cls += " passed";
      else if (approachIce == -1) cls += " passed";
      if (i == approachIce) cls += CheckEncounter() ? " enc" : " cur";
      pips += '<i class="' + cls + '"></i>';
    }
    pips += '<i class="srv' + (approachIce == -1 ? " cur" : "") + '"></i>';
    var step = this.RunStep();
    var extra = "";
    if (step[1] === "Breach") {
      var n = AccessCardList().length;
      if (n) extra = '<span class="acc">access ' + n + "</span>";
    }
    var jack = typeof phaseOptions !== "undefined" && phaseOptions.jack && phaseOptions.jack.length > 0;
    return {
      html: '<span class="pips">' + pips + '</span><span class="step">' + step[1] + "</span>" + extra + (jack ? '<i class="jack" title="You may jack out"></i>' : ""),
      hint: step[2],
      label: "Run on " + ServerName(attackedServer) + ", " + step[1] + (step[2] ? ": " + step[2] : ""),
    };
  },
  RunStrip: function () {
    var on = !!attackedServer && !document.body.classList.contains("game-over");
    $("#status").toggleClass("running", on);
    if (!on) {
      if (this.last.run) {
        this.last.run = "";
        $("#status .run-line, #status .run-track").empty();
        $("#run-hint").remove();
        this.runCounted = false;
        this.lastStep = null;
      }
      return;
    }
    var t = this.RunTrack();
    var line = "Run · " + ServerName(attackedServer);
    var key = line + "|" + t.html;
    if (this.last.run === key) return;
    this.last.run = key;
    $("#status .run-line").text(line);
    $("#status .run-track").html(t.html);
    $("#status .centre").attr("aria-label", t.label + ". Game log");
    //hints for the first three runs
    if (!this.runCounted) {
      this.runCounted = true;
      this.runHinting = AnraPrefs.get("runHints") < 3;
      if (this.runHinting) AnraPrefs.set("runHints", AnraPrefs.get("runHints") + 1);
    }
    var hint = $("#run-hint");
    if (this.runHinting && t.hint && accessibilityMode != "text") {
      if (!hint.length) hint = $('<div id="run-hint" role="status"></div>').appendTo(document.body);
      hint.text(t.hint);
    } else hint.remove();
  },

  //one pip per agenda point needed to win; the points since the last update pulse in. More than ten fall back to "4/12".
  AgendaPips: function (n, max, was) {
    if (!(max > 0) || max > 10) return "<b>" + n + "</b><small>/" + max + "</small>";
    var s = "";
    for (var i = 0; i < max; i++) s += i < n ? '<i class="on' + (i >= was ? " new" : "") + '"></i>' : "<i></i>";
    return s;
  },
  //"Turn 6 · Runner": the round (turnNumber, phase.js) and whose turn it is
  TurnLabel: function (n, side) {
    n = typeof n === "number" ? n : turnNumber;
    side = side || playerTurn;
    return "Turn " + Math.max(1, n) + " · " + (side == corp ? "Corp" : "Runner");
  },
  //the head of the log sheet: each side's scored and stolen agendas
  MatchHead: function () {
    var el = document.getElementById("match-head");
    if (!el) {
      el = document.createElement("div");
      el.id = "match-head";
      document.getElementById("history-wrapper").appendChild(el);
    }
    var win = AgendaPointsToWin();
    var side = function (p, name, verb) {
      var rows = p.scoreArea
        .map(function (c) {
          var img = c.imageFile ? ' style="background-image:url(&quot;images/' + ChangeImageFileToJPG(c.imageFile) + '&quot;)"' : "";
          return '<li><i class="art"' + img + "></i><span>" + c.title + "</span><b>" + (c.agendaPoints || 0) + "</b></li>";
        })
        .join("");
      return (
        '<section><h3>' + name + ' <b>' + AgendaPoints(p) + "/" + win + "</b></h3>" +
        (rows ? "<ul>" + rows + "</ul>" : '<p class="none">Nothing ' + verb + " yet</p>") +
        "</section>"
      );
    };
    el.innerHTML =
      '<div class="eyebrow">' + this.TurnLabel() + "</div>" +
      '<div class="sides">' + side(corp, "Corp", "scored") + side(runner, "Runner", "stolen") + "</div>";
  },

  PhaseLine: function () {
    if (document.body.classList.contains("game-over")) return { text: "Game over", ember: false };
    if (this.ticker) return { text: this.ticker, ember: false, tick: true };
    var p = currentPhase && currentPhase.player;
    if (p && /Discard Phase/.test(currentPhase.title || "")) {
      var hand = p == corp ? corp.HQ.cards.length : runner.grip.length;
      var max = MaxHandSize(p);
      if (hand > max) return { text: "Discard " + (hand - max) + " · " + hand + "/" + max, ember: false, warn: true };
    }
    if (attackedServer) return { text: "Run · " + ServerName(attackedServer), ember: true };
    if (currentPhase && /mulligan/i.test(currentPhase.identifier)) return { text: "Mulligan", ember: false };
    return { text: this.TurnLabel(), ember: false, mine: playerTurn == viewingPlayer };
  },

  //called at the end of Render(); only touches the DOM where something changed
  Update: function () {
    if (!currentPhase || !corp.identityCard || !runner.identityCard) return;
    this.Build();
    var sides = [
      { player: corp, el: $("#status .side.corp") },
      { player: runner, el: $("#status .side.runner") },
    ];
    for (var i = 0; i < sides.length; i++) {
      var p = sides[i].player;
      var el = sides[i].el;
      var info = this.SideHtml(p);
      var key = p == corp ? "corp" : "runner";
      if (this.last[key + "Id"] !== info.id) {
        this.last[key + "Id"] = info.id;
        el.find(".port img").attr("src", "images/" + ChangeImageFileToJPG(info.id.imageFile));
        el.find(".port i").css("background", Board.FactionColour(info.id));
      }
      if (this.last[key + "Name"] !== info.name) {
        this.last[key + "Name"] = info.name;
        el.find(".nm").text(info.name).toggleClass("warn", info.over);
      }
      if (this.last[key + "Res"] !== info.html) {
        this.last[key + "Res"] = info.html;
        el.find(".res").html(info.html);
      }
      if (this.last[key + "Hand"] !== info.hand + info.over) {
        this.last[key + "Hand"] = info.hand + info.over;
        el.find(".port .hand").text(info.hand).toggleClass("over", info.over).attr("aria-label", info.hand ? "Hand " + info.hand.replace("/", " of ") : null);
      }
      el.toggleClass("inactive", playerTurn != p);
    }
    var cp = AgendaPoints(corp);
    var rp = AgendaPoints(runner);
    var win = AgendaPointsToWin();
    var score = cp + "|" + rp + "|" + win;
    if (this.last.score !== score) {
      var was = (this.last.score || "0|0").split("|");
      this.last.score = score;
      $("#status .score .cp").html(this.AgendaPips(cp, win, +was[0]));
      $("#status .score .rp").html(this.AgendaPips(rp, win, +was[1]));
      if (document.body.classList.contains("log-open")) this.MatchHead();
    }
    if (!document.getElementById("status").classList.contains("running")) {
      var label = "Agendas: Corp " + cp + " of " + win + ", Runner " + rp + " of " + win + ". " + this.TurnLabel() + ". Game log";
      if (this.last.label !== label) $("#status .centre").attr("aria-label", (this.last.label = label));
    } else this.last.label = "";
    this.RunStrip();
    if (window.Encounter) Encounter.Update();
    var phase = this.PhaseLine();
    if (this.last.phase !== phase.text) {
      this.last.phase = phase.text;
      var el = $("#status .phase").text(phase.text).attr("title", phase.text).toggleClass("ember", phase.ember).toggleClass("tick", !!phase.tick).toggleClass("mine", !!phase.mine).toggleClass("warn", !!phase.warn).removeClass("swap");
      void el[0].offsetWidth; //restart the crossfade
      el.addClass("swap");
    }
  },

  //Auto skip in the dock and Settings › Play › Auto-continue are one pref (mobile/prefs.js): off, or seconds to wait
  ApplyAutoContinue: function () {
    var v = AnraPrefs.get("autoContinue");
    autoContinue = v !== "off";
    if (autoContinue) {
      autoContinueLimit = Number(v);
      Hud.autoLimit = v;
    }
    autoContinueTimer = 0.0;
    $("#autocontinue").toggleClass("on", autoContinue);
  },
  ToggleAutoContinue: function () {
    AnraPrefs.set("autoContinue", autoContinue ? "off" : Hud.autoLimit || "1");
  },

  //The game holds while the pause menu or the card reader is open, or the app is hidden: Main and an AI choice that
  //lands meanwhile wait here, and the auto-continue timer stops. When the last reason clears, the phase line reads
  //"Resuming" for a beat before play goes on.
  Pause: {
    reasons: {},
    pending: null,
    active: function () {
      for (var k in this.reasons) return true;
      return false;
    },
    //true when paused (fn runs on resume instead)
    hold: function (fn) {
      if (!this.active()) return false;
      this.pending = fn;
      return true;
    },
    set: function (reason, on) {
      var was = this.active();
      if (on) this.reasons[reason] = true;
      else delete this.reasons[reason];
      if (was && !this.active() && this.pending) {
        var self = this;
        var resumeMs = 600;
        Hud.Ticker("Resuming", resumeMs);
        clearTimeout(this.timer);
        this.timer = setTimeout(function () {
          if (self.active() || !self.pending) return;
          var fn = self.pending;
          self.pending = null;
          fn();
        }, resumeMs);
      }
    },
  },

  //the opponent's last action in the phase line for ms (mobile/board-fx.js); null clears it
  Ticker: function (text, ms) {
    clearTimeout(this.tickerTimer);
    this.ticker = text || null;
    if (this.ticker)
      this.tickerTimer = setTimeout(function () {
        Hud.ticker = null;
        Hud.Update();
      }, ms || 4000);
    this.Update();
  },

  //style the buttons command.js and init.js write into #footer
  DressFooter: function () {
    var footer = document.getElementById("footer");
    var aside = document.getElementById("dock-aside");
    var dock = document.getElementById("dock");
    //auto-continue toggle and timer live in the dock frame; drop the ones from the previous footer
    $(aside).children("#autocontinue").remove();
    $(dock).children("#timerbar").remove();
    var auto = footer.querySelector("#autocontinue");
    if (auto) {
      auto.removeAttribute("style");
      auto.className = "autocontinue" + (autoContinue ? " on" : "");
      aside.appendChild(auto);
    }
    var timer = footer.querySelector("#timerbar");
    if (timer) {
      timer.removeAttribute("style");
      timer.style.width = "0%";
      dock.appendChild(timer);
    }
    var buttons = Array.prototype.slice.call(footer.querySelectorAll("button"));
    var primary = null;
    for (var i = 0; i < buttons.length; i++) {
      if (buttons[i].id === "footerbutton-n" || buttons[i].id === "footerbutton-continue") primary = buttons[i];
    }
    if (!primary) {
      for (var i = 0; i < buttons.length; i++) {
        if (!/^(cancel|jack out)$/i.test(buttons[i].textContent.trim())) {
          primary = buttons[i];
          break;
        }
      }
    }
    for (var i = 0; i < buttons.length; i++) {
      var b = buttons[i];
      var danger = b.id === "footerbutton-jack" || /^jack out$/i.test(b.textContent.trim());
      b.className = "btn " + (b === primary ? "primary" : "ghost") + (danger ? " danger" : "");
    }
    //at game over the results panel carries the actions, and an open choice sheet covers the dock so it carries them too
    var foot = document.querySelector("#results .foot");
    if (foot) {
      foot.innerHTML = "";
      for (var i = 0; i < buttons.length; i++) foot.appendChild(buttons[i].cloneNode(true));
    }
    var sheetFoot = document.querySelector("#modal .foot");
    if (sheetFoot && Dialog.isOpen("#modal")) {
      sheetFoot.innerHTML = "";
      for (var i = 0; i < buttons.length; i++) {
        var copy = buttons[i].cloneNode(true);
        copy.removeAttribute("id");
        if (/^cancel$/i.test(copy.textContent.trim())) copy.classList.add("dlg-cancel");
        //each is an alternative to the listed choices (Cancel, Access all, ...): run it, then close the sheet
        copy.addEventListener("click", function () {
          Dialog.hide("#modal");
        });
        sheetFoot.appendChild(copy);
      }
    }
    var thinking = footer.querySelector("#thinking");
    if (thinking && activePlayer) thinking.textContent = (activePlayer == corp ? "Corp" : "Runner") + " is thinking";
    dock.classList.toggle("thinking", !!thinking);
    //the footer changes when the options are enumerated, which can be after the last Render; refresh what they affect
    this.Update();
    //our own moves out of #footer are mutations too; drop them so they don't dress it again
    if (this.footerObserver) this.footerObserver.takeRecords();
  },

  //the choice dialog's heading: the question (the dock's instruction, else the phase title) and the card asking it
  ChoiceHead: function () {
    var question = $("#footer h2").first().text() || $("#header").text();
    var card = currentPhase && currentPhase.context;
    var thumb = "";
    if (card && card.imageFile && card.title && (card.renderer ? card.renderer.faceUp || card.renderer.canView : true))
      thumb = '<img alt="" src="images/' + ChangeImageFileToJPG(card.imageFile) + '">';
    var esc = $("<div>").text(question).html();
    return '<div class="choice-head">' + thumb + "<h3>" + esc + "</h3></div>";
  },

  //Game over (design.md §6 Game over): after a 1s hold, a scrim and the results panel with the winner's identity as an
  //art strip, the verdict and the reason. Its actions are the game-over phase's footer buttons, mirrored into the
  //panel by DressFooter; #20 adds the match ledger.
  //the results panel comes up after a 1 s hold (longer if a ceremony is still playing), so the last moment lands
  //first; a tap brings it up at once
  ShowResults: function (winner, reason) {
    var self = this;
    clearTimeout(this.resultsTimer);
    if (this.resultsTap) document.removeEventListener("pointerdown", this.resultsTap, true);
    var show = function () {
      clearTimeout(self.resultsTimer);
      document.removeEventListener("pointerdown", self.resultsTap, true);
      self.resultsTap = null;
      self.BuildResults(winner, reason);
    };
    this.resultsTap = show;
    document.addEventListener("pointerdown", show, true);
    this.resultsTimer = setTimeout(show, Math.max(1000, typeof Feel !== "undefined" ? Feel.holdRemaining() : 0));
  },

  BuildResults: function (winner, reason) {
    var won = winner == viewingPlayer;
    var id = winner.identityCard;
    var tone = won ? "gold" : "ember";
    $("#results").remove();
    var esc = function (t) {
      return $("<div>").text(t || "").html();
    };
    $("body").append(
      '<div id="results" class="' + (won ? "won" : "lost") + '"><div class="panel strong sheetfill ' + tone + '">' +
        '<i class="ticks ' + tone + '"></i>' +
        (id && id.imageFile ? '<div class="art"><img alt="" src="images/' + ChangeImageFileToJPG(id.imageFile) + '"></div>' : "") +
        '<div class="body"><div class="rule ' + tone + '">Game over</div>' +
        '<h2 class="verdict">' + (won ? "Victory" : "Defeat") + "</h2>" +
        '<p class="reason">' + esc(reason) + "</p>" +
        '<div class="foot"></div></div></div></div>'
    );
    document.body.classList.add("results-open");
    this.DressFooter();
  },

  //Android back on the choice sheet cancels when the choice can be cancelled, and otherwise keeps it open
  ChoiceBack: function () {
    var cancel = document.querySelector("#modal .foot .dlg-cancel");
    if (cancel) cancel.click();
  },

  LeaveGame: function () {
    window.location.href = "index.html";
  },

  AskLeave: function () {
    return Dialog.confirm({
      title: "Leave this game?",
      prompt: "You go back to the main menu and this game ends.",
      confirm: "Leave",
      cancel: "Stay",
      danger: true,
    }).then(function (ok) {
      if (ok) Hud.LeaveGame();
    });
  },

  //the pause menu's Main menu row: asks first, or with "Confirm leaving" off needs a 600 ms hold instead
  SetupExit: function () {
    var row = document.getElementById("exittomenu");
    var toggle = document.getElementById("confirmleave-toggle");
    if (!row) return;
    var ask = AnraPrefs.get("confirmLeave") !== "off";
    if (toggle) {
      toggle.checked = ask;
      toggle.onchange = function () {
        AnraPrefs.set("confirmLeave", toggle.checked ? "on" : "off");
        Hud.SetupExit();
      };
    }
    var fresh = row.cloneNode(false); //drops the listeners of the other mode
    fresh.innerHTML = '<i class="glyph" style="--icon:var(--icon-close)"></i><span class="t">Main menu</span>';
    row.parentNode.replaceChild(fresh, row);
    if (ask) fresh.addEventListener("click", Hud.AskLeave);
    else {
      fresh.querySelector(".t").insertAdjacentHTML("beforeend", '<span class="dlg-hint">Hold</span>');
      Dialog.hold(fresh, 600, Hud.LeaveGame);
    }
  },

  ToggleLog: function (open) {
    if (typeof open === "undefined") open = !document.body.classList.contains("log-open");
    document.body.classList.toggle("log-open", open);
    if (open) this.MatchHead();
    if (open) Dialog.track("#history-wrapper", { onBack: function () { Hud.ToggleLog(false); } });
    else Dialog.untrack("#history-wrapper");
  },
};

//what pauses the game (Hud.Pause): the pause menu and the card reader (Dialog layers, mobile/dialog.js) and a hidden app
document.addEventListener("anra-layer", function (e) {
  var el = e.detail && e.detail.el;
  if (!el) return;
  if (el.id === "menu") {
    Hud.Pause.set("menu", e.detail.opening);
    //the Undo list's summaries grow during a turn; refresh them as the menu opens
    if (e.detail.opening && typeof RenderRewindOptions === "function") RenderRewindOptions();
  }
  else if (el.classList && el.classList.contains("anra-reader")) Hud.Pause.set("reader", e.detail.opening);
});
document.addEventListener("visibilitychange", function () {
  Hud.Pause.set("hidden", document.hidden);
});
document.addEventListener("DOMContentLoaded", function () {
  Hud.ApplyAutoContinue();
  AnraPrefs.subscribe("autoContinue", Hud.ApplyAutoContinue);
});
