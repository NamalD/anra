// Shared by the deck builder and the gauntlet's deck page (docs/design.md §6):
// card lookups, the segmented controls, the deck sheet, ledger rows and the
// identity hero. Expects the page globals cardSet, cardData, json, deckPlayer.

// Faction of a card as the design token for its stripe and type tint.
var FACTION_TOKENS = { 'anarch':'anarch', 'criminal':'criminal', 'shaper':'shaper', 'haas-bioroid':'hb', 'jinteki':'jinteki', 'nbn':'nbn', 'weyland consortium':'weyland', 'weyland-consortium':'weyland' };
function FactionToken(card) { return FACTION_TOKENS[((card && card.faction) || '').toLowerCase()] || 'neutral'; }

// carddata.json entry for a card id, indexed once.
var cardInfoByCode = null;
function CardInfo(id) {
  if (!cardInfoByCode) {
    cardInfoByCode = {};
    if (cardData && cardData.data) for (var i = 0; i < cardData.data.length; i++) cardInfoByCode[cardData.data[i].code] = cardData.data[i];
  }
  return cardInfoByCode[String(id)] || null;
}
function EscapeHtml(str) { return String(str).replace(/[&<>"]/g, function (c) { return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]; }); }
function CardCost(card) {
  if (typeof card.playCost !== 'undefined') return card.playCost;
  if (typeof card.installCost !== 'undefined') return card.installCost;
  if (typeof card.rezCost !== 'undefined') return card.rezCost;
  if (typeof card.advancementRequirement !== 'undefined') return card.advancementRequirement;
  return '';
}
function CardTypeLine(card) {
  var type = (card.cardType || '').charAt(0).toUpperCase() + (card.cardType || '').slice(1);
  var sub = (card.subTypes && card.subTypes.length) ? card.subTypes.filter(function (t) { return t !== 'Icebreaker'; }).join(' · ') : '';
  return '<b>' + EscapeHtml(type) + '</b>' + (sub ? ' · ' + EscapeHtml(sub) : '');
}

// A .seg of [key, label] options; onPick(key) on tap.
function RenderSeg(el, options, current, onPick) {
  var $el = $(el).empty();
  options.forEach(function (o) {
    $('<button type="button" role="tab"></button>').text(o[1]).toggleClass('on', o[0] === current)
      .attr('aria-selected', o[0] === current ? 'true' : 'false')
      .on('click', function () { onPick(o[0]); }).appendTo($el);
  });
}

// The deck sheet holds the less frequent tools: precon, sort, set, list.
// Each page defines RenderDeckSheetSegs() for the segmented controls in it.
function OpenDeckSheet() {
  if (typeof RenderDeckSheetSegs === 'function') RenderDeckSheetSegs();
  $('#deck-sheet').removeClass('closing').css('display', 'flex');
  $('#deck-scrim').addClass('on');
  Dialog.track('#deck-sheet', { onBack: CloseDeckSheet }); //Android back and Escape close it
}
function CloseDeckSheet() {
  var sheet = $('#deck-sheet');
  if (sheet.css('display') === 'none') return;
  Dialog.untrack('#deck-sheet');
  $('#deck-scrim').removeClass('on');
  sheet.addClass('closing');
  setTimeout(function () { if (sheet.hasClass('closing')) sheet.removeClass('closing').hide(); }, 200);
}

// One ledger row: key, a bar with its target marker, value and hint.
function LedgerRow(key, value, frac, target, barClass, hint, hintClass) {
  var pct = function (x) { return Math.max(0, Math.min(1, x)) * 100 + '%'; };
  return '<div class="lr"><span class="k">' + key + '</span><span class="barw"><span class="bar"><i class="' + (barClass || '') + '" style="width:' + pct(frac) + '"></i>'
    + (target === null ? '' : '<b style="left:' + pct(target) + '"></b>') + '</span></span>'
    + '<span class="v">' + value + (hint ? '<span class="hint ' + (hintClass || '') + '">' + hint + '</span>' : '') + '</span></div>';
}
// Counts the deck's icebreakers (with kinds) and economy cards.
function DeckProfile() {
  var p = { breakers: 0, kinds: {}, economy: 0, ice: 0 };
  for (var i = 0; i < json.cards.length; i++) {
    var card = cardSet[json.cards[i]];
    if (!card) continue;
    var sub = card.subTypes || [];
    if (sub.indexOf('Icebreaker') !== -1) {
      p.breakers++;
      ['Fracter', 'Decoder', 'Killer', 'AI'].forEach(function (k) { if (sub.indexOf(k) !== -1) p.kinds[k] = true; });
    }
    if (card.cardType === 'ice') p.ice++;
    var info = CardInfo(json.cards[i]);
    if (info && /\b(gain|take|place|load)\s+(\d+|X)\s*credits?\b/i.test(info.stripped_text || '')) p.economy++;
  }
  return p;
}

// Identity art, side · faction · minimum, name and first ability line. The
// top bar shows `title`, or else the deck's name, or else the identity's.
function UpdateDeckHero(title) {
  var id = cardSet[json.identity];
  if (!id) return;
  var parts = (id.title || '').split(':');
  var isCorp = deckPlayer == corp;
  var name = (isCorp && parts.length > 1 ? parts[1] : parts[0]).trim();
  var tagline = isCorp ? '' : parts.slice(1).join(':').trim();
  var info = CardInfo(json.identity);
  var ability = info && info.stripped_text ? info.stripped_text.split(/(?<=\.)\s/)[0] : '';
  var faction = (id.faction || 'Neutral').replace(' Consortium', '');
  $('#hero-eyebrow').text((isCorp ? 'Corp' : 'Runner') + ' · ' + faction + ' · ' + id.deckSize + ' cards min').attr('class', 'eyebrow ' + (isCorp ? 'corp' : 'runner'));
  $('#hero-name').text(name);
  $('#hero-sub').text([tagline, ability].filter(Boolean).join(' · '));
  $('#deck-title').text(title || json.name || name);
}

