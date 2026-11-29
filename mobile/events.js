// Game event bus (tracker #7). The engine emits one typed event per game moment (engine/utility.js Emit); sound,
// haptics, effects, the opponent digest and match stats subscribe here instead of being called from engine code, so
// upstream engine syncs stay small.
//
//   AnraEvents.emit(type, payload) -> the frozen event {type, seq, t, ...payload}
//   AnraEvents.on(type | "*", fn) -> off()          fn(event); a throwing listener doesn't stop the others
//   AnraEvents.log([types]) -> recent events (a ring of the last 1000), optionally only the given types
//   AnraEvents.seq() -> the last event's seq;  AnraEvents.truncate(seq) drops later events (undo) and tells
//   "rewind" listeners, without logging anything itself
//
// Payloads carry names and numbers, never card objects: cards are named with GetTitle(card, true), so a card the
// viewer can't see is "[hidden card]" in every listener and in the log.
(function () {
  var MAX = 1000;
  var ring = [];
  var last = 0;
  var subs = {};
  var t0 = Date.now();

  function dispatch(type, e) {
    var lists = [subs[type] || [], type === "rewind" ? [] : subs["*"] || []];
    for (var l = 0; l < lists.length; l++) {
      var fns = lists[l].slice();
      for (var i = 0; i < fns.length; i++) {
        try {
          fns[i](e);
        } catch (err) {
          console.error("AnraEvents listener for " + type + " failed", err);
        }
      }
    }
  }

  window.AnraEvents = {
    emit: function (type, payload) {
      var e = { type: type, seq: ++last, t: Date.now() - t0 };
      if (payload) for (var k in payload) if (!(k in e)) e[k] = payload[k];
      Object.freeze(e);
      ring.push(e);
      if (ring.length > MAX) ring.shift();
      dispatch(type, e);
      return e;
    },

    on: function (type, fn) {
      (subs[type] = subs[type] || []).push(fn);
      return function () {
        var list = subs[type] || [];
        var i = list.indexOf(fn);
        if (i >= 0) list.splice(i, 1);
      };
    },

    log: function (types) {
      if (!types) return ring.slice();
      if (typeof types === "string") types = [types];
      return ring.filter(function (e) {
        return types.indexOf(e.type) >= 0;
      });
    },

    seq: function () {
      return last;
    },

    truncate: function (seq) {
      ring = ring.filter(function (e) {
        return e.seq <= seq;
      });
      dispatch("rewind", Object.freeze({ type: "rewind", to: seq }));
    },
  };
})();
