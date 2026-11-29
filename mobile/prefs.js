// Prefs (tracker #38): every Anra setting in one versioned localStorage key, "anra.prefs" = {v, values}.
//
//   AnraPrefs.get(key)            the stored value, or the registry default
//   AnraPrefs.resolved(key)       "system" resolved through its media query (motion, contrast, saver)
//   AnraPrefs.set(key, value)     validates against the registry, saves, mirrors on <html>, tells subscribers
//   AnraPrefs.subscribe(key | "*", fn(value, key)) -> off()
//   AnraPrefs.backupKeys()        localStorage keys a backup carries (index.html export/import)
//   AnraPrefs.rows(group) / renderRows(el, groups)   the settings rows both settings surfaces draw from one schema
//
// Loaded first and synchronously (scripts/build.mjs HEAD_INJECT), before feedback.js and feel.js read it, so the
// <html data-motion data-contrast data-text-scale data-hand data-cvd data-saver> attributes are right before first
// paint. The engine's own "chiriboga-settings" keeps game speed and debug.
//
// Older keys (anra-feedback, anra.motion, anra.dialogPosition, anra.confirmLeave, anra.soundAsked) are folded in and
// removed whenever they turn up, including from a restored old backup.
(function () {
  var KEY = "anra.prefs";
  var VERSION = 1;
  var html = document.documentElement;

  // key: {def, values (allowed, when a choice), attr (mirrored as data-attr), media (what "system" follows)}
  var REGISTRY = {
    motion: { def: "system", values: ["system", "full", "reduced"], attr: "motion", media: "(prefers-reduced-motion: reduce)", on: "reduced", off: "full" },
    shake: { def: "on", values: ["on", "off"] },
    contrast: { def: "system", values: ["system", "normal", "more"], attr: "contrast", media: "(prefers-contrast: more)", on: "more", off: "normal" },
    textScale: { def: "100", values: ["100", "115", "130"], attr: "text-scale" },
    hand: { def: "right", values: ["right", "left"], attr: "hand" },
    cvd: { def: "off", values: ["off", "on"], attr: "cvd" },
    saver: { def: "system", values: ["system", "off", "on"], attr: "saver", media: "(prefers-reduced-data: reduce)", on: "on", off: "off" },
    keepAwake: { def: "on", values: ["on", "off"] },
    orientation: { def: "auto", values: ["auto", "portrait", "landscape"] },
    dialogPosition: { def: "bottom", values: ["bottom", "centre"] },
    confirmLeave: { def: "on", values: ["on", "off"] },
    autoContinue: { def: "off", values: ["off", "1", "2", "4"] },
    longPress: { def: "200", values: ["120", "200", "400"] },
    tapTolerance: { def: "32", values: ["20", "32", "48"] },
    soundAsked: { def: false },
    feedback: { def: null }, //mobile/feedback.js keeps its object here
    showHints: { def: true }, //the results sheet's "What happened" line (#20); #24 adds its Settings row
    runHints: { def: 0 }, //runs that have shown the run strip's hints (engine/hud.js RunStrip); they stop after three
  };

  var LEGACY = {
    "anra-feedback": function (v) {
      try {
        return ["feedback", JSON.parse(v)];
      } catch (e) {
        return null;
      }
    },
    "anra.motion": function (v) {
      return ["motion", v === "auto" ? "system" : v];
    },
    "anra.dialogPosition": function (v) {
      return ["dialogPosition", v];
    },
    "anra.confirmLeave": function (v) {
      return ["confirmLeave", v === "0" ? "off" : "on"];
    },
    "anra.soundAsked": function (v) {
      return ["soundAsked", v === "1"];
    },
  };

  var values = {};
  function load() {
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (saved && saved.values) values = saved.values;
      //(no migrations between versions yet; v2 would convert saved.values here)
    } catch (e) {
      values = {};
    }
    var migrated = false;
    for (var old in LEGACY) {
      var raw = null;
      try {
        raw = localStorage.getItem(old);
      } catch (e) {}
      if (raw == null) continue;
      var kv = LEGACY[old](raw);
      if (kv && valid(kv[0], kv[1])) values[kv[0]] = kv[1];
      try {
        localStorage.removeItem(old);
      } catch (e) {}
      migrated = true;
    }
    if (migrated) save();
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ v: VERSION, values: values }));
    } catch (e) {}
  }
  function valid(key, value) {
    var r = REGISTRY[key];
    if (!r) return false;
    return !r.values || r.values.indexOf(value) >= 0;
  }

  var queries = {};
  function resolved(key) {
    var r = REGISTRY[key];
    var v = get(key);
    if (r && r.media && v === "system") {
      var q = queries[key] || (queries[key] = window.matchMedia ? window.matchMedia(r.media) : null);
      return q && q.matches ? r.on : r.off;
    }
    return v;
  }
  function get(key) {
    return key in values ? values[key] : REGISTRY[key] ? REGISTRY[key].def : undefined;
  }

  function mirror() {
    for (var key in REGISTRY) if (REGISTRY[key].attr) html.setAttribute("data-" + REGISTRY[key].attr, resolved(key));
  }

  var subs = {};
  function tell(key) {
    var v = get(key);
    (subs[key] || []).concat(subs["*"] || []).forEach(function (fn) {
      try {
        fn(v, key);
      } catch (e) {
        console.error("AnraPrefs subscriber for " + key + " failed", e);
      }
    });
  }

  load();
  mirror();
  //a system setting changing (dark room, accessibility) follows live
  for (var k in REGISTRY) {
    (function (key) {
      var r = REGISTRY[key];
      if (!r.media || !window.matchMedia) return;
      var q = (queries[key] = window.matchMedia(r.media));
      if (q.addEventListener)
        q.addEventListener("change", function () {
          mirror();
          tell(key);
        });
    })(k);
  }
  //another tab (the menu while a game is open) changing a pref
  window.addEventListener("storage", function (e) {
    if (e.key !== KEY) return;
    var before = JSON.stringify(values);
    load();
    mirror();
    if (JSON.stringify(values) !== before) for (var key in REGISTRY) tell(key);
  });

  // ---- settings rows: one schema for the Settings sheet's Play/Feel/Display panels and the pause sheet -----------
  // kind: segmented (options [value, label]), switch (on/off), sliders (feedback levels). A row with `pending` names
  // the item that makes it do something and stays hidden until then.
  var ROWS = {
    play: [
      { key: "autoContinue", label: "Auto-continue", hint: "Wait before passing a step on its own", kind: "segmented", options: [["off", "Off"], ["1", "1 s"], ["2", "2 s"], ["4", "4 s"]] },
      { key: "longPress", label: "Long-press", hint: "How long a hold takes to read a card", kind: "segmented", options: [["120", "Short"], ["200", "Normal"], ["400", "Long"]] },
      { key: "tapTolerance", label: "Tap tolerance", hint: "How far a finger can move and still tap", kind: "segmented", options: [["20", "Small"], ["32", "Normal"], ["48", "Large"]] },
    ],
    feel: [
      { id: "sound", label: "Sound", kind: "switch", get: function () { return window.Feedback ? Feedback.sound : true; }, set: function (on) { if (window.Feedback) Feedback.setSound(on); } },
      { id: "volumes", kind: "sliders" },
      { id: "vibration", label: "Vibration", kind: "segmented", options: [["off", "Off"], ["light", "Light"], ["medium", "Med"], ["strong", "Strong"]], get: function () { return window.Feedback ? Feedback.vibration : "medium"; }, set: function (v) { if (window.Feedback) Feedback.setVibration(v); } },
      { key: "shake", label: "Screen shake", hint: "When damage lands and points score", kind: "switch" },
      { key: "motion", label: "Motion", hint: "Reduced: fades, no shake", kind: "segmented", options: [["system", "System"], ["full", "Full"], ["reduced", "Reduced"]] },
    ],
    display: [
      { key: "dialogPosition", label: "Dialogs", hint: "Where choices open in portrait", kind: "segmented", options: [["bottom", "Bottom"], ["centre", "Centre"]] },
      { key: "textScale", label: "Text size", kind: "segmented", options: [["100", "100%"], ["115", "115%"], ["130", "130%"]], pending: "#69" },
      { key: "contrast", label: "Contrast", kind: "segmented", options: [["system", "System"], ["normal", "Normal"], ["more", "High"]], pending: "#70" },
      { key: "cvd", label: "Colour-blind glyphs", kind: "switch", pending: "cvd" },
      { key: "hand", label: "Hand", hint: "Which thumb the controls favour", kind: "segmented", options: [["right", "Right"], ["left", "Left"]], pending: "#75" },
      { key: "keepAwake", label: "Keep screen awake", kind: "switch", pending: "#72" },
      { key: "saver", label: "Battery saver", kind: "segmented", options: [["system", "System"], ["off", "Off"], ["on", "On"]], pending: "#72" },
      { key: "orientation", label: "Orientation", kind: "segmented", options: [["auto", "Auto"], ["portrait", "Portrait"], ["landscape", "Landscape"]], pending: "#75" },
    ],
  };

  function rowValue(row) {
    return row.get ? row.get() : get(row.key);
  }
  function rowSet(row, v) {
    if (row.set) row.set(v);
    else set(row.key, v);
  }
  function esc(t) {
    return String(t).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  var uid = 0;
  function rowHtml(row) {
    var id = "pref-" + (row.key || row.id) + "-" + ++uid;
    var label = '<label class="settings-label"' + (row.kind === "switch" ? ' for="' + id + '"' : "") + ">" + esc(row.label) + (row.hint ? '<span class="settings-hint">' + esc(row.hint) + "</span>" : "") + "</label>";
    if (row.kind === "sliders")
      return (
        '<div class="settings-group settings-group-stacked"><div class="volumes">' +
        [["master", "Master"], ["sfx", "Effects"], ["ui", "Interface"]]
          .map(function (l) {
            return '<label class="vol"><span>' + l[1] + '</span><input type="range" min="0" max="1" step="0.05" data-level="' + l[0] + '" aria-label="' + l[1] + ' volume"></label>';
          })
          .join("") +
        "</div></div>"
      );
    if (row.kind === "switch")
      return '<div class="settings-group">' + label + '<div class="settings-switch"><input type="checkbox" id="' + id + '"><label for="' + id + '" class="switch-label"></label></div></div>';
    return (
      '<div class="settings-group" role="group" aria-label="' + esc(row.label) + '">' + label + '<div class="segmented">' +
      row.options
        .map(function (o) {
          return '<label><input type="checkbox" data-value="' + esc(o[0]) + '"><span>' + esc(o[1]) + "</span></label>";
        })
        .join("") +
      "</div></div>"
    );
  }

  function sync(el, row) {
    var v = rowValue(row);
    if (row.kind === "switch") el.querySelector("input").checked = v === true || v === "on";
    else if (row.kind === "segmented")
      Array.prototype.forEach.call(el.querySelectorAll("input"), function (i) {
        i.checked = i.getAttribute("data-value") === String(v);
      });
  }

  function renderRows(container, groups) {
    if (!container) return;
    if (typeof groups === "string") groups = groups.split(",");
    container.innerHTML = "";
    groups.forEach(function (g) {
      (ROWS[g] || []).forEach(function (row) {
        if (row.pending) return;
        var wrap = document.createElement("div");
        wrap.innerHTML = rowHtml(row);
        var el = wrap.firstChild;
        el.setAttribute("data-pref", row.key || row.id);
        container.appendChild(el);
        sync(el, row);
        if (row.kind === "switch")
          el.querySelector("input").addEventListener("change", function (e) {
            var on = e.target.checked;
            rowSet(row, row.key ? (on ? "on" : "off") : on);
          });
        else if (row.kind === "segmented")
          Array.prototype.forEach.call(el.querySelectorAll("input"), function (i) {
            i.addEventListener("change", function () {
              rowSet(row, i.getAttribute("data-value"));
              sync(el, row);
            });
          });
        if (row.key)
          subscribe(row.key, function () {
            sync(el, row);
          });
      });
    });
    if (window.Feedback && Feedback.bindSliders) Feedback.bindSliders(container);
  }

  function set(key, value) {
    if (!valid(key, value)) return false;
    if (values[key] === value) return true;
    values[key] = value;
    save();
    mirror();
    tell(key);
    return true;
  }
  function subscribe(key, fn) {
    (subs[key] = subs[key] || []).push(fn);
    return function () {
      var l = subs[key] || [];
      var i = l.indexOf(fn);
      if (i >= 0) l.splice(i, 1);
    };
  }

  window.AnraPrefs = {
    get: get,
    resolved: resolved,
    set: set,
    subscribe: subscribe,
    registry: REGISTRY,
    backupKeys: function () {
      return [KEY];
    },
    isBackupKey: function (key) {
      return key === KEY || key.indexOf("chiriboga") === 0 || key in LEGACY;
    },
    rows: function (group) {
      return (ROWS[group] || []).filter(function (r) {
        return !r.pending;
      });
    },
    renderRows: renderRows,
    label: function (key) {
      //the current value as its option label, for the Settings root summaries
      for (var g in ROWS)
        for (var i = 0; i < ROWS[g].length; i++) {
          var row = ROWS[g][i];
          if ((row.key || row.id) !== key || !row.options) continue;
          var v = String(rowValue(row));
          for (var j = 0; j < row.options.length; j++) if (row.options[j][0] === v) return row.options[j][1];
        }
      return String(get(key));
    },
  };
})();
