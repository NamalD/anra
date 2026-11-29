// One dialog component for every page (docs/design.md §6 dialogs; tracker #39).
//
// Every open dialog, sheet or overlay is a layer on one stack:
// - The top layer alone shows a scrim (lower layers' .modal backgrounds are cleared), and layers stack above the HUD.
// - Focus moves into the top layer, Tab cycles inside it, and closing restores focus to where it was.
// - Android back (and Escape) closes the top layer instead of leaving the page. While any layer is open the page holds
//   one extra history entry; back pops it, the top layer's onBack runs, and the entry is pushed again if layers remain.
//   Pages that must not be left by accident (the board) call Dialog.guardPage, which turns a back with nothing open
//   into the page's own question ("Leave this game?").
//
// Three ways in:
//   Dialog.open({title, prompt, body, options:[{label, icon, card, primary, danger, value}], cancel}) -> Promise
//     builds a dialog; resolves with the chosen option's value (its index when it has none), or null on cancel.
//   Dialog.confirm({title, prompt, confirm, cancel, danger}) -> Promise<boolean>; Dialog.alert(prompt, title).
//   Dialog.show(el, {onBack}) / Dialog.hide(el) for markup that already exists (.modal elements), and
//   Dialog.track(el, {onBack}) / Dialog.untrack(el) for overlays that draw their own scrim (the main menu panels, the
//   card reader). Back defaults to tapping the layer's own close control, so a page's cleanup still runs.
//
// Prefs (localStorage until #38's prefs module): "anra.dialogPosition" bottom|centre places built dialogs and the
// choice dialog in portrait; "anra.confirmLeave" "0" swaps the leave confirmation for a 600 ms hold (Dialog.hold).
(function () {
  var stack = [];
  var held = false; //our history entry is on top
  var ignorePops = 0; //history.back() calls of our own still to arrive as popstate
  var guard = null; //function run when back is pressed with nothing open
  var guardArmed = false; //the guard entry is in history, under any dialog entry
  //Chrome's back button skips history entries a page pushed before the user ever touched it, so the guard waits for
  //the first tap (or key) before it pushes its entry
  var activated = !!(navigator.userActivation && navigator.userActivation.hasBeenActive);
  var BASE_Z = 50;

  function el$(x) {
    return typeof x === "string" ? document.querySelector(x) : x && x.jquery ? x[0] : x;
  }

  function pref(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  function setPref(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {}
  }

  function placement() {
    var landscape = window.matchMedia && window.matchMedia("(orientation: landscape)").matches;
    if (landscape) return "centre";
    return pref("anra.dialogPosition", "bottom") === "centre" ? "centre" : "bottom";
  }

  function armGuard() {
    if (!guard || guardArmed || held || ignorePops > 0 || !activated) return;
    history.pushState({ anraGuard: true }, "");
    guardArmed = true;
  }

  function hold() {
    armGuard(); //the guard goes first so it sits under the dialog entry
    if (held) return;
    if (ignorePops > 0) return; //a back of ours is still in flight; the popstate handler pushes once it lands
    history.pushState({ anraDialog: true }, "");
    held = true;
  }

  function release() {
    if (!held) return;
    held = false;
    if (history.state && history.state.anraDialog) {
      ignorePops++;
      history.back();
    }
  }

  //"anra-layer" on document whenever a layer opens or closes: {el, opening, open (layers now open)}; sound ducks under
  //open layers (mobile/feedback.js)
  function announce(el, opening) {
    document.dispatchEvent(new CustomEvent("anra-layer", { detail: { el: el, opening: opening, open: stack.length } }));
  }

  function restack() {
    for (var i = 0; i < stack.length; i++) {
      var l = stack[i];
      l.el.style.zIndex = BASE_Z + 2 * i;
      l.el.classList.toggle("dlg-under", i < stack.length - 1);
    }
  }

  function focusables(root) {
    return Array.prototype.filter.call(
      root.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      function (n) {
        return !n.disabled && n.offsetParent !== null;
      }
    );
  }

  function focusInto(layer) {
    //focus the panel, not its first field: on a phone that would raise the keyboard
    var target = layer.el.querySelector("[data-dlg-focus]") || layer.el.querySelector(".dlg-panel, .solo-menu, .modal-content, .panel") || layer.el;
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    try {
      target.focus({ preventScroll: true });
    } catch (e) {}
  }

  //tap the layer's own dismiss control (so the page's close logic runs, e.g. the gauntlet's Continue banks credits),
  //else hide it
  function defaultBack(el) {
    var visible = function (n) {
      return n && n.offsetParent !== null;
    };
    var close = el.querySelector("[data-dlg-close], .menu-close, .close-button, .modal-close, .dlg-cancel");
    if (!visible(close)) close = el.querySelector('button[onclick^="Close"], [onclick^="Close"]');
    if (!visible(close))
      close = Array.prototype.filter.call(el.querySelectorAll("button"), function (b) {
        return /^(cancel|close|done)$/i.test(b.textContent.trim()) && visible(b);
      })[0];
    if (visible(close)) close.click();
    else Dialog.hide(el);
  }

  function find(el) {
    for (var i = 0; i < stack.length; i++) if (stack[i].el === el) return i;
    return -1;
  }

  var Dialog = {
    track: function (target, opts) {
      var el = el$(target);
      if (!el) return;
      opts = opts || {};
      var i = find(el);
      if (i >= 0) stack.splice(i, 1)[0];
      var layer = {
        el: el,
        onBack: opts.onBack || function () {
          defaultBack(el);
        },
        restore: i >= 0 ? null : document.activeElement,
      };
      stack.push(layer);
      restack();
      hold();
      focusInto(layer);
      if (i < 0) announce(el, true);
      return layer;
    },

    untrack: function (target) {
      var el = el$(target);
      var i = find(el);
      if (i < 0) return;
      var layer = stack.splice(i, 1)[0];
      el.classList.remove("dlg-under");
      el.style.zIndex = "";
      restack();
      if (layer.restore && document.contains(layer.restore)) {
        try {
          layer.restore.focus({ preventScroll: true });
        } catch (e) {}
      }
      if (stack.length === 0) release();
      announce(el, false);
    },

    show: function (target, opts) {
      var el = el$(target);
      if (!el) return;
      el.classList.remove("closing");
      el.style.display = (opts && opts.display) || "flex";
      el.classList.add("dlg-layer");
      Dialog.track(el, opts);
    },

    hide: function (target) {
      var el = el$(target);
      if (!el) return;
      el.style.display = "none";
      Dialog.untrack(el);
    },

    isOpen: function (target) {
      if (!target) return stack.length > 0;
      return find(el$(target)) >= 0;
    },

    //the page's answer to back with nothing open; history keeps one guard entry under the dialog entry
    guardPage: function (onBack) {
      guard = onBack;
      guardArmed = !!(history.state && history.state.anraGuard); //a reload keeps the entry
      armGuard();
    },

    placement: placement,
    pref: pref,
    setPref: setPref,

    open: function (opts) {
      opts = opts || {};
      return new Promise(function (resolve) {
        var wrap = document.createElement("div");
        var where = opts.placement || placement();
        wrap.className = "modal dlg dlg-" + where;
        wrap.setAttribute("role", "dialog");
        wrap.setAttribute("aria-modal", "true");
        var panel = document.createElement("div");
        panel.className = "dlg-panel panel strong sheetfill" + (opts.tone ? " " + opts.tone : "");
        panel.setAttribute("data-dlg-focus", "");
        var html = '<i class="ticks' + (opts.tone ? " " + opts.tone : "") + '"></i>';
        if (where === "bottom") html += '<div class="handle"></div>';
        if (opts.card && opts.card.imageFile)
          html += '<img class="dlg-card" alt="" src="images/' + String(opts.card.imageFile).replace(/\.png$/i, ".jpg") + '">';
        if (opts.title) html += '<h2 class="dlg-title" id="dlg-t' + stack.length + '">' + esc(opts.title) + "</h2>";
        if (opts.prompt) html += '<p class="dlg-prompt">' + esc(opts.prompt) + "</p>";
        panel.innerHTML = html;
        if (opts.title) wrap.setAttribute("aria-labelledby", "dlg-t" + stack.length);
        if (opts.body) {
          var body = document.createElement("div");
          body.className = "dlg-body";
          if (typeof opts.body === "string") body.innerHTML = opts.body;
          else body.appendChild(opts.body);
          panel.appendChild(body);
        }
        var options = opts.options || [];
        var rows = document.createElement("div");
        rows.className = "dlg-rows";
        var foot = document.createElement("div");
        foot.className = "foot";
        var done = false;
        function finish(value) {
          if (done) return;
          done = true;
          wrap.classList.add("closing");
          Dialog.untrack(wrap);
          setTimeout(function () {
            wrap.remove();
          }, 160);
          resolve(value);
        }
        options.forEach(function (o, i) {
          var value = typeof o.value === "undefined" ? i : o.value;
          var b = document.createElement("button");
          if (o.primary || o.danger || o.button) {
            //a destructive confirm is the danger ghost (design.md: ember line and text) at the primary's width
            b.className = "btn " + (o.danger ? "ghost danger" : o.primary ? "primary" : "ghost") + (o.primary ? " confirm" : "");
            b.innerHTML = "<span>" + esc(o.label) + "</span>";
            foot.appendChild(b);
          } else {
            b.className = "row";
            b.innerHTML =
              (o.icon ? '<i class="glyph" style="--icon:var(--icon-' + o.icon + ')"></i>' : "") +
              '<span class="t">' + (o.html || esc(o.label)) + '</span><i class="chev"></i>';
            rows.appendChild(b);
          }
          if (o.hold) Dialog.hold(b, o.hold, function () { finish(value); });
          else b.addEventListener("click", function () { finish(value); });
        });
        if (rows.children.length) panel.appendChild(rows);
        if (opts.cancel !== false) {
          var c = document.createElement("button");
          c.className = "btn ghost dlg-cancel";
          c.innerHTML = "<span>" + esc(opts.cancel || "Cancel") + "</span>";
          c.addEventListener("click", function () {
            finish(null);
          });
          foot.insertBefore(c, foot.firstChild); //dismissal on the left (design rule 12)
        }
        if (foot.children.length) panel.appendChild(foot);
        wrap.appendChild(panel);
        //a tap on the scrim cancels, when cancelling is allowed
        //a tap on the scrim, or back, cancels when cancelling is allowed; a notice (backValue) is acknowledged instead
        var dismiss = function () {
          if (opts.cancel !== false) finish(null);
          else if (typeof opts.backValue !== "undefined") finish(opts.backValue);
        };
        wrap.addEventListener("click", function (e) {
          if (e.target === wrap) dismiss();
        });
        document.body.appendChild(wrap);
        wrap.style.display = "flex";
        Dialog.track(wrap, { onBack: dismiss });
      });
    },

    confirm: function (opts) {
      opts = typeof opts === "string" ? { prompt: opts } : opts || {};
      return Dialog.open({
        title: opts.title || "Are you sure?",
        prompt: opts.prompt,
        body: opts.body,
        card: opts.card,
        tone: opts.danger ? "ember" : opts.tone,
        cancel: opts.cancel || "Cancel",
        options: [{ label: opts.confirm || "OK", primary: true, danger: !!opts.danger, value: true, hold: opts.hold }],
      }).then(function (v) {
        return v === true;
      });
    },

    alert: function (prompt, title) {
      return Dialog.open({
        title: title || "Notice",
        prompt: prompt,
        cancel: false,
        backValue: 0,
        options: [{ label: "OK", primary: true }],
      });
    },

    //hold-to-confirm: fn runs once the button has been held for ms; a ring fills while it is held
    hold: function (button, ms, fn) {
      button.classList.add("dlg-hold");
      button.style.setProperty("--hold", ms + "ms");
      if (!button.querySelector(".dlg-ring")) {
        var ring = document.createElement("i");
        ring.className = "dlg-ring";
        ring.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle></svg>';
        button.appendChild(ring);
      }
      var timer = null;
      function start(e) {
        if (timer) return;
        if (e.type === "keydown" && e.key !== " " && e.key !== "Enter") return;
        if (e.type === "keydown") e.preventDefault();
        button.classList.add("holding");
        timer = setTimeout(function () {
          timer = null;
          button.classList.remove("holding");
          if (typeof PlayFeedback === "function") PlayFeedback("confirm");
          fn();
        }, ms);
      }
      function stop() {
        if (!timer) return;
        clearTimeout(timer);
        timer = null;
        button.classList.remove("holding");
      }
      button.addEventListener("pointerdown", start);
      button.addEventListener("keydown", start);
      ["pointerup", "pointerleave", "pointercancel", "keyup", "blur"].forEach(function (t) {
        button.addEventListener(t, stop);
      });
      button.addEventListener("contextmenu", function (e) {
        e.preventDefault(); //a long press must not open the system menu
      });
    },
  };

  function esc(t) {
    var d = document.createElement("div");
    d.textContent = t == null ? "" : String(t);
    return d.innerHTML;
  }

  function back() {
    var top = stack[stack.length - 1];
    if (top) top.onBack();
  }

  window.addEventListener("popstate", function (e) {
    if (ignorePops > 0) {
      ignorePops--;
      if (stack.length && !held) hold(); //a layer opened while our back was in flight
      else armGuard();
      return;
    }
    if (held) {
      //back popped our entry: close the top layer, and hold again if anything is still open
      held = false;
      back();
      if (stack.length) hold();
      return;
    }
    if (guardArmed && !(e.state && e.state.anraGuard)) {
      guardArmed = false;
      armGuard();
      guard();
    }
  });

  ["pointerdown", "keydown"].forEach(function (t) {
    document.addEventListener(
      t,
      function () {
        activated = true;
        armGuard();
      },
      true
    );
  });

  document.addEventListener("keydown", function (e) {
    if (!stack.length) return;
    var top = stack[stack.length - 1].el;
    if (e.key === "Escape") {
      e.preventDefault();
      back();
    } else if (e.key === "Tab") {
      var f = focusables(top);
      if (!f.length) {
        e.preventDefault();
        return;
      }
      var first = f[0];
      var last = f[f.length - 1];
      if (!top.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  window.Dialog = Dialog;
})();
