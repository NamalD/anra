// Board moments (tracker #6, docs/design.md §8): the HUD and board half of each game moment. Sound and vibration
// come from mobile/feedback.js and motion timing from mobile/feel.js; all three subscribe to the same event on the
// bus (mobile/events.js), so a moment's sound, haptic, ticker and board effect land together, once.
//
// - Ticker: the opponent's last action as one short line in the status strip's phase line ("Rezzed Tithe") for 4 s,
//   with the card itself (when the viewer can see it) as a 72x100 callout under the strip centre for 900 ms.
// - Damage: an ember flash over the field (120 ms at .18) and a 6 px horizontal shake.
// - Tags and bad publicity: the strip chip rises in (engine/hud.js); the results panel waits 1 s after the last
//   effect (Hud.ShowResults).
// Rows owned by their own items build on this: the run route (#12), agenda moment (#15), damage hit-stop (#42), rez
// and subroutine beats (#43), the opponent digest (#10), counters (#41) and the access/encounter sheets (#81).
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

  // ---- the opponent's card under the strip centre
  function callout(image) {
    if (!image || textMode()) return;
    var old = document.querySelector(".fx-callout");
    if (old) old.remove();
    var el = document.createElement("div");
    el.className = "fx-callout";
    el.innerHTML = '<img alt="" src="images/' + image + '">';
    document.body.appendChild(el);
    var reduced = window.Motion && Motion.reduced();
    var ms = 900 / (window.Feel ? Feel.speed() : 1);
    var a = el.animate(
      reduced
        ? [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
        : [
            { opacity: 0, transform: "translate(-50%, -8px) scale(.96)" },
            { opacity: 1, transform: "translate(-50%, 0) scale(1)", offset: 0.25 },
            { opacity: 1, transform: "translate(-50%, 0) scale(1)", offset: 0.8 },
            { opacity: 0, transform: "translate(-50%, -4px) scale(1)" },
          ],
      { duration: ms, easing: "cubic-bezier(.2,.8,.2,1)", fill: "forwards" }
    );
    a.onfinish = function () {
      el.remove();
    };
  }

  function tick(text, image) {
    if (window.Hud && Hud.Ticker) Hud.Ticker(text, TICK_MS);
    callout(image);
  }

  // ---- opponent actions
  AnraEvents.on("install", function (e) {
    if (!opponent(e.player)) return;
    var what = e.cardType === "ice" ? "ice" : name(e.card);
    tick("Installed " + what + (e.server ? " · " + e.server : ""), e.image);
  });
  AnraEvents.on("play", function (e) {
    if (opponent(e.player)) tick("Played " + name(e.card), e.image);
  });
  AnraEvents.on("rez", function (e) {
    if (opponent("corp")) tick("Rezzed " + name(e.card), e.image);
  });
  AnraEvents.on("derez", function (e) {
    if (opponent("runner")) tick("Derezzed " + name(e.card));
  });
  AnraEvents.on("advance", function (e) {
    if (opponent("corp")) tick("Advanced " + name(e.card));
  });
  AnraEvents.on("score", function (e) {
    if (opponent("corp")) tick("Scored " + name(e.card), e.image);
  });
  AnraEvents.on("steal", function (e) {
    if (opponent("runner")) tick("Stole " + name(e.card), e.image);
  });
  AnraEvents.on("purge", function () {
    if (opponent("corp")) tick("Purged viruses");
  });
  AnraEvents.on("expose", function (e) {
    if (opponent("runner")) tick("Exposed " + name(e.card));
  });

  // ---- damage
  AnraEvents.on("damage", function (e) {
    if (!(e.amount > 0) || !window.Feel) return;
    Feel.flash("var(--ember)", 120, 0.18);
    Feel.shake(6, 320);
  });

  // the viewer's turn start takes the phase line back (YOUR TURN); the opponent's turn is over
  AnraEvents.on("turn", function (e) {
    if (!opponent(e.player) && window.Hud && Hud.Ticker) Hud.Ticker(null);
  });

  // an undo clears what was on screen for the undone moments
  AnraEvents.on("rewind", function () {
    if (window.Hud && Hud.Ticker) Hud.Ticker(null);
    var c = document.querySelector(".fx-callout");
    if (c) c.remove();
  });
})();
