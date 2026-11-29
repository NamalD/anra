// Match stats (#20, docs/design.md §6 Game over): one record of the game, fed by the event bus, for the results sheet
// and the saved match history.
//
// MatchStats.Start() runs from StartGame and stamps startedAt. The module keeps its own list of the events it counts
// (the bus's ring holds only the last 1000), and an undo (the bus's "rewind") drops those after the restored point,
// so the totals never count undone play. MatchStats.Summary(winner, reason) folds them into the numbers the sheet
// shows; MatchStats.Save(summary) appends one entry to localStorage "chiriboga-matches" (the chiriboga prefix is what
// the menu's export and import carry), keeping the last 200.
(function () {
  "use strict";
  var KEY = "chiriboga-matches";
  var KEEP = 200;
  var COUNTED = ["run-start", "run-success", "access", "damage", "credits", "rez", "score", "steal", "encounter", "subroutine", "run-end", "play", "install"];
  var startedAt = 0;
  var seen = [];
  var saved = false;

  function Start() {
    startedAt = Date.now();
    seen = [];
    saved = false;
  }

  if (window.AnraEvents) {
    AnraEvents.on("*", function (e) {
      if (COUNTED.indexOf(e.type) > -1) seen.push(e);
    });
    AnraEvents.on("rewind", function (e) {
      seen = seen.filter(function (x) {
        return x.seq <= e.to;
      });
    });
  }

  var side = function (p) {
    return p == corp ? "corp" : "runner";
  };

  //the numbers for the results sheet, from the viewer's side where a number has one
  function Summary(winner, reason) {
    var me = side(viewingPlayer);
    var s = {
      at: Date.now(),
      durationMs: startedAt ? Date.now() - startedAt : 0,
      mode: URIParameter("g") !== "" ? "gauntlet" : URIParameter("t") !== "" ? "tutorial" : "regular",
      side: me,
      won: winner == viewingPlayer,
      winner: side(winner),
      reason: reason || "",
      corp: corp.identityCard ? corp.identityCard.title : "",
      runner: runner.identityCard ? runner.identityCard.title : "",
      points: { corp: AgendaPoints(corp), runner: AgendaPoints(runner) },
      turns: Math.max(1, typeof turnNumber === "number" ? turnNumber : 1),
      runs: 0,
      successful: 0,
      accessed: 0,
      damage: { total: 0 },
      credits: { corp: 0, runner: 0 },
      iceRezzed: 0,
      scoredFrom: {},
      stolenFrom: {},
      lastDamage: null,
    };
    var lastIce = null;
    seen.forEach(function (e) {
      if (e.type === "run-start") s.runs++;
      else if (e.type === "run-success") s.successful++;
      else if (e.type === "access") s.accessed++;
      else if (e.type === "encounter" || e.type === "subroutine") lastIce = e.ice || lastIce;
      else if (e.type === "run-end") lastIce = null;
      else if (e.type === "damage" && e.amount > 0) {
        s.damage.total += e.amount;
        s.damage[e.kind] = (s.damage[e.kind] || 0) + e.amount;
        s.lastDamage = { kind: e.kind, amount: e.amount, grip: e.grip, source: e.source || lastIce };
      } else if (e.type === "credits" && e.player) s.credits[e.player] += e.amount;
      else if (e.type === "rez" && e.cardType === "ice") s.iceRezzed++;
      else if (e.type === "score" && e.server) s.scoredFrom[e.server] = (s.scoredFrom[e.server] || 0) + (e.agendaPoints || 0);
      else if (e.type === "steal" && e.server) s.stolenFrom[e.server] = (s.stolenFrom[e.server] || 0) + (e.agendaPoints || 0);
    });
    return s;
  }

  //once per game; the sheet can be rebuilt (a tap during the hold, a rebuild after undo) without a second entry
  function Save(summary) {
    if (saved) return false;
    saved = true;
    try {
      var list = JSON.parse(localStorage.getItem(KEY) || "[]");
      if (!Array.isArray(list)) list = [];
      var entry = {};
      for (var k in summary) if (k !== "lastDamage" && k !== "scoredFrom" && k !== "stolenFrom") entry[k] = summary[k];
      list.push(entry);
      localStorage.setItem(KEY, JSON.stringify(list.slice(-KEEP)));
      return true;
    } catch (e) {
      console.warn("MatchStats: could not save the match", e);
      return false;
    }
  }

  window.MatchStats = { Start: Start, Summary: Summary, Save: Save };
})();
