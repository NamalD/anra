// Ice threats and the encounter strip (#18, docs/design.md §6 Run state).
//
// Encounter.Threats(ice) reads each subroutine's printed text into a short threat: end the run, N net/meat/core
// damage, a tag, a trace with its strength, a trash, lost credits or clicks, or "other" (also the fallback for a
// subroutine with no text). The board draws them as a row of chips beside an ice strip's strength badge
// (board.js DrawTile), for ice the viewer can look at, dimmed once broken.
//
// While the runner encounters rezzed ice, #encounter-strip sits above the dock: one line per subroutine with its
// threat chip and what it does to you ("lose 3c", "run ends if you have 6c or less"), the cheapest installed
// breaker's price for it, the breaker's strength against the ice's, and two totals ("Break all: 2c (you have 7c)",
// "Let it fire: lose 3c, run ends"). Broken lines are struck through. When the game is asking which subroutine to
// break, tapping a line chooses it (it stands in for the bars over the zoomed ice). It only ever shows what the
// runner can already see.
(function () {
  "use strict";

  var num = function (s) {
    return s === undefined || s === null || s === "" ? 1 : parseInt(s, 10);
  };

  //one subroutine's printed text -> { kind, label, n }
  function classify(text) {
    var t = String(text || "").replace(/\[(c|credit|credits)\]/gi, "c");
    var m;
    if (!t.trim()) return { kind: "other", label: "•" };
    if ((m = /trace\s*\[?(\d+)\]?/i.exec(t))) return { kind: "trace", label: "T" + m[1], n: +m[1] };
    if ((m = /do (\d+)?\s*(net|meat|core|brain) damage/i.exec(t))) {
      var k = m[2].toLowerCase() === "brain" ? "core" : m[2].toLowerCase();
      return { kind: "damage", label: num(m[1]) + " " + k, n: num(m[1]), dmg: k };
    }
    if ((m = /loses? (\d+)\s*c\b/i.exec(t))) return { kind: "credits", label: "−" + m[1] + "c", n: +m[1] };
    if (/loses? \[click\]|loses? a click/i.test(t)) return { kind: "click", label: "−click", n: 1 };
    if (/\btrash\b/i.test(t)) return { kind: "trash", label: "trash" };
    if ((m = /give the runner (\d+) tags?/i.exec(t))) return { kind: "tag", label: +m[1] > 1 ? m[1] + " tags" : "tag", n: +m[1] };
    if (/end the run/i.test(t)) return { kind: "etr", label: "ETR" };
    return { kind: "other", label: "•" };
  }

  //what a subroutine does to the runner, in a few words
  function consequence(text) {
    var t = String(text || "").replace(/\[(c|credit|credits)\]/gi, "c").replace(/\s+/g, " ").trim().replace(/\.$/, "");
    var m;
    if (!t) return "a subroutine effect";
    if ((m = /^if the runner has (\d+)c or less, end the run$/i.exec(t))) return "run ends if you have " + m[1] + "c or less";
    if (/^end the run$/i.test(t)) return "run ends";
    if ((m = /^the runner loses (\d+)c$/i.exec(t))) return "lose " + m[1] + "c";
    if (/^the runner loses \[click\](, if able)?$/i.test(t)) return "lose a click";
    if ((m = /^do (\d+) (net|meat|core|brain) damage$/i.exec(t))) return "take " + m[1] + " " + m[2].toLowerCase() + " damage";
    if ((m = /^give the runner (\d+) tags?$/i.exec(t))) return "take " + m[1] + (m[1] === "1" ? " tag" : " tags");
    if ((m = /^trace\s*\[?(\d+)\]?\s*[-–—:]\s*if successful, (.*)$/i.exec(t))) return "trace " + m[1] + ": if it hits, " + consequence(m[2]).replace(/^take/, "you take");
    if ((m = /^trash (\d+|an?) installed (\w+)( or end the run)?$/i.exec(t)))
      return "lose " + (m[1] === "1" || /^an?$/i.test(m[1]) ? "an installed " : m[1] + " installed ") + m[2] + (m[3] ? ", or the run ends" : "");
    return t.replace(/\bthe Runner\b/gi, "you").replace(/^./, function (c) {
      return c.toLowerCase();
    });
  }

  //threat chips for an ice strip: only for ice the viewer can look at
  function Threats(ice) {
    if (!ice || ice.cardType !== "ice" || !ice.subroutines) return null;
    if (typeof PlayerCanLook === "function" && !PlayerCanLook(viewingPlayer, ice)) return null;
    return ice.subroutines.map(function (s) {
      var c = classify(s.text);
      return { kind: c.kind, label: c.label, broken: !!s.broken };
    });
  }

  // ---------------------------------------------------------------- breaking
  //Each breaker's AIImplementBreaker states its prices to the run calculator (costs to boost and to break, and for
  //which ice types). Hand it a calculator that only listens, and read them back.
  function prices(breaker, ice) {
    if (typeof breaker.AIImplementBreaker !== "function" || typeof RunCalculator === "undefined") return [];
    var heard = [];
    try {
      var rc = new RunCalculator();
      var installed = InstalledCards(runner);
      rc.precalculated.runnerInstalledCardsLength = installed.length;
      rc.precalculated.runnerInstalledIcebreakersLength = installed.filter(function (c) {
        return CheckSubType(c, "Icebreaker");
      }).length;
      rc.precalculated.activeCards = ActiveCards(null);
      rc.ImplementIcebreaker = function (point, card, cardStrength, iceAI, iceStrength, iceSubTypes, costToUpStr, amtToUpStr, costToBreak, amtToBreak) {
        heard.push({ types: iceSubTypes || [], up: costToUpStr, upBy: amtToUpStr, cost: costToBreak, breaks: amtToBreak });
        return [];
      };
      var iceAI = { ice: ice, subTypes: [].concat(ice.subTypes || []), sr: [], strength: Strength(ice), encounterEffects: [[]] };
      breaker.AIImplementBreaker.call(breaker, rc, [], {}, attackedServer, Strength(breaker), iceAI, Strength(ice), runner.clickTracker || 0, Credits(runner));
    } catch (e) {
      return [];
    }
    return heard.filter(function (p) {
      if (!p.types.length) return true;
      return p.types.some(function (t) {
        return CheckSubType(ice, t);
      });
    });
  }

  //the cheapest way an installed breaker can break `n` of this ice's subroutines
  function BreakPlan(ice, n) {
    var best = null;
    var cards = typeof InstalledCards === "function" ? InstalledCards(runner) : [];
    for (var i = 0; i < cards.length; i++) {
      var b = cards[i];
      if (!CheckSubType(b, "Icebreaker") || !BreakerMatchesIce(b, ice)) continue;
      var bs = Strength(b);
      var is = Strength(ice);
      prices(b, ice).forEach(function (p) {
        if (!(p.breaks > 0)) return;
        var boost = 0;
        if (bs < is) {
          if (!(p.upBy > 0)) return;
          boost = Math.ceil((is - bs) / p.upBy) * p.up;
        }
        var total = boost + Math.ceil(n / p.breaks) * p.cost;
        if (!best || total < best.total) best = { card: b, strength: bs, ice: is, boost: boost, cost: p.cost, breaks: p.breaks, total: total };
      });
    }
    return best;
  }

  //what the unbroken subroutines would do, in order, from the runner's credits now
  function letFire(subs) {
    var credits = Credits(runner);
    var lost = 0;
    var dmg = {};
    var tags = 0;
    var ends = false;
    var other = 0;
    subs.forEach(function (s) {
      if (s.broken) return;
      var t = String(s.text || "").replace(/\[(c|credit|credits)\]/gi, "c");
      var c = classify(s.text);
      var m;
      if ((m = /if the runner has (\d+)c or less, end the run/i.exec(t))) {
        if (credits <= +m[1]) ends = true;
      } else if (c.kind === "credits") {
        var l = Math.min(credits, c.n);
        credits -= l;
        lost += l;
      } else if (c.kind === "damage") dmg[c.dmg] = (dmg[c.dmg] || 0) + c.n;
      else if (c.kind === "tag") tags += c.n;
      else if (c.kind === "etr") ends = true;
      else other++;
    });
    var parts = [];
    if (lost) parts.push("lose " + lost + "c");
    for (var k in dmg) parts.push(dmg[k] + " " + k + " damage");
    if (tags) parts.push(tags + (tags === 1 ? " tag" : " tags"));
    if (other) parts.push(other === 1 ? "1 other effect" : other + " other effects");
    if (ends) parts.push("run ends");
    return parts.length ? parts.join(", ") : "nothing";
  }

  // ---------------------------------------------------------------- the strip
  var esc = function (t) {
    return String(t).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  };
  var lastKey = "";

  function encountered() {
    if (typeof attackedServer === "undefined" || !attackedServer || approachIce < 0) return null;
    if (typeof viewingPlayer === "undefined" || viewingPlayer != runner) return null;
    if (typeof accessibilityMode !== "undefined" && accessibilityMode == "text") return null;
    if (document.body.classList.contains("game-over")) return null;
    if (!CheckEncounter()) return null;
    var ice = attackedServer.ice[approachIce];
    if (!ice || !ice.rezzed) return null;
    return ice;
  }

  //the subroutine choice the game is waiting on, if any: subroutine -> option index
  function pending() {
    var map = new Map();
    if (typeof OptionsAreOnlyUniqueSubroutines !== "function" || !OptionsAreOnlyUniqueSubroutines()) return map;
    validOptions.forEach(function (o, i) {
      if (o.subroutine) map.set(o.subroutine, i);
    });
    return map;
  }

  function Update() {
    var ice = encountered();
    var el = document.getElementById("encounter-strip");
    if (!ice) {
      if (el) el.remove();
      document.body.classList.remove("encounter-strip-open");
      lastKey = "";
      return;
    }
    var subs = ice.subroutines || [];
    var unbroken = subs.filter(function (s) {
      return !s.broken;
    }).length;
    var plan = unbroken ? BreakPlan(ice, unbroken) : null;
    var one = unbroken ? BreakPlan(ice, 1) : null;
    var choose = pending();
    var key = [ice.title, Strength(ice), Credits(runner), subs.map(function (s) {
      return (s.broken ? 1 : 0) + (choose.has(s) ? "c" : "");
    }).join(""), plan ? plan.card.title + plan.total + plan.strength : "-"].join("|");
    if (!el) {
      el = document.createElement("div");
      el.id = "encounter-strip";
      el.setAttribute("role", "region");
      el.setAttribute("aria-label", "Encounter");
      el.addEventListener("click", function (e) {
        var row = e.target.closest(".sub[data-i]");
        if (!row) return;
        var sub = (encountered() || {}).subroutines[+row.dataset.i];
        var map = pending();
        if (sub && map.has(sub)) ResolveChoice(map.get(sub));
      });
      document.body.appendChild(el);
      lastKey = "";
    }
    place(el);
    if (key === lastKey) return;
    lastKey = key;
    var rows = subs
      .map(function (s, i) {
        var c = classify(s.text);
        var price = !s.broken && one ? "Break: " + one.cost + "c" + (one.breaks > 1 ? " per " + one.breaks : "") : "";
        return (
          '<button type="button" class="sub' + (s.broken ? " broken" : "") + (choose.has(s) ? " pick" : "") + '" data-i="' + i + '"' + (choose.has(s) ? "" : " tabindex=\"-1\"") + ">" +
          '<i class="threat ' + c.kind + '">' + esc(c.label) + "</i>" +
          '<span class="what">' + esc(consequence(s.text)) + "</span>" +
          '<span class="price">' + esc(price) + "</span></button>"
        );
      })
      .join("");
    var have = Credits(runner);
    var head =
      '<div class="head"><b>' + esc(ice.title) + "</b>" +
      (plan ? '<span class="vs">' + esc(plan.card.title) + " " + plan.strength + " vs " + plan.ice + (plan.boost ? " · +" + plan.boost + "c to match" : "") + "</span>" : unbroken ? '<span class="vs none">No breaker for this ice</span>' : "") +
      "</div>";
    var totals =
      '<div class="totals">' +
      (unbroken && plan ? '<span class="' + (plan.total > have ? "short" : "") + '">Break all: ' + plan.total + "c (you have " + have + "c)</span>" : "") +
      (unbroken ? "<span>Let it fire: " + esc(letFire(subs)) + "</span>" : "<span>All subroutines broken</span>") +
      "</div>";
    el.innerHTML = head + '<div class="subs">' + rows + "</div>" + totals;
    el.classList.toggle("choosing", choose.size > 0);
  }

  //just above the dock
  function place(el) {
    var dock = document.getElementById("dock");
    var top = dock ? dock.getBoundingClientRect().top : window.innerHeight;
    el.style.bottom = Math.max(0, window.innerHeight - top + 6) + "px";
    document.body.classList.add("encounter-strip-open");
  }

  if (window.AnraEvents) {
    ["phase", "encounter", "break", "run-end", "rewind", "win"].forEach(function (t) {
      AnraEvents.on(t, function () {
        setTimeout(Update, 0);
      });
    });
  }

  //the strip is up for this ice and every subroutine on offer is one of its lines
  function Handles(ice) {
    var e = encountered();
    if (!e || e !== ice) return false;
    return validOptions.every(function (o) {
      return !o.subroutine || ice.subroutines.indexOf(o.subroutine) > -1;
    });
  }

  window.Encounter = { Threats: Threats, Handles: Handles, classify: classify, consequence: consequence, BreakPlan: BreakPlan, letFire: letFire, Update: Update };
})();
