// The moment strip (#15, docs/design.md §7 Agenda moment): a steal, a score, a flatline or the game's end puts the
// card's own art across the top of the board, cropped to its art band over a bottom-up scrim, with one line under it
// ("Agenda stolen · Offworld Office · 2 points"). It leaves after 1.4 s or at the next tap anywhere, and never takes
// input: taps go through to the board. Routine accesses never show it; only these events do.
(function () {
  "use strict";
  var MS = 1400;
  var timer = 0;

  var textMode = function () {
    return typeof accessibilityMode !== "undefined" && accessibilityMode == "text";
  };

  function hide() {
    clearTimeout(timer);
    var el = document.getElementById("moment-strip");
    if (!el || el.classList.contains("leaving")) return;
    el.classList.add("leaving");
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 200);
  }

  //tone: "gold" for the viewer's own gain, "ember" for the opponent's
  function Show(o) {
    hide();
    var old = document.getElementById("moment-strip");
    if (old) old.parentNode.removeChild(old);
    var el = document.createElement("div");
    el.id = "moment-strip";
    el.className = o.tone;
    el.setAttribute("role", "status");
    if (o.image) {
      var art = document.createElement("i");
      art.className = "art";
      art.style.backgroundImage = 'url("images/' + o.image + '")';
      el.appendChild(art);
    }
    var line = document.createElement("p");
    var head = document.createElement("b");
    head.textContent = o.head;
    line.appendChild(head);
    if (o.rest) line.appendChild(document.createTextNode(" · " + o.rest));
    el.appendChild(line);
    document.body.appendChild(el);
    timer = setTimeout(hide, MS);
  }

  var mine = function (side) {
    return typeof viewingPlayer !== "undefined" && side === (viewingPlayer == corp ? "corp" : "runner");
  };
  var points = function (n) {
    return n ? n + (n === 1 ? " point" : " points") : "";
  };
  var rest = function (parts) {
    return parts.filter(Boolean).join(" · ");
  };

  //own: "Agenda stolen"; the opponent's: "Runner stole"
  function agenda(side, verb, theirs, e) {
    if (textMode()) return;
    var own = mine(side);
    Show({
      tone: own ? "gold" : "ember",
      image: e.image,
      head: own ? "Agenda " + verb : theirs,
      rest: rest([e.card, points(e.agendaPoints)]),
    });
  }

  if (window.AnraEvents) {
    AnraEvents.on("steal", function (e) {
      agenda("runner", "stolen", "Runner stole", e);
    });
    AnraEvents.on("score", function (e) {
      agenda("corp", "scored", "Corp scored", e);
    });
    //a flatline or a win: the winner's identity, and the results panel waits for the strip (hud.js ShowResults)
    AnraEvents.on("win", function (e) {
      if (textMode() || typeof corp === "undefined") return;
      var winner = e.winner === "corp" ? corp : runner;
      var id = winner.identityCard;
      var flat = /flatline/i.test(e.reason || "");
      Show({
        tone: e.viewerWon ? "gold" : "ember",
        image: id && id.imageFile ? ChangeImageFileToJPG(id.imageFile) : null,
        head: flat ? "Flatlined" : e.viewerWon ? "Victory" : "Defeat",
        rest: rest([flat ? runner.identityCard.title : null, e.reason && !flat ? e.reason : null]),
      });
      if (typeof Feel !== "undefined") Feel.hold(MS);
    });
    AnraEvents.on("rewind", hide);
  }
  //a tap anywhere sends it away (and still does its own job)
  document.addEventListener("pointerdown", hide, { capture: true, passive: true });

  window.Moments = { Show: Show, hide: hide };
})();
