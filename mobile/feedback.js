// Sound and vibration for taps and game moments (tracker #26).
//
// Everything is synthesised with WebAudio (no audio files to download). The graph:
//
//   sfx, ambient, voice buses ─┐
//   reverb return ─────────────┼─> duck (gain + lowpass) ─> limiter ─> master ─> speakers
//   ui bus ───────────────────────────────────────────────> limiter
//
// Feedback.duck() drops everything but the interface 7 dB and closes a lowpass to 900 Hz while a sheet, the menu or
// the card reader is open, so the board recedes behind it. Each sound is one "voice": a stereo panner placed from
// the card's screen position (detail.x, -1..1), ±4% detune, optional reverb send.
//
//   Feedback.play(name, detail)   detail: {side ("corp" | "runner"), x, step, total, cost, kind, up}
//
// Timbre follows the side: the Corp is glassy sine, the Runner bright triangle and noise. The opponent's sounds sit
// lower and quieter than the viewer's. Timbres never depend on a card the viewer can't see: they come from the side,
// the moment and public numbers (rez cost once rezzed, counts).
//
// A scheduler replaces the old 60 ms per-name throttle: at most 4 voices start in any 120 ms, a repeated tick inside
// 110 ms merges into the one already playing, and climax cues (score, steal, win, lose) are never dropped.
//
// Vibration: Off / Light / Medium / Strong scale the patterns' durations. A density governor allows 5 a second, and
// half that after 10 in two seconds.
//
// Prefs are the "feedback" entry of mobile/prefs.js, so they travel with the backup.
(function () {
  var prefs = { sound: true, vibration: "medium", master: 0.8, sfx: 1, ui: 0.6, music: 0.6, musicOn: true };
  function load() {
    var saved = Object.assign({}, (window.AnraPrefs && AnraPrefs.get("feedback")) || {});
    if (saved.haptics === false && !saved.vibration) saved.vibration = "off"; //the old on/off switch
    delete saved.haptics;
    Object.assign(prefs, saved);
  }
  load();

  function save() {
    if (window.AnraPrefs) AnraPrefs.set("feedback", Object.assign({}, prefs));
  }
  //a restore or another tab changed them
  if (window.AnraPrefs)
    AnraPrefs.subscribe("feedback", function (v) {
      if (v && JSON.stringify(v) !== JSON.stringify(prefs)) {
        load();
        levels();
      }
    });

  var VIBRATION_SCALE = { off: 0, light: 0.6, medium: 1, strong: 1.5 };

  // ---- Audio graph ---------------------------------------------------------

  var ctx = null;
  var buses = {};
  var master, limiter, duckGain, duckFilter, reverb, reverbReturn, tail;
  var live = []; //sources still sounding, so a rewind or exit can cut their tails

  function curve(v) {
    return v * v; //sliders feel even to the ear on a square law
  }

  function build() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC({ latencyHint: "interactive" });
    } catch (e) {
      ctx = new AC();
    }
    master = ctx.createGain();
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;
    limiter.connect(master);
    master.connect(ctx.destination);

    duckFilter = ctx.createBiquadFilter();
    duckFilter.type = "lowpass";
    duckFilter.frequency.value = 20000;
    duckFilter.Q.value = 0.5;
    duckGain = ctx.createGain();
    duckFilter.connect(duckGain);
    duckGain.connect(limiter);

    //everything but the interface passes through tail, which silence() closes
    tail = ctx.createGain();
    tail.connect(duckFilter);

    ["sfx", "ambient", "voice", "ui"].forEach(function (name) {
      var g = ctx.createGain();
      g.connect(name === "ui" ? limiter : tail);
      buses[name] = g;
    });

    //one procedural room: a second of decaying stereo noise
    reverb = ctx.createConvolver();
    var len = Math.floor(ctx.sampleRate * 1.1);
    var ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = ir.getChannelData(ch);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    reverb.buffer = ir;
    reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.22;
    reverb.connect(reverbReturn);
    reverbReturn.connect(tail);

    levels();
    return ctx;
  }

  function audio() {
    return ctx || build();
  }

  function levels() {
    if (!ctx) return;
    var t = ctx.currentTime;
    master.gain.setTargetAtTime(prefs.sound ? curve(prefs.master) * 0.55 : 0, t, 0.02);
    buses.sfx.gain.setTargetAtTime(curve(prefs.sfx), t, 0.02);
    buses.voice.gain.setTargetAtTime(curve(prefs.sfx), t, 0.02);
    buses.ui.gain.setTargetAtTime(curve(prefs.ui), t, 0.02);
    buses.ambient.gain.setTargetAtTime(prefs.musicOn ? curve(prefs.music) : 0, t, 0.05);
  }

  function activated() {
    return !navigator.userActivation || navigator.userActivation.hasBeenActive;
  }

  // Browsers only allow audio after a user gesture.
  function unlock() {
    if (!prefs.sound || document.hidden) return;
    var c = audio();
    //resume() rejects when the page is being left (a sound played just before navigating); nothing to do then
    if (c && c.state === "suspended") c.resume().catch(function () {});
  }
  document.addEventListener("pointerdown", unlock, { capture: true, passive: true });

  //an installed app was opened on purpose, so it may start its context without waiting for a tap (the browser can
  //still refuse; the first tap then unlocks it)
  if (document.documentElement.classList.contains("anra-installed") && prefs.sound) {
    try {
      audio();
      if (ctx.state === "suspended") ctx.resume().catch(function () {});
    } catch (e) {}
  }

  //leaving the app stops sound at once; coming back resumes it
  document.addEventListener("visibilitychange", function () {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(function () {});
    else if (prefs.sound && activated()) ctx.resume().catch(function () {});
  });
  window.addEventListener("pagehide", function () {
    silence();
    if (ctx) ctx.suspend().catch(function () {});
  });

  // Cut every sounding tail (an undo or leaving the game): close the tail gain for 40 ms, stop the sources, reopen.
  function silence() {
    if (!ctx) return;
    var t = ctx.currentTime;
    tail.gain.cancelScheduledValues(t);
    tail.gain.setValueAtTime(tail.gain.value, t);
    tail.gain.linearRampToValueAtTime(0, t + 0.04);
    live.forEach(function (s) {
      try {
        s.stop(t + 0.045);
      } catch (e) {}
    });
    live = [];
    tail.gain.setValueAtTime(1, t + 0.06);
  }

  var ducked = false;
  function duck(on) {
    on = !!on;
    if (on === ducked) return;
    ducked = on;
    if (!ctx) return;
    var t = ctx.currentTime;
    //-7 dB and a 900 Hz lowpass over 150 ms (time constant 50 ms)
    duckGain.gain.setTargetAtTime(on ? 0.447 : 1, t, 0.05);
    duckFilter.frequency.setTargetAtTime(on ? 900 : 20000, t, 0.05);
  }

  // ---- Voices ----------------------------------------------------------------

  //a voice's output: its panner into the bus, with an optional reverb send
  function voice(bus, detail, opts) {
    var out = ctx.createGain();
    out.gain.value = opts.gain;
    var node = out;
    if (ctx.createStereoPanner && detail && typeof detail.x === "number" && detail.x) {
      var pan = ctx.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, detail.x)) * 0.7;
      out.connect(pan);
      node = pan;
    }
    node.connect(buses[bus]);
    if (opts.reverb) {
      var send = ctx.createGain();
      send.gain.value = opts.reverb;
      node.connect(send);
      send.connect(reverb);
    }
    return { out: out, det: 1 + (Math.random() * 2 - 1) * 0.04 };
  }

  function track(src, end) {
    live.push(src);
    src.onended = function () {
      var i = live.indexOf(src);
      if (i >= 0) live.splice(i, 1);
    };
    src.stop(end);
  }

  // One enveloped oscillator note.
  function tone(v, freq, start, dur, opts) {
    opts = opts || {};
    var t = ctx.currentTime + start;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = opts.type || "sine";
    osc.frequency.setValueAtTime(freq * v.det, t);
    if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to * v.det, t + dur);
    var peak = opts.gain == null ? 0.5 : opts.gain;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + (opts.attack || 0.006));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    var node = osc;
    if (opts.lowpass || opts.sweep) {
      var filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(opts.sweep ? opts.sweep[0] : opts.lowpass, t);
      if (opts.sweep) filter.frequency.exponentialRampToValueAtTime(opts.sweep[1], t + dur * 0.8);
      filter.Q.value = opts.q || 1;
      osc.connect(filter);
      node = filter;
    }
    node.connect(gain);
    gain.connect(v.out);
    osc.start(t);
    track(osc, t + dur + 0.02);
  }

  // A burst of filtered noise: swishes, tears, clicks.
  var noiseBuffer = null;
  function noise(v, start, dur, freq, gainValue, opts) {
    opts = opts || {};
    if (!noiseBuffer) {
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      var data = noiseBuffer.getChannelData(0);
      for (var i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    var t = ctx.currentTime + start;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    var filter = ctx.createBiquadFilter();
    filter.type = opts.type || "bandpass";
    filter.frequency.setValueAtTime(freq * v.det, t);
    filter.frequency.exponentialRampToValueAtTime(freq * v.det * (opts.to == null ? 2.2 : opts.to), t + dur);
    filter.Q.value = opts.q == null ? 0.8 : opts.q;
    var gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(gainValue, t + dur * (opts.peak == null ? 0.3 : opts.peak));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(v.out);
    src.start(t, Math.random() * 0.3);
    track(src, t + dur + 0.02);
  }

  // The side's register: the Corp glassy and low, the Runner bright. The opponent's moves sit lower still.
  function sideOf(d) {
    var s = d && d.side;
    var corp = s === "corp";
    var mine = !s || (typeof viewingPlayer !== "undefined" && typeof EventSide === "function" ? EventSide(viewingPlayer) === s : true);
    return { corp: corp, mine: mine, k: mine ? 1 : 0.84 };
  }
  function glass(v, f, start, dur, gain, opts) {
    opts = opts || {};
    tone(v, f, start, dur, { gain: gain, type: "sine", to: opts.to && opts.to });
    tone(v, f * 2.01, start, dur * 0.6, { gain: gain * 0.25, type: "sine", to: opts.to && opts.to * 2.01 });
  }

  // ---- The vocabulary ----------------------------------------------------------
  // Each entry: bus, base gain (loudness-calibrated: the high tap is the most piercing, so it is the quietest),
  // reverb send, priority ("tick" merges, "climax" is never dropped), vibration pattern, and the sound.
  var SOUNDS = {
    tap: { bus: "ui", gain: 0.45, prio: "tick", vib: 8, fn: function (v) {
      tone(v, 1250, 0, 0.03, { gain: 0.12, type: "triangle", lowpass: 3200 });
    } },
    confirm: { bus: "ui", gain: 0.8, vib: 14, fn: function (v) {
      tone(v, 660, 0, 0.09, { gain: 0.22, type: "triangle" });
      tone(v, 990, 0.06, 0.12, { gain: 0.2, type: "triangle" });
    } },
    whoosh: { bus: "ui", gain: 0.7, fn: function (v, d) {
      noise(v, 0, 0.18, d && d.up === false ? 2200 : 700, 0.16, { to: d && d.up === false ? 0.4 : 2.6, q: 0.6 });
    } },
    deal: { bus: "sfx", gain: 0.9, vib: 10, fn: function (v) {
      noise(v, 0, 0.13, 1400, 0.22);
      noise(v, 0.07, 0.13, 1700, 0.18);
    } },
    credit: { bus: "sfx", gain: 0.85, vib: 6, fn: function (v) {
      tone(v, 1320, 0, 0.08, { gain: 0.16 });
      tone(v, 1980, 0.045, 0.16, { gain: 0.13 });
    } },
    lift: { bus: "sfx", gain: 0.6, vib: 6, fn: function (v) {
      noise(v, 0, 0.09, 900, 0.12, { to: 1.8 });
    } },
    install: { bus: "sfx", gain: 1, vib: 12, fn: function (v, d) {
      var s = sideOf(d);
      if (s.corp) glass(v, 131 * s.k, 0, 0.24, 0.3, { to: 98 * s.k });
      else tone(v, 150 * s.k, 0, 0.16, { type: "triangle", to: 90 * s.k, gain: 0.32 });
      noise(v, 0, 0.05, 2400 * s.k, 0.12, { to: 0.6 });
    } },
    play: { bus: "sfx", gain: 0.9, reverb: 0.25, vib: 10, fn: function (v, d) {
      var s = sideOf(d);
      if (s.corp) {
        glass(v, 392 * s.k, 0, 0.32, 0.16);
        glass(v, 587 * s.k, 0.05, 0.32, 0.12);
      } else {
        tone(v, 523 * s.k, 0, 0.22, { type: "triangle", gain: 0.18 });
        tone(v, 784 * s.k, 0.05, 0.26, { type: "triangle", gain: 0.15 });
        noise(v, 0, 0.04, 5000, 0.05, { to: 1 });
      }
    } },
    draw: { bus: "sfx", gain: 0.85, vib: 6, fn: function (v, d) {
      var s = sideOf(d);
      //one card's swish, played by its trip as it leaves the pile (cardrenderer.js TagTravel); a multi-card deal climbs
      //0.85-1.05 across the hand in step with the cards' 90 ms stagger
      var step = Math.min(4, (d && d.step) || 0);
      noise(v, 0, 0.12, (s.corp ? 1050 : 1500) * s.k * (0.85 + 0.05 * step), 0.2, { to: 1.9 });
    } },
    trash: { bus: "sfx", gain: 0.85, vib: 10, fn: function (v, d) {
      var s = sideOf(d);
      for (var i = 0; i < 3; i++) noise(v, i * 0.028, 0.05, (3200 - i * 500) * s.k, 0.18, { type: "highpass", to: 0.7, q: 0.4, peak: 0.15 });
    } },
    discard: { bus: "sfx", gain: 0.75, vib: 10, fn: function (v, d) {
      var s = sideOf(d);
      noise(v, 0, 0.09, 2600 * s.k, 0.18, { type: "highpass", to: 0.5, q: 0.4, peak: 0.1 });
      noise(v, 0.06, 0.07, 1800 * s.k, 0.12, { type: "highpass", to: 0.5, q: 0.4, peak: 0.1 });
    } },
    advance: { bus: "sfx", gain: 0.8, vib: 8, fn: function (v, d) {
      var step = Math.min(6, (d && d.step) || 1);
      tone(v, (700 + 60 * step), 0, 0.03, { type: "square", gain: 0.08, lowpass: 2400 });
      tone(v, (1050 + 90 * step), 0.045, 0.04, { type: "square", gain: 0.07, lowpass: 2600 });
    } },
    purge: { bus: "sfx", gain: 0.9, reverb: 0.2, vib: [20, 20, 20], fn: function (v) {
      noise(v, 0, 0.5, 3000, 0.2, { to: 0.12, q: 1.4, peak: 0.1 });
      tone(v, 300, 0, 0.45, { type: "sine", to: 110, gain: 0.14 });
    } },
    expose: { bus: "sfx", gain: 0.8, reverb: 0.3, vib: 10, fn: function (v) {
      glass(v, 880, 0, 0.3, 0.12, { to: 1320 });
    } },
    rez: { bus: "sfx", gain: 1, reverb: 0.2, vib: [10, 30, 22], fn: function (v, d) {
      var cost = Math.max(0, Math.min(10, (d && d.cost) || 0));
      var f = 220 * Math.pow(2, -cost / 14); //a costlier rez is deeper
      tone(v, f, 0, 0.42, { type: "sawtooth", gain: 0.2, sweep: [260, 3200], q: 4, attack: 0.02 });
      tone(v, f * 1.5, 0.04, 0.38, { type: "sawtooth", gain: 0.08, sweep: [260, 2600], q: 3, attack: 0.02 });
    } },
    derez: { bus: "sfx", gain: 0.85, vib: 10, fn: function (v) {
      tone(v, 196, 0, 0.32, { type: "sawtooth", gain: 0.16, sweep: [2800, 220], q: 3 });
    } },
    subroutine: { bus: "sfx", gain: 1, vib: 30, fn: function (v) {
      tone(v, 330, 0, 0.12, { type: "square", gain: 0.14, lowpass: 1400, to: 220 });
      tone(v, 82, 0, 0.18, { type: "sine", gain: 0.3, to: 55 });
    } },
    "break": { bus: "sfx", gain: 0.9, vib: [6, 20, 6], fn: function (v) {
      noise(v, 0, 0.03, 6000, 0.2, { type: "highpass", to: 1, q: 0.5, peak: 0.1 });
      tone(v, 2400, 0.005, 0.09, { type: "triangle", to: 900, gain: 0.12 });
    } },
    "end-the-run": { bus: "sfx", gain: 1, reverb: 0.3, vib: 60, fn: function (v) {
      tone(v, 70, 0, 0.5, { type: "sine", gain: 0.45, to: 42 });
      noise(v, 0, 0.18, 300, 0.25, { type: "lowpass", to: 0.5, q: 0.7, peak: 0.05 });
    } },
    access: { bus: "sfx", gain: 0.85, vib: [8, 40, 8], fn: function (v) {
      [740, 988, 1319].forEach(function (f, i) {
        tone(v, f, i * 0.05, 0.07, { type: "sine", gain: 0.12 });
      });
    } },
    trace: { bus: "sfx", gain: 0.85, reverb: 0.45, vib: [8, 80, 8], fn: function (v) {
      tone(v, 1760, 0, 0.12, { type: "sine", gain: 0.14 });
      tone(v, 1760, 0.32, 0.1, { type: "sine", gain: 0.07 });
    } },
    "trace-hit": { bus: "sfx", gain: 0.9, reverb: 0.4, vib: [8, 40, 8, 40, 30], fn: function (v) {
      tone(v, 1320, 0, 0.1, { type: "sine", gain: 0.14 });
      tone(v, 1760, 0.09, 0.18, { type: "sine", gain: 0.14 });
    } },
    "trace-miss": { bus: "sfx", gain: 0.8, reverb: 0.3, vib: 8, fn: function (v) {
      tone(v, 1320, 0, 0.16, { type: "sine", gain: 0.12, to: 880 });
    } },
    tag: { bus: "sfx", gain: 0.9, reverb: 0.35, vib: [20, 30, 20, 30, 20], fn: function (v) {
      for (var i = 0; i < 3; i++) tone(v, 587, i * 0.12, 0.1, { type: "triangle", gain: 0.16 * Math.pow(0.5, i), lowpass: 2400 - i * 600 });
    } },
    blocked: { bus: "ui", gain: 0.8, vib: [40, 60, 40], fn: function (v) {
      tone(v, 140, 0, 0.07, { type: "square", gain: 0.1, lowpass: 700 });
      tone(v, 140, 0.1, 0.07, { type: "square", gain: 0.1, lowpass: 700 });
    } },
    turn: { bus: "sfx", gain: 0.8, reverb: 0.35, vib: 14, fn: function (v) {
      glass(v, 440, 0, 0.3, 0.14);
      glass(v, 659, 0.11, 0.42, 0.12);
    } },
    "turn-opponent": { bus: "sfx", gain: 0.6, reverb: 0.35, fn: function (v) {
      glass(v, 330, 0, 0.3, 0.12);
      glass(v, 247, 0.11, 0.42, 0.1);
    } },
    run: { bus: "sfx", gain: 1, vib: [18, 40, 18], fn: function (v) {
      tone(v, 110, 0, 0.45, { type: "sawtooth", to: 220, gain: 0.16, attack: 0.08, lowpass: 900 });
      tone(v, 165, 0.05, 0.4, { type: "sawtooth", to: 330, gain: 0.08, attack: 0.08, lowpass: 900 });
    } },
    success: { bus: "sfx", gain: 0.9, vib: [12, 50, 24], fn: function (v) {
      tone(v, 523, 0, 0.12, { gain: 0.2, type: "triangle" });
      tone(v, 659, 0.08, 0.12, { gain: 0.2, type: "triangle" });
      tone(v, 784, 0.16, 0.22, { gain: 0.2, type: "triangle" });
    } },
    score: { bus: "sfx", gain: 1, reverb: 0.3, prio: "climax", vib: [16, 40, 16, 40, 30], fn: function (v) {
      [523, 659, 784, 1047].forEach(function (f, i) {
        tone(v, f, i * 0.07, 0.3, { gain: 0.18, type: "triangle" });
      });
    } },
    //the opponent scores or steals (#15): a cold descending two-note, a light tick rather than your gains' heavy buzz
    conceded: { bus: "sfx", gain: 0.9, reverb: 0.3, prio: "climax", vib: [14], fn: function (v) {
      tone(v, 659, 0, 0.26, { gain: 0.16, type: "sine", lowpass: 2200 });
      tone(v, 440, 0.16, 0.42, { gain: 0.16, type: "sine", to: 415, lowpass: 1600 });
    } },
    damage: { bus: "sfx", gain: 1, prio: "climax", vib: [45, 35, 70], fn: function (v, d) {
      var kind = d && d.kind;
      if (kind === "meat") {
        tone(v, 90, 0, 0.3, { type: "sine", to: 45, gain: 0.5 });
        noise(v, 0, 0.14, 400, 0.35, { type: "lowpass", to: 0.4, q: 0.7, peak: 0.05 });
      } else if (kind === "core" || kind === "brain") {
        tone(v, 62, 0, 0.8, { type: "sawtooth", to: 31, gain: 0.3, lowpass: 400 });
        tone(v, 93, 0.05, 0.7, { type: "sine", to: 46, gain: 0.25 });
      } else {
        //net: a zap
        tone(v, 900, 0, 0.22, { type: "sawtooth", to: 120, gain: 0.14, lowpass: 2600 });
        noise(v, 0, 0.12, 3000, 0.18, { to: 0.4 });
      }
    } },
    win: { bus: "sfx", gain: 1, reverb: 0.35, prio: "climax", vib: [25, 50, 25, 50, 60], fn: function (v) {
      [523, 659, 784, 1047, 1319].forEach(function (f, i) {
        tone(v, f, i * 0.09, 0.5, { gain: 0.16, type: "triangle" });
      });
    } },
    lose: { bus: "sfx", gain: 1, reverb: 0.35, prio: "climax", vib: [90, 60, 140], fn: function (v) {
      [392, 330, 262, 196].forEach(function (f, i) {
        tone(v, f, i * 0.14, 0.45, { gain: 0.16, type: "triangle", lowpass: 1600 });
      });
    } },
  };
  var DAMAGE_VIB = { net: [45, 35, 70], meat: [90, 40, 40], core: [120, 60, 120], brain: [120, 60, 120] };

  // ---- Scheduling ------------------------------------------------------------

  var starts = []; //when recent voices started (ms)
  var lastTick = {};
  function admit(name, entry, now) {
    if (entry.prio === "tick") {
      if (lastTick[name] && now - lastTick[name] < 110) return false; //merged into the tick already sounding
      lastTick[name] = now;
    }
    while (starts.length && now - starts[0] > 120) starts.shift();
    if (starts.length >= 4 && entry.prio !== "climax") return false;
    starts.push(now);
    return true;
  }

  var buzzes = [];
  function vibrate(name, entry, detail, now) {
    var scale = VIBRATION_SCALE[prefs.vibration] || 0;
    if (!scale || !navigator.vibrate) return;
    var pattern = name === "damage" && detail && DAMAGE_VIB[detail.kind] ? DAMAGE_VIB[detail.kind] : entry.vib;
    if (pattern == null) return;
    while (buzzes.length && now - buzzes[0] > 2000) buzzes.shift();
    var lastSecond = buzzes.filter(function (t) {
      return now - t <= 1000;
    }).length;
    var cap = buzzes.length >= 10 ? 2.5 : 5;
    if (lastSecond >= cap && entry.prio !== "climax") return;
    buzzes.push(now);
    var p = [].concat(pattern).map(function (ms, i) {
      return i % 2 ? ms : Math.round(ms * scale); //scale the buzzes, keep the gaps
    });
    try {
      navigator.vibrate(p.length === 1 ? p[0] : p);
    } catch (e) {}
  }

  var Feedback = {
    get sound() {
      return prefs.sound;
    },
    get haptics() {
      return prefs.vibration !== "off";
    },
    get vibration() {
      return prefs.vibration;
    },
    level: function (name) {
      return prefs[name];
    },
    setSound: function (on) {
      prefs.sound = !!on;
      save();
      levels();
      if (on) {
        unlock();
        this.play("confirm");
      }
    },
    setHaptics: function (on) {
      this.setVibration(on ? "medium" : "off");
    },
    setVibration: function (level) {
      if (!(level in VIBRATION_SCALE)) return;
      prefs.vibration = level;
      save();
      if (level !== "off") this.play("confirm");
    },
    //name: master | sfx | ui | music (0..1); applied live while a slider moves, saved when it is released
    setLevel: function (name, value, release) {
      prefs[name] = Math.max(0, Math.min(1, Number(value)));
      levels();
      if (release) {
        save();
        this.play("confirm"); //on release, at the new level
      }
    },
    setMusic: function (on) {
      prefs.musicOn = !!on;
      save();
      levels();
    },
    //wire every input[type=range][data-level] under root to its level (the Settings sheet and the pause menu)
    bindSliders: function (root) {
      var inputs = (root || document).querySelectorAll('input[type="range"][data-level]');
      Array.prototype.forEach.call(inputs, function (input) {
        var name = input.getAttribute("data-level");
        input.value = prefs[name];
        if (input.anraBound) return;
        input.anraBound = true;
        input.addEventListener("input", function () {
          Feedback.setLevel(name, input.value);
        });
        input.addEventListener("change", function () {
          Feedback.setLevel(name, input.value, true);
        });
      });
    },
    duck: duck,
    get ducked() {
      return ducked;
    },
    silence: silence,
    bus: function (name) {
      return audio() ? buses[name] : null; //the ambient bed (#74) plays into "ambient"
    },
    context: function () {
      return ctx;
    },
    //what the scheduler and governor let through, for tests
    stats: { played: {}, dropped: {} },

    play: function (name, detail) {
      var entry = SOUNDS[name];
      if (!entry) return;
      var now = performance.now();
      if (!admit(name, entry, now)) {
        this.stats.dropped[name] = (this.stats.dropped[name] || 0) + 1;
        return;
      }
      this.stats.played[name] = (this.stats.played[name] || 0) + 1;
      vibrate(name, entry, detail, now);
      // Nothing is audible before the first tap anyway; don't create the audio context early (browsers warn).
      if (!prefs.sound || !activated() || !audio() || ctx.state !== "running") return;
      try {
        var s = sideOf(detail);
        var v = voice(entry.bus, detail, { gain: entry.gain * (s.mine ? 1 : 0.65), reverb: entry.reverb });
        entry.fn(v, detail || {});
      } catch (e) {}
    },
  };
  window.Feedback = Feedback;

  // Every tappable control gets a tick; dialog choices and the primary action get a slightly fuller "confirm".
  var TAPPABLE =
    "button, .button, .menu-item, .menu-item-sub, .tutorial-item, .icon-button, " +
    ".modal-content span, .modal-content p[onclick], .segmented label, .switch-label, " +
    ".checkbox-label, .precon-item, .anra-reader-close, label.button";
  document.addEventListener(
    "pointerdown",
    function (e) {
      var el = e.target.closest && e.target.closest(TAPPABLE);
      if (!el || el.disabled || el.classList.contains("disabled")) return;
      var primary = el.matches(
        ".menu-item-primary, .button.primary, .btn.primary, #footerbutton-n, #footerbutton-continue, .modal-content span, .modal-content p[onclick]"
      );
      Feedback.play(primary ? "confirm" : "tap");
    },
    { capture: true, passive: true }
  );

  // Sheets, the menu and the reader duck the board (mobile/dialog.js announces each layer); the reader whooshes.
  document.addEventListener("anra-layer", function (e) {
    var d = e.detail || {};
    duck(d.open > 0);
    if (d.el && d.el.classList && d.el.classList.contains("anra-reader")) Feedback.play("whoosh", { up: d.opening });
  });

  // Game moments arrive on the event bus (mobile/events.js). PlayFeedback in the engine emits "feedback".
  if (window.AnraEvents) {
    var on = function (type, name, detail) {
      AnraEvents.on(type, function (e) {
        var d = detail ? detail(e) : { side: e.player, x: e.x };
        if (d !== false) Feedback.play(typeof name === "function" ? name(e) : name, d);
      });
    };
    on("feedback", function (e) { return e.name; }, function (e) { return e.detail || {}; });
    //draws sound per card from the card's trip (cardrenderer.js TagTravel), so the opening deal and a mulligan do too
    on("install", "install");
    on("play", "play");
    on("trash", "trash");
    on("discard", "discard");
    on("advance", "advance", function (e) { return { side: "corp", step: e.count, x: e.x }; });
    on("purge", "purge", function () { return {}; });
    on("expose", "expose", function (e) { return { x: e.x }; });
    on("rez", "rez", function (e) { return { side: "corp", cost: e.cost, x: e.x }; });
    on("derez", "derez", function (e) { return { side: "corp", x: e.x }; });
    on("subroutine", "subroutine", function (e) { return { side: "corp", x: e.x }; });
    on("break", "break", function (e) { return { side: "runner", x: e.x }; });
    on("end-the-run", "end-the-run", function () { return {}; });
    on("access", "access", function (e) { return { side: "runner", x: e.x }; });
    on("trace", "trace", function () { return {}; });
    on("trace-result", function (e) { return e.successful ? "trace-hit" : "trace-miss"; }, function () { return {}; });
    on("tags", "tag", function (e) { return e.amount > 0 ? {} : false; });
    on("damage", "damage", function (e) { return e.amount > 0 ? { kind: e.kind } : false; });
    on("turn", function (e) { return sideOf({ side: e.player }).mine ? "turn" : "turn-opponent"; }, function () { return {}; });
    on("run-success", "success", function () { return {}; });
    AnraEvents.on("rewind", silence);
  }
})();
