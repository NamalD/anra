//CARDRENDERER
//Ideally we would remove the object 'namespace' encapsulation and CardRenderer. references and instead use export/import
//I did have it like that at first but my current project has a bunch of old non-module scripts and the two approaches weren't playing nicely

//Colours for the board, shared with init.js (docs/design.md §2 BoardPalette). Highlight rims and glows are white
//textures tinted with these; counters are white icons tinted per type with the number drawn on top. The values are
//the design tokens' defaults; Read() takes them from the CSS, and runs again when body.run-active turns the accent
//ember for a run.
var BoardPalette = {
  select: 0x8fd6e3, //hovered or chosen
  available: 0x8fd6e3, //can be chosen
  progress: 0x8fd6e3, //accessed, or in progress and not a choice
  danger: 0xef6a4f, //encountering, or a warning highlight
  run: 0xef6a4f, //attacked server, route
  warn: 0xe6a24e, //interfacing / alternative choice
  success: 0x8fc78a, //stealable or legal in an access
  gold: 0xd9b35f,
  goldBright: 0xf1d389,
  text: 0xece6d6,
  counterText: "#ffffff",
  counterStroke: "#0b0c0f",
  CounterTint: function (key) {
    var t = {
      creditPool: this.gold,
      credits: this.gold,
      advancement: this.gold,
      clickTracker: this.text,
      _renderOnlyHandSize: this.text,
      tags: this.warn,
      badPublicity: this.warn,
      coreDamage: this.danger,
    }[key];
    return t === undefined ? this.select : t;
  },
  Read: function () {
    if (typeof getComputedStyle === "undefined" || !document.body) return;
    var css = getComputedStyle(document.body);
    var hex = function (name, fallback) {
      var v = css.getPropertyValue(name).trim();
      return /^#[0-9a-f]{6}$/i.test(v) ? parseInt(v.slice(1), 16) : fallback;
    };
    this.select = this.available = this.progress = hex("--accent", this.select);
    this.danger = this.run = hex("--ember", this.danger);
    this.warn = hex("--warning", this.warn);
    this.success = hex("--success", this.success);
    this.gold = hex("--gold", this.gold);
    this.goldBright = hex("--gold-bright", this.goldBright);
  },
};

//Card mask offsets the ticker picks between (read-only, shared by every card)
var MASK_OFFSET_TOP = Object.freeze({ x: 0, y: 86 });
var MASK_OFFSET_ICE = Object.freeze({ x: 70, y: 0 });

var CardRenderer = {
  //card travel (#9): game speed shortens it (Fast halves it); a staggered move waits its turn in the stagger
  TravelSpeed: function () {
    return typeof Feel !== "undefined" ? Math.max(1, Feel.speed() / 2) : 1;
  },
  clock: 0,
  travelCounts: {},
  travelReset: false,
  //tag a card's next trip: kind (draw, install, discard, return or null) and its place among cards leaving the same
  //pile in this task, 90 ms apart (the opening deal, Draw, a mulligan's return)
  TagTravel: function (renderer, kind, pileKey) {
    var self = CardRenderer;
    //a card just dropped from a drag makes this trip as the drop's snap into place (dragfx.js Landing)
    if (renderer.dropPending != null) {
      if (self.clock - renderer.dropPending < 1500 && (kind === "install" || kind === null)) kind = "drop";
      renderer.dropPending = null;
    }
    var n = self.travelCounts[pileKey] || 0;
    self.travelCounts[pileKey] = n + 1;
    if (!self.travelReset) {
      self.travelReset = true;
      setTimeout(function () {
        self.travelCounts = {};
        self.travelReset = false;
      }, 0);
    }
    var delay = (n * 90) / self.TravelSpeed();
    renderer.travelTag = { kind: kind, delay: delay, at: self.clock };
    //the next step waits for a staggered deal to land (the AI's 350 ms beat would otherwise talk over it)
    if (n > 0 && typeof Feel !== "undefined") Feel.hold(delay + 300 / self.TravelSpeed());
    //an agenda's moment (agendafx.js): the game waits for the hold, the flight and the landing
    if (kind === "agenda" && typeof Feel !== "undefined" && typeof AgendaFx !== "undefined")
      Feel.hold(delay + (AgendaFx.HOLD + AgendaFx.FLY) / self.TravelSpeed() + AgendaFx.LAND_MS);
    //each card into or out of a hand swishes as it leaves, pitched up the stagger (mobile/feedback.js "draw")
    if ((kind === "draw" || kind === "return") && typeof Feedback !== "undefined") {
      var side = renderer.card && renderer.card.player ? EventSide(renderer.card.player) : null;
      setTimeout(function () {
        Feedback.play("draw", { side: side, step: n, x: EventX(renderer.card) });
      }, delay);
    }
  },
  //pile the cards on top of each other. first is on bottom of pile.
  Cascade: class {
    constructor(cards, xStep, yStep, hostingX, faceDownOffset = 0) {
      this.cards = cards;
      this.xStep = xStep;
      this.yStep = yStep;
      var xOffset = 0;
      var yOffset = 0;
      this.extents = { l: 0, r: 0, t: 0, b: 0 }; //relative to the anchor of the first card
      for (var i = 0; i < this.cards.length; i++) {
        var cardExtents = this.cards[i].Extents();
        if (!this.cards[i].faceUp) {
          cardExtents.t += faceDownOffset;
          cardExtents.b += faceDownOffset;
        }
        if (xOffset + cardExtents.l < this.extents.l)
          this.extents.l = xOffset + cardExtents.l;
        if (xOffset + cardExtents.r > this.extents.r)
          this.extents.r = xOffset + cardExtents.r;
        if (yOffset + cardExtents.t < this.extents.t)
          this.extents.t = yOffset + cardExtents.t;
        if (yOffset + cardExtents.b > this.extents.b)
          this.extents.b = yOffset + cardExtents.b;
        //also include hostedCards
        var card = this.cards[i].card;
        if (typeof card.hostedCards !== "undefined") {
          for (var j = 0; j < card.hostedCards.length; j++) {
            if (card.player == corp) {
              xOffset -= hostingX;
              yOffset += hostingX;
            } else {
              xOffset += hostingX;
              yOffset -= hostingX;
            }
            var hostedCardExtents = card.hostedCards[j].renderer.Extents();
            if (xOffset + hostedCardExtents.l < this.extents.l)
              this.extents.l = xOffset + hostedCardExtents.l;
            if (xOffset + hostedCardExtents.r > this.extents.r)
              this.extents.r = xOffset + hostedCardExtents.r;
            if (yOffset + hostedCardExtents.t < this.extents.t)
              this.extents.t = yOffset + hostedCardExtents.t;
            if (yOffset + hostedCardExtents.b > this.extents.b)
              this.extents.b = yOffset + hostedCardExtents.b;
          }
        }
        xOffset += this.xStep;
        yOffset += this.yStep;
      }
      this.width = this.extents.r - this.extents.l;
      this.height = this.extents.b - this.extents.t;
    }

    Apply(
      app,
      x,
      y,
      anchorX,
      anchorY,
      hostingX,
      faceDownOffset = 0 //anchor relates the Cascade position to its extents (default puts anchor at anchor of first card)
    ) {
      var xOffset = x;
      var yOffset = y;
      //s.t. if anchorX = 0, xOffset = -this.extents.l and if anchorX = 1, xOffset = -this.extents.r
      if (typeof anchorX !== "undefined")
        xOffset -= this.width * anchorX + this.extents.l;
      if (typeof anchorY !== "undefined")
        yOffset -= this.height * anchorY + this.extents.t;

      //re-adding moves each card to the top of its layer, so the cascade's
      //order is the draw order: glow under its card, hosted cards over the host.
      //A zoomed card stays in ui; its dummy takes its slot in the cascade, so
      //it unzooms back into the right place.
      var place = function (sprite, glow) {
        var renderer = sprite.card;
        var layer = app.layers.cards;
        if (renderer && renderer.zoomed) {
          if (renderer.dummy.parent) layer.addChild(renderer.dummy);
          layer = app.layers.ui;
        }
        if (glow) layer.addChild(glow);
        layer.addChild(sprite);
      };
      for (var i = 0; i < this.cards.length; i++) {
        this.cards[i].destinationPosition.x = xOffset;
        var extraOffset = 0;
        if (!this.cards[i].faceUp) extraOffset = faceDownOffset;
        this.cards[i].destinationPosition.y = yOffset + extraOffset;
        var card = this.cards[i].card;
        //special case: set aside cards
		//assumes Runner for now
        if (typeof card.setAsideCards !== "undefined") {
		  var setAsideX = hostingX * 0.2;
		  var setAsideY = hostingX * 0.4;
		  var storedXOffset = xOffset;		  
		  var storedYOffset = yOffset;
		  var setAsideTotalXOffset = setAsideX * card.setAsideCards.length;
		  var setAsideTotalYOffset = setAsideY * card.setAsideCards.length;
		  
          for (var j = 0; j < card.setAsideCards.length; j++) {
            xOffset = storedXOffset + setAsideTotalXOffset - (setAsideX*j);
			yOffset = storedYOffset + setAsideTotalYOffset - (setAsideY*j);
			
            var setAsideSprite = card.setAsideCards[j].renderer.sprite;
            card.setAsideCards[j].renderer.destinationPosition.x = xOffset;
            card.setAsideCards[j].renderer.destinationPosition.y = yOffset;
            place(setAsideSprite);
          }
		  
		  xOffset = storedXOffset;
		  yOffset = storedYOffset;
        }
        place(this.cards[i].sprite, this.cards[i].glowSprite); //glow immediately under this card
        //also include hostedCards
        if (typeof card.hostedCards !== "undefined") {
		  var storedXOffset = xOffset;
		  //var storedYOffset = yOffset;
          for (var j = 0; j < card.hostedCards.length; j++) {
            if (card.player == corp) {
              xOffset -= hostingX;
              yOffset += hostingX;
            } else {
              xOffset += hostingX;
              yOffset -= hostingX;
            }
            var hostedSprite = card.hostedCards[j].renderer.sprite;
            card.hostedCards[j].renderer.destinationPosition.x = xOffset;
            card.hostedCards[j].renderer.destinationPosition.y = yOffset;
            place(hostedSprite);
          }
		  xOffset = storedXOffset;
		  //yOffset = storedYOffset;
        }
        xOffset += this.xStep;
        yOffset += this.yStep;
      }
      return { x: xOffset, y: yOffset };
    }
  },

  Counter: class {
    constructor(
      app,
      texture,
      style,
      address,
      key,
      scale,
      hideWhenZero,
      clickCallback
    ) {
      this.app = app;
      this.texture = texture;
      this.address = address;
      this.storedValue = 0; //known value, even if not up to date in visual display yet due to animation time
      this.incrementers = []; //for animation
      this.animateCountdown = 0.0;
      this.key = key;
      this.hideWhenZero = hideWhenZero;
      this.prefix = "";
	  this.postfix = "";
      this.sprite = new PIXI.Sprite(this.texture);
      // Each kind of counter has its own colour; the number is drawn on top in white
      this.sprite.tint = BoardPalette.CounterTint(key);
      this.sprite.renderer = this;
      this.app.layers.ui.addChild(this.sprite); //counters draw over the cards
      //include a particle container for effects
      this.particleContainer = cardRenderer.CreateParticleContainer();
      this.sprite.addChild(this.particleContainer);
      this.particleContainer.scale.x = this.particleContainer.scale.y =
        1.0 / scale; //undo sprite scaling for particles

      // move the counter to the given position
      this.sprite.anchor.set(0.5, 0.5);

      this.richText = new PIXI.Text(this.address[this.key], style);
      this.richText.anchor.set(0.5, 0.5);
      this.app.layers.ui.addChild(this.richText);

      //set scale (baseScale is kept so a change can briefly pop the number)
      this.baseScale = scale;
      this.pop = 0;
      this.sprite.scale.x =
        this.richText.scale.x =
        this.sprite.scale.y =
        this.richText.scale.y =
          scale;

      //apply click callback if provided
      if (typeof clickCallback !== "undefined") {
        this.sprite.interactive = true;
        this.sprite.on("pointerup", clickCallback);
        this.sprite.pointerover = function (mouseData) {
          this.hover = true;
        };
        this.sprite.pointerout = function (mouseData) {
          this.hover = false;
        };
        //some extras to support touch
        this.sprite.on("pointerdown", this.sprite.pointerover);
        this.sprite.on("pointerupoutside", this.sprite.pointerout);
      }

      //add a glow (even if not used right away - might be used later)
      this.glowSprite = new PIXI.Sprite(cardRenderer.counterGlow);
      this.app.layers.zones.addChild(this.glowSprite); //under the cards, as it always drew
      //set scale and anchor
      this.glowSprite.scale.x = this.glowSprite.scale.y = 0.5;
      this.glowSprite.anchor.set(0.5, 0.5);
      this.glowSprite.visible = false;

      //per-frame step (animate the number, glow), run by Renderer.TickCounters
      this.glowEpoch = -1;
      this.Tick = function (delta) {
		if (!this.sprite.anchor) return; //anchor has been destroyed, stop updating
		  
        //the glow follows game state, so it's only recomputed when that changes
        //(a new glow epoch) or the pointer moves on or off the counter
        if (typeof this.glowSprite !== "undefined" && (this.glowEpoch !== cardRenderer.stateEpoch || this.glowHover !== this.sprite.hover)) {
          this.glowEpoch = cardRenderer.stateEpoch;
          this.glowHover = this.sprite.hover;
          //offset to account for the drop shadow
          if (viewingPlayer == runner) {
            this.glowSprite.x = this.sprite.x + 1;
            this.glowSprite.y = this.sprite.y + 1;
          } else {
            this.glowSprite.x = this.sprite.x - 2;
            this.glowSprite.y = this.sprite.y - 1;
          }
          var availability = GetAvailability(this);
          if (availability > 0) {
            this.glowSprite.visible = true;
            if (this.sprite.hover)
              this.glowSprite.tint = BoardPalette.select;
            //purple
            else this.glowSprite.tint = BoardPalette.available; //white
          } else if (availability == -2) {
            //not interactive, just to highlight something
            this.glowSprite.visible = true;
            this.glowSprite.tint = BoardPalette.danger; //red
          } else this.glowSprite.visible = false;
        }
        //animate changes
        if (this.animateCountdown <= 0.0) {
          if (this.incrementers.length > 0) {
            var oldValue = 1 * this.richText.text;
            var newValue = this.incrementers.shift();
            if (newValue > oldValue)
              cardRenderer.ParticleEffect(
                this.particleContainer,
                particleSystems.addcredit
              );
            else if (newValue < oldValue)
              cardRenderer.ParticleEffect(
                this.particleContainer,
                particleSystems.removecredit
              );
            this.richText.text = this.prefix + newValue + this.postfix;
            this.animateCountdown = 6; //time before next animate (dunno what units this is in? maybe ms but seems a bit slow if so?)
            this.pop = 1;
            if (this.key == "creditPool" && newValue > oldValue) PlayFeedback("credit"); //an event on the bus (mobile/events.js)
          }
        } else this.animateCountdown -= delta;
        //pop: scale up on change, then ease back (easeOutBack-ish)
        if (this.pop > 0) {
          this.pop = Math.max(0, this.pop - delta * 0.07);
          var t = this.pop;
          var bump = 1 + 0.38 * t * t;
          this.richText.scale.x = this.richText.scale.y = this.baseScale * bump;
          this.sprite.scale.x = this.sprite.scale.y = this.baseScale * (1 + 0.16 * t * t);
        }
      };
    }

    Update() {
      if (this.hideWhenZero && !this.address[this.key]) {
        this.sprite.visible = false;
        this.richText.visible = false;
      } else {
        this.sprite.visible = true;
        this.richText.visible = true;
        var targetValue = this.address[this.key];
        //add incrementers to animate increase/decrease
        while (this.storedValue < targetValue) {
          this.storedValue++;
          this.incrementers.push(this.storedValue);
        }
        while (this.storedValue > targetValue) {
          this.storedValue--;
          this.incrementers.push(this.storedValue);
        }
      }
    }

    SetPosition(x, y) {
      this.sprite.x = x;
      this.sprite.y = y;
      this.richText.x = x;
      this.richText.y = y;
    }
  },

  Card: class {
    //assumes back and glow textures were already loaded e.g. through PIXI.loaders.Loader
    constructor(
      app,
      card,
      front,
      back,
      glow,
      strengthInfo = { texture: null, num: 0, ice: false, cost: null },
      strengthTextStyle,
	  typeTextStyle
    ) {
      this.app = app;
      this.card = card; //the actual game card
      this.frontTexture = front;
      cardRenderer.loadingTextures.push(this.frontTexture);
	  this.loresTexture = front;
	  this.hiresTexture = null;
      this.backTexture = back.back;
      this.glowTextures = glow;
      this.faceUp = false; //flipProgress will tend towards the result required by this
      this.flipProgress = -1.0; //-1 = fully face down, 0 = neither, 1 = fully face up
      this.zoomed = false;
      this.canView = false;
      this.storedRotation = 0;
      this.storedPosition = { x: 0, y: 0 };
      this.destinationPosition = { x: 0, y: 0 };
      this.destinationRotation = 0;
      this.temporaryStorage = {}; //use this to keep temporary data

      this.defaultMaskDimensions = { x: -140, y: -203, w: 280, h: 243, r: 15 };
      this.iceMaskDimensions = { x: -137, y: -203, w: 137, h: 400, r: 15 };
      var dMD = this.defaultMaskDimensions;

      //sprite (main image)
      this.sprite = new PIXI.Sprite(this.backTexture);
      this.sprite.card = this;
      this.app.layers.cards.addChild(this.sprite);
      this.sprite.scale.x = this.sprite.scale.y = 0.5;
      this.sprite.anchor.set(0.5, 0.5);
      this.sprite.interactive = true; //for hover and click
      this.sprite.buttonMode = false; //this button mode will mean the hand cursor appears
      this.defaultMask = new PIXI.Graphics()
        .beginFill(0xffffff)
        .drawRoundedRect(dMD.x, dMD.y, dMD.w, dMD.h, dMD.r)
        .endFill();
      this.defaultMask.visible = false;
      this.sprite.addChild(this.defaultMask);
	  
      //dummy for mouse checks when zoomed (added to/removed from stage as needed)
      this.dummy = new PIXI.Sprite(this.frontTexture);
      this.dummy.card = this;
      this.dummy.interactive = true; //but will only be visible on the stage when zoomed
      this.dummy.scale.x = this.dummy.scale.y = 0.5;
      this.dummy.anchor.set(0.5, 0.5);
      this.dummy.alpha = 0.001;
      this.dummyDefaultMask = new PIXI.Graphics()
        .beginFill(0xffffff)
        .drawRoundedRect(dMD.x, dMD.y, dMD.w, dMD.h, dMD.r)
        .endFill();
      this.dummyDefaultMask.visible = false;
      this.dummy.addChild(this.dummyDefaultMask);

      //hit area doesn't automatically change with mask, we need to do it manually
      var bounds = this.sprite.getLocalBounds(); //uncropped shape
      this.unmaskedDimensions = {
        x: bounds.x,
        y: bounds.y,
        w: bounds.width,
        h: bounds.height,
        r: 5,
      };
      var uMD = this.unmaskedDimensions;
      //the ticker switches between these two (reshaping the cropped one in
      //place) instead of allocating a rectangle every frame
      this.fullHitArea = new PIXI.RoundedRectangle(uMD.x, uMD.y, uMD.w, uMD.h, uMD.r);
      this.croppedHitArea = new PIXI.RoundedRectangle(uMD.x, uMD.y, uMD.w, uMD.h, uMD.r);
      this.sprite.hitArea = this.fullHitArea;
      // Full-size rounded masks for zoomed/uncropped cards
      this.fullMask = new PIXI.Graphics()
        .beginFill(0xffffff)
        .drawRoundedRect(uMD.x, uMD.y, uMD.w, uMD.h, 15)
        .endFill();
      this.fullMask.visible = false;
      this.sprite.addChild(this.fullMask);
      this.dummyFullMask = new PIXI.Graphics()
        .beginFill(0xffffff)
        .drawRoundedRect(uMD.x, uMD.y, uMD.w, uMD.h, 15)
        .endFill();
      this.dummyFullMask.visible = false;
      this.dummy.addChild(this.dummyFullMask);

	  //text for type/subtype (currently assumes ice only)
	  this.typeText = new PIXI.Text("", typeTextStyle);
	  this.typeText.anchor.set(1,0.5);
      this.sprite.addChild(this.typeText);
	  this.typeText.rotation = 1.5*Math.PI;

      //icon to show if known even though facedown:
      this.knownSprite = new PIXI.Sprite(back.known);
      this.sprite.addChild(this.knownSprite);
      this.knownSprite.scale.x = this.knownSprite.scale.y = 2.0;

      //icon and text for strength, if relevant:
      this.strengthSprite = null;
      this.strengthText = null;
      if (strengthInfo.texture != null) {
        this.strengthSprite = new PIXI.Sprite(strengthInfo.texture);
        this.strengthText = new PIXI.Text(strengthInfo.num, strengthTextStyle);
        this.strengthText.text = strengthInfo.num;
        this.sprite.addChild(this.strengthSprite);
        this.strengthSprite.addChild(this.strengthText);
        this.strengthSprite.anchor.set(0.5, 0.5);
        this.strengthText.anchor.set(0.5, 0.5);
        if (strengthInfo.ice) {
          //i.e. card is ice (not icebreaker)
          var iMD = this.iceMaskDimensions;

          this.iceMask = new PIXI.Graphics()
            .beginFill(0xffffff)
            .drawRoundedRect(iMD.x, iMD.y, iMD.w, iMD.h, iMD.r)
            .endFill();
          this.iceMask.visible = false;
          this.sprite.addChild(this.iceMask);

          this.dummyIceMask = new PIXI.Graphics()
            .beginFill(0xffffff)
            .drawRoundedRect(iMD.x, iMD.y, iMD.w, iMD.h, iMD.r)
            .endFill();
          this.dummyIceMask.visible = false;
          this.dummy.addChild(this.dummyIceMask);

          this.strengthSprite.rotation = 270 * (Math.PI / 180);
          //set up subroutine broken visualisations
          this.brokenSprites = [];
          for (var i = 0; i < this.card.subroutines.length; i++) {
            var brokenSprite = new PIXI.Sprite(strengthInfo.brokenTexture);
            this.sprite.addChild(brokenSprite);
            brokenSprite.anchor.set(0.5, 0.5);
            brokenSprite.x = 10; //centre in correct area of card
            this.brokenSprites.push(brokenSprite);
            brokenSprite.visible = false;
          }
        }
        this.particleContainer = cardRenderer.CreateParticleContainer();
        this.strengthSprite.addChild(this.particleContainer);
        this.particleContainer.scale.x = this.particleContainer.scale.y = 2.0; //undo sprite scaling for particles
        this.storedStrength = strengthInfo.num; //known value, even if not up to date in visual display yet due to animation time
        this.targetStrength = strengthInfo.num; //actual value, ahead of animation
        this.strengthIncrementers = []; //for animation
        this.strengthAnimateCountdown = 0.0;
        this.TickStrength = function (delta, stateChanged) {
          if (stateChanged) this.targetStrength = Strength(this.card);
          //add incrementers to animate increase/decrease
          while (this.storedStrength < this.targetStrength) {
            this.storedStrength++;
            this.strengthIncrementers.push(this.storedStrength);
          }
          while (this.storedStrength > this.targetStrength) {
            this.storedStrength--;
            this.strengthIncrementers.push(this.storedStrength);
          }
          //animate the incrementers
          if (this.strengthAnimateCountdown <= 0.0) {
            if (this.strengthIncrementers.length > 0) {
              var oldValue = 1 * this.strengthText.text;
              var newValue = this.strengthIncrementers.shift();
              if (newValue > oldValue)
                cardRenderer.ParticleEffect(
                  this.particleContainer,
                  particleSystems.strengthup
                );
              else if (newValue < oldValue)
                cardRenderer.ParticleEffect(
                  this.particleContainer,
                  particleSystems.strengthdown
                );
              this.strengthText.text = newValue;
              this.strengthAnimateCountdown = 6; //time before next animate (dunno what units this is in? maybe ms but seems a bit slow if so?)
            }
          } else this.strengthAnimateCountdown -= delta;
        };
      }
      //icon and text for cost, if relevant
      this.costSprite = null;
      this.costText = null;
      if (strengthInfo.cost != null) {
        this.printedCost = 0;
        if (typeof this.card.rezCost !== "undefined")
          this.printedCost = this.card.rezCost;
        else if (typeof this.card.playCost !== "undefined")
          this.printedCost = this.card.playCost;
        else if (typeof this.card.installCost !== "undefined")
          this.printedCost = this.card.installCost;

        this.costSprite = new PIXI.Sprite(strengthInfo.cost);
        this.costText = new PIXI.Text(strengthInfo.num, strengthTextStyle);
        this.costText.text = this.printedCost;
        this.sprite.addChild(this.costSprite);
        this.costSprite.addChild(this.costText);
        this.costSprite.anchor.set(0.5, 0.5);
        this.costText.anchor.set(0.5, 0.5);
        this.costParticleContainer = cardRenderer.CreateParticleContainer();
        this.costSprite.addChild(this.costParticleContainer);
        this.costParticleContainer.scale.x =
          this.costParticleContainer.scale.y = 2.0; //undo sprite scaling for particles
        this.storedCost = this.printedCost; //known value, even if not up to date in visual display yet due to animation time
        this.targetCost = this.printedCost; //actual value, ahead of animation
        this.costIncrementers = []; //for animation
        this.costAnimateCountdown = 0.0;
        this.TickCost = function (delta, stateChanged) {
          if (stateChanged) {
            this.targetCost = this.printedCost;
            if (typeof this.card.rezCost !== "undefined")
              this.targetCost = RezCost(this.card);
            else if (typeof this.card.playCost !== 'undefined')
              this.targetCost = PlayCost(this.card);
            else if (typeof this.card.installCost !== "undefined")
              this.targetCost = InstallCost(this.card);
          }
          //add incrementers to animate increase/decrease
          while (this.storedCost < this.targetCost) {
            this.storedCost++;
            this.costIncrementers.push(this.storedCost);
          }
          while (this.storedCost > this.targetCost) {
            this.storedCost--;
            this.costIncrementers.push(this.storedCost);
          }
          //animate the incrementers
          if (this.costAnimateCountdown <= 0.0) {
            if (this.costIncrementers.length > 0) {
              var oldValue = 1 * this.costText.text;
              var newValue = this.costIncrementers.shift();
              if (newValue > oldValue)
                cardRenderer.ParticleEffect(
                  this.costParticleContainer,
                  particleSystems.costup
                );
              else if (newValue < oldValue)
                cardRenderer.ParticleEffect(
                  this.costParticleContainer,
                  particleSystems.costdown
                );
              this.costText.text = newValue;
              this.costAnimateCountdown = 6; //time before next animate (dunno what units this is in? maybe ms but seems a bit slow if so?)
            }
          } else this.costAnimateCountdown -= delta;
        };
      }
      //icon and text for trash cost, if relevant
      this.trashCostSprite = null;
      this.trashCostText = null;
      if (strengthInfo.trashCost != null) {
        this.printedTrashCost = 0;
        if (typeof this.card.trashCost !== "undefined")
          this.printedTrashCost = this.card.trashCost;

        this.trashCostSprite = new PIXI.Sprite(strengthInfo.trashCost);
        this.trashCostText = new PIXI.Text(this.printedTrashCost, strengthTextStyle);
        this.trashCostText.text = this.printedTrashCost;
        this.sprite.addChild(this.trashCostSprite);
        this.trashCostSprite.addChild(this.trashCostText);
        this.trashCostSprite.anchor.set(0.5, 0.5);
        this.trashCostText.anchor.set(0.5, 0.5);
        this.trashCostParticleContainer = cardRenderer.CreateParticleContainer();
        this.trashCostSprite.addChild(this.trashCostParticleContainer);
        this.trashCostParticleContainer.scale.x =
          this.trashCostParticleContainer.scale.y = 2.0; //undo sprite scaling for particles
        this.storedTrashCost = this.printedTrashCost; //known value, even if not up to date in visual display yet due to animation time
        this.targetTrashCost = this.printedTrashCost; //actual value, ahead of animation
        this.trashCostIncrementers = []; //for animation
        this.trashCostAnimateCountdown = 0.0;
        this.TickTrashCost = function (delta, stateChanged) {
          if (stateChanged) {
            this.targetTrashCost = this.printedTrashCost;
            if (typeof this.card.trashCost !== "undefined")
              this.targetTrashCost = TrashCost(this.card);
          }
          //add incrementers to animate increase/decrease
          while (this.storedTrashCost < this.targetTrashCost) {
            this.storedTrashCost++;
            this.trashCostIncrementers.push(this.storedTrashCost);
          }
          while (this.storedTrashCost > this.targetTrashCost) {
            this.storedTrashCost--;
            this.trashCostIncrementers.push(this.storedTrashCost);
          }
          //animate the incrementers
          if (this.trashCostAnimateCountdown <= 0.0) {
            if (this.trashCostIncrementers.length > 0) {
              var oldValue = 1 * this.trashCostText.text;
              var newValue = this.trashCostIncrementers.shift();
              if (newValue > oldValue)
                cardRenderer.ParticleEffect(
                  this.trashCostParticleContainer,
                  particleSystems.costup
                );
              else if (newValue < oldValue)
                cardRenderer.ParticleEffect(
                  this.trashCostParticleContainer,
                  particleSystems.costdown
                );
              this.trashCostText.text = newValue;
              this.trashCostAnimateCountdown = 6; //time before next animate
            }
          } else this.trashCostAnimateCountdown -= delta;
        };
      }
      this.glowSprite = new PIXI.Sprite(this.glowTextures.zoomed);
      this.sprite.glow = this.glowSprite; //for reference in interactive callbacks
      this.app.layers.cards.addChild(this.glowSprite);
      this.glowSprite.scale.x = this.glowSprite.scale.y = 0.5;
      this.glowSprite.anchor.set(0.5, 0.5);
      this.glowSprite.visible = false;

      //Tile form (docs/design.md §6 Board): the layout sets this.form for a card shown as a tile, ice strip or pile
      //on the board, or a full card at a given width; null is a full card at sprite scale 0.5. See ApplyTile.
      this.form = null;
      this.tileActive = false; //this frame draws the tile
      this.tileKey = "";
      this.tileFront = null; //this card's painted tile (see Board.DrawTile)
      this.tileBack = null; //the shared back for its size, or its own canvas when the back carries a count
      this.tileCanvas = null;
      this.tileTexture = null;
      this.tileForm = null;
      this.bake = { stale: true }; //what the tile canvas last showed (see ApplyTile)
      this.tileHitArea = new PIXI.Rectangle(0, 0, 1, 1);

      this.hover = false;
      this.availability = 0;
      this.UpdateGlow = function () {
		this.glowSprite.alpha=1;
        this.glowSprite.visible = false;
        this.glowSprite.scale = this.sprite.scale;
        this.availability = GetAvailability(this);
        if (this.availability == -3) {
          //accessing
          this.glowSprite.visible = true;
          this.glowSprite.tint = BoardPalette.progress; //blue
        } else if (this.availability > 0) {
          this.glowSprite.visible = true;
          if (this.availability == 3) {
            //special case - toggled as selection
            //if (this.hover) this.glowSprite.tint = parseInt("FFFFFF",16); //white
            this.glowSprite.tint = BoardPalette.select; //purple
          } else if (this.hover) {
            if (!this.sprite.dragging) {
              if (this.availability == 2)
                this.glowSprite.tint = BoardPalette.warn;
              //yellow (to indicate it won't immediately activate)
              else this.glowSprite.tint = BoardPalette.select; //purple
            } else if (pixi_playThreshold(this)) {
              //there were some special red cases but they are now all purple for consistency (purple means "this will happen when you release")
              //if (executingCommand=="trash") this.glowSprite.tint = parseInt("FF0000",16); //special case: dragging to trash (e.g. before install), red
              //else if (executingCommand=="discard") this.glowSprite.tint = parseInt("FF0000",16); //special case: dragging to discard, red
              //else
              this.glowSprite.tint = BoardPalette.select; //purple
            } else this.glowSprite.visible = false; //don't glow while dragging if nothing will happen
          } else {
            //if a card is being dragged from hand, don't glow unless some important reason to
            var hand = PlayerHand(activePlayer);
            if (pixi_draggingData !== null) this.glowSprite.visible = false;
            else this.glowSprite.tint = BoardPalette.available; //white
          }
        } else if (currentPhase && currentPhase.context == this.card) {
			//indicate that an ability on this card is activating
			this.glowSprite.alpha=0.4;
			this.glowSprite.visible = true;
			this.glowSprite.tint = BoardPalette.select; //purple
		} else {
          if (pixi_draggingData !== null || OptionsAreOnlyUniqueServers()) {
            //i.e. something is being dragged or a server selection is being made
            var server = null;
            this.glowSprite.visible = false;
            if (this.card == corp.identityCard) server = corp.HQ;
            if (corp.RnD.cards.length > 0) {
              if (this.card == corp.RnD.cards[0]) server = corp.RnD;
            }
            if (corp.archives.cards.length > 0) {
              if (this.card == corp.archives.cards[0]) server = corp.archives;
            }
            if (server == null) server = GetServer(this.card);
            var validServer = false;
            if (server !== null) {
              validServer = ServerIsValidOption(server);
              if (currentPhase.targetServerCardsOnly) {
                if (typeof server.cards !== "undefined") {
                  if (!server.cards.includes(this.card)) validServer = false;
                } else validServer = false; //only targeting .cards therefore ignore remotes
              }
            }
            if (validServer) {
              this.glowSprite.visible = true;
              this.glowSprite.tint = BoardPalette.available; //white
              if (MouseIsOverServer(server)) {
                if (pixi_playThreshold(pixi_draggingCard))
                  this.glowSprite.tint = BoardPalette.select; //purple
              }
            } //not a server? maybe a potential host
            else {
              if (CardIsValidHostOption(this.card)) {
                this.glowSprite.visible = true;
                this.glowSprite.tint = BoardPalette.available; //white
                //if play threshold is met, this may be the chosen host
                if (
                  pixi_playThreshold(pixi_draggingCard) &&
                  this.isClosestHost
                ) {
                  this.glowSprite.tint = BoardPalette.select; //purple
                }
              }
            }
          }
        }
      };
      var computeGlow = this.UpdateGlow;
      this.UpdateGlow = function () {
        computeGlow.call(this);
        this.glowLit = this.glowSprite.visible;
      };
      // events for drag and drop
      this.sprite
        .on("pointerdown", pixi_onDragStart)
        .on("pointerup", pixi_onDragEnd)
        .on("pointerupoutside", pixi_onDragEnd)
        .on("pointermove", pixi_onDragMove);
      this.sprite.pointerover = function (event) {
        //prevent a glitch at first hover
        if (
          this.card.storedPosition.x == 0 &&
          this.card.storedPosition.y == 0
        ) {
          this.card.storedPosition.x = this.x;
          this.card.storedPosition.y = this.y;
        }
        if (pixi_draggingCard && pixi_draggingCard != this.card) return; //if card trails behind mouse by a frame, prevent weirdness
        if (!this.card.zoomed) {
          if (event.data.pointerType !== "touch") {
            //touch (left-click is "mouse")
            this.card.ToggleZoom();
          }
        }
        this.card.hover = true;
        this.card.UpdateGlow();
        this.buttonMode = this.card.availability > 0;
		//currently just using tooltip for single-click actions e.g. rez
		if (this.card.availability == 1) {
		  //set title to commands with this card
		  var distinctCommands = [];
		  var cardToCheck = this.card.card;
		  validOptions.forEach(function(item){
			if (typeof item.card != 'undefined') {
			  if (item.card == cardToCheck) {
				if (typeof item.command != 'undefined') {
				  var cmd = item.command;
				  cmd = cmd.charAt(0).toUpperCase() + cmd.slice(1);
				  if (!distinctCommands.includes(cmd)) distinctCommands.push(cmd);
				}
			  }
			}
		  });
		  $('#contentcontainer canvas').prop('title',distinctCommands.join(' or '));
		}
      };
      this.sprite.pointerout = function (event) {
        if (pixi_draggingCard == this.card) return; //if card trails behind mouse by a frame, prevent weirdness
        if (this.card.zoomed) {
          this.card.ToggleZoom();
          //restore its position and rotation (it may have been moved for zoom by touch code)
          this.card.sprite.x = this.card.storedPosition.x;
          this.card.sprite.y = this.card.storedPosition.y;
          this.card.sprite.rotation = this.card.storedRotation;
        }
        this.card.hover = false;
        this.card.UpdateGlow();
		$('#contentcontainer canvas').prop('title','');
      };
      //some extras to support touch
      this.sprite.on("pointerdown", this.sprite.pointerover);
      this.sprite.on("pointerupoutside", this.sprite.pointerout);

      //this.sprite.on('pointerdown', this.OnClick);
      this.sprite.on("pointerup", function (event) {
        //note this is all in the context of sprite
        if (event.data.pointerType == "touch") {
          //touch (left-click is "mouse")
          //for touch, 'pointerup' moves cursor off card
          if (pixi_holdTimeout == 0) {
            this.pointerout(event);
            return;
          }
        }
        this.card.OnClick.call(this, event);
      });

      this.SetTextureToFront = function () {
        this.sprite.texture = this.tileActive ? this.tileFront : this.frontTexture;
      };
      this.SetTextureToBack = function () {
        this.sprite.texture = this.tileActive ? this.tileBack : this.backTexture;
      };

      //add a ticker for this card (Destroy removes it)
      this.minZoomLoops = 1;
      this.glowEpoch = -1;
      this.badgeEpoch = -1;
      this.dispDiff = { x: 0, y: 0, r: 0, invLength: 0 };
      //Feel (mobile/feel.js): Feel.juice writes a scale/rotation offset here, which the tick lays over the animated
      //values each frame and takes off again the next, so a wobble ends exactly where the card is; fadeMs runs the
      //120 ms fade that replaces travel under reduced motion
      this.sprite.anraJuice = { s: 0, r: 0 };
      this.juiced = { s: 0, r: 0, x: 0, y: 0 };
      this.fadeMs = 1000;
      this.tick = function (delta) {
		if (!this.sprite.anchor) return; //anchor has been destroyed, stop updating
        var juiced = this.juiced;
        if (juiced.s !== 0 || juiced.r !== 0) {
          this.sprite.scale.y /= 1 + juiced.s;
          this.sprite.rotation -= juiced.r;
          juiced.s = juiced.r = 0;
        }
        if (juiced.x !== 0 || juiced.y !== 0) {
          this.sprite.x -= juiced.x;
          this.sprite.y -= juiced.y;
          juiced.x = juiced.y = 0;
        }
        var reduced = typeof Motion !== "undefined" && Motion.level === "reduced";
        //strength and cost badges re-read the game only when its state changes
        var stateChanged = this.badgeEpoch !== cardRenderer.stateEpoch;
        this.badgeEpoch = cardRenderer.stateEpoch;
        if (this.TickStrength) this.TickStrength(delta, stateChanged);
        if (this.TickCost) this.TickCost(delta, stateChanged);
        if (this.TickTrashCost) this.TickTrashCost(delta, stateChanged);
		
        var showFace =
          (this.card === accessingCard && viewingPlayer == runner) ||
          this.faceUp ||
          (this.canView && this.zoomed);
        //use correct mask
        var maskOffset = MASK_OFFSET_TOP; //by default, view begins from top left of card
        this.sprite.anchor.set(0.5, 0.293);
        var maskToUse = this.defaultMask;
        var dummyMaskToUse = this.dummyDefaultMask;
        var hitDimensionsToUse = this.defaultMaskDimensions;
        var isEncounter = false;
        this.sprite.interactive = true;
        if (GetMostRelevantIce() == this.card) {
          if (CheckEncounter()) isEncounter = true;
          //no interaction if choosing subroutines, and enforce zoom
          if (OptionsAreOnlyUniqueSubroutines()) {
            this.sprite.interactive = false;
			if (!this.zoomed) {
				pixi_subroutineDelay = -1; //we are still choosing subroutines
				this.ToggleZoom();
			}
		  }
        }
        //apply visual rules for when card is cropped
        var forceCropped =
          this.availability < 1 &&
          this == pixi_holdCard &&
          !pixi_holdZoom &&
          !(
            OptionsAreOnlyUniqueSubroutines() &&
            this.card === GetMostRelevantIce()
          );
        var useCropped =
          (forceCropped || !this.zoomed) &&
          !isEncounter &&
          pixi_draggingCard !== this &&
		  !PlayerHand(viewingPlayer).includes(this.card) &&
		  !(this.form && this.form.whole); //a played card shows whole while it resolves (portrait.js)
        this.tileActive = false;
        if (useCropped && this.form && this.form.kind !== "card") {
          this.ApplyTile(showFace, stateChanged);
        } else if (useCropped) {
          if (this.costSprite != null) {
            if (showFace && 1 * this.costText.text != this.printedCost) {
              this.costSprite.visible = true;
              if (this.card.player == runner) {
                this.costSprite.x = -109;
                this.costSprite.y = -87;
              } else {
                if (CheckInstalled(this.card)) {
                  this.costSprite.x = -45;
                  this.costSprite.y = -178;
                } else {
                  this.costSprite.x = -119;
                  this.costSprite.y = -94;
                }
              }
            } else this.costSprite.visible = false;
          }
          if (this.trashCostSprite != null) {
            if (showFace && 1 * this.trashCostText.text != this.printedTrashCost) {
              this.trashCostSprite.visible = true;
              if (this.card.player == runner) {
                this.trashCostSprite.x = -109;
                this.trashCostSprite.y = -60;
              } else {
                if (CheckInstalled(this.card)) {
                  this.trashCostSprite.x = 129;
                  this.trashCostSprite.y = 173;
                } else {
                  this.trashCostSprite.x = 129;
                  this.trashCostSprite.y = 173;
                }
              }
              this.trashCostText.x = 1;
              this.trashCostText.y = 0;
            } else this.trashCostSprite.visible = false;
          }
          if (this.strengthSprite != null) {
            //icebreaker
            this.strengthSprite.x = -108;
            this.strengthSprite.y = 78;
            this.strengthText.x = -7;
            this.strengthText.y = 0;
            if (viewingPlayer == runner) this.strengthText.rotation = 0;
            else this.strengthText.rotation = Math.PI;
          }
          this.glowSprite.texture = this.glowTextures.unzoomed;
          if (!showFace) {
            maskOffset = MASK_OFFSET_TOP; //view centre of card
            this.sprite.anchor.set(0.5, 0.5);
          }
          if (typeof this.iceMask !== "undefined") {
            this.defaultMask.visible = false;
            this.dummyDefaultMask.visible = false;
            this.strengthSprite.x = -47;
            this.strengthSprite.y = 169;
            this.strengthText.x = -2;
            this.strengthText.y = 4;
            if (viewingPlayer == runner) this.strengthText.rotation = 0;
            else this.strengthText.rotation = Math.PI;
            if (CheckInstalled(this.card)) {
              maskToUse = this.iceMask;
              dummyMaskToUse = this.dummyIceMask;
              hitDimensionsToUse = this.iceMaskDimensions;
              this.glowSprite.texture = this.glowTextures.ice;
              if (!showFace) {
                maskOffset = MASK_OFFSET_ICE; //view centre of card rotated
                this.sprite.anchor.set(0.5, 0.5);
              } else {
                maskOffset = MASK_OFFSET_ICE;
                this.sprite.anchor.set(0.25, 0.5);
              }
            } else {
              this.iceMask.visible = false;
              this.dummyIceMask.visible = false;
            }
          }

          this.sprite.mask = maskToUse;
          maskToUse.visible = true;
          maskToUse.x = maskOffset.x;
          maskToUse.y = maskOffset.y;

          this.dummy.mask = dummyMaskToUse;
          dummyMaskToUse.visible = true;
          dummyMaskToUse.x = maskOffset.x;
          dummyMaskToUse.y = maskOffset.y;
          if (this.fullMask) this.fullMask.visible = false;
          if (this.dummyFullMask) this.dummyFullMask.visible = false;

          var hAD = hitDimensionsToUse;
          var hit = this.croppedHitArea;
          hit.x = hAD.x + maskOffset.x;
          hit.y = hAD.y + maskOffset.y;
          hit.width = hAD.w;
          hit.height = hAD.h;
          hit.radius = hAD.r;
          this.sprite.hitArea = hit;
		  
		  this.typeText.x = -55;
		  this.typeText.y = -150;
		  if (this.agendaPointsText) {
			this.agendaPointsText.x=-130;
			this.agendaPointsText.y=37;
		  }
        } //zoomed or being approached/encountered
        else {
          //correct sprite positioning
          if (this.costSprite != null) {
            if (showFace && 1 * this.costText.text != this.printedCost) {
              this.costSprite.visible = true;
              if (this.card.player == runner) {
                this.costSprite.x = -109;
                this.costSprite.y = -174;
              } else {
                this.costSprite.x = -119;
                this.costSprite.y = -184;
              }
            } else this.costSprite.visible = false;
          }
          if (this.trashCostSprite != null) {
            if (showFace && 1 * this.trashCostText.text != this.printedTrashCost) {
              this.trashCostSprite.visible = true;
              if (this.card.player == runner) {
                this.trashCostSprite.x = -109;
                this.trashCostSprite.y = -147;
              } else {
                this.trashCostSprite.x = 129;
                this.trashCostSprite.y = 173;
              }
              this.trashCostText.x = 1;
              this.trashCostText.y = 0;
            } else this.trashCostSprite.visible = false;
          }
          if (this.strengthSprite != null) {
            //ice or icebreaker
            if (typeof this.iceMask !== "undefined") {
              this.iceMask.visible = false;
              this.dummyIceMask.visible = false;
              if (GetApproachEncounterIce() == this.card) {
                //being approached/encountered (or moving on from)
                this.strengthSprite.x = -129;
                this.strengthSprite.y = 182;
                this.strengthText.x = -4;
                this.strengthText.y = 2;
                if (viewingPlayer == runner) this.strengthText.rotation = 0;
                else this.strengthText.rotation = Math.PI;
              } //zoomed
              else {
                this.strengthSprite.x = -129;
                this.strengthSprite.y = 182;
                this.strengthText.x = -4;
                this.strengthText.y = 0;
                this.strengthText.rotation = 0.5 * Math.PI;
              }
            } //icebreaker
            else {
              this.strengthSprite.x = -118;
              this.strengthSprite.y = 187;
              this.strengthText.x = -4;
              this.strengthText.y = 0;
              this.strengthText.rotation = 0;
            }
          }
          //update mask: apply rounded corners when zoomed/encountered
          this.sprite.mask = this.fullMask;
          this.dummy.mask = this.dummyFullMask;
          this.fullMask.visible = true;
          this.dummyFullMask.visible = true;
          this.defaultMask.visible = false;
          this.dummyDefaultMask.visible = false;
          this.sprite.hitArea = this.fullHitArea;

          this.sprite.anchor.set(0.5, 0.5);
          this.glowSprite.texture = this.glowTextures.zoomed;
		
		  this.typeText.x = -130;
		  this.typeText.y = -150;
		  if (this.agendaPointsText) {
			this.agendaPointsText.x=-131;
			this.agendaPointsText.y=-51;
		  }
        }
        //a tile draws its own badges and name; the full card's overlays come back when it is shown whole
        var fullCard = !this.tileActive;
        if (this.strengthSprite) this.strengthSprite.renderable = fullCard;
        if (this.costSprite) this.costSprite.renderable = fullCard;
        if (this.trashCostSprite) this.trashCostSprite.renderable = fullCard;
        if (this.agendaPointsText) this.agendaPointsText.renderable = fullCard;
        this.typeText.renderable = fullCard;
        //cards under the top of a pile are hidden (a dim pile would show them through); the heap is dim
        this.sprite.alpha = !this.tileActive ? 1 : this.form.hidden ? 0 : this.form.dim ? 0.5 : 1;
        //show visible effect for broken subroutines when relevant
        if (typeof this.brokenSprites !== "undefined") {
          for (var i = 0; i < this.brokenSprites.length; i++) {
            this.brokenSprites[i].visible = fullCard && this.card.subroutines[i].broken;
            this.brokenSprites[i].x = maskOffset.x + 8;
          }
        }
        //check to see if hover is trying to move off the card
        if (this.hover && this.zoomed && !this.sprite.dragging) {
          //annoyingly we need an extra loop of time here to give dummy time to catch up
          if (this.minZoomLoops < 1) {
            //do this by letting mouse through the sprite (to check with the dummy instead)
            this.sprite.interactive = false;
            //the previous implementation of mouse position didn't support touch
            //var mousePosition = this.app.renderer.plugins.interaction.mouse.global;
            var mousePosition = this.app.world.toGlobal(
              cardRenderer.MousePosition()
            );
            var isHit =
              this.app.renderer.plugins.interaction.hitTest(mousePosition);
            this.sprite.interactive = true;
            if (isHit) {
              if (isHit.card !== this) this.sprite.pointerout();
            } else this.sprite.pointerout();
          } else this.minZoomLoops--;
        } else {
          this.minZoomLoops = 1;
        }

        //now update/animate position, rotation, etc.
        var dispDiff = this.dispDiff; //reused each frame (no per-frame garbage)
        var destRot = this.destinationRotation;
        var scaleDiff = 0;
        if (
          ((this.zoomed === true && !forceCropped) ||
            this.sprite.dragging === true) &&
          (this.card.faceUp || this.canView)
        ) {
          destRot = 0;
          if (viewingPlayer == corp) {
            if (this.sprite.dragging === true && this.card.cardType == "ice")
              destRot = Math.PI * 0.5;
            else destRot = Math.PI;
          }
        }
		if (this.forceIceRotation) destRot = Math.PI * 0.5;
        if (this.zoomed === true) {
		  if (!this.sprite.dragging) {
			  this.sprite.x = this.storedPosition.x;			  
			  this.sprite.y = this.storedPosition.y;
		  }
          dispDiff.x = this.destinationPosition.x - this.storedPosition.x;
          dispDiff.y = this.destinationPosition.y - this.storedPosition.y;
        } else {
          dispDiff.x = this.destinationPosition.x - this.sprite.x;
          dispDiff.y = this.destinationPosition.y - this.sprite.y;
        }
        //travel (#9): each new destination starts a time-based, emphasized-decelerate path from wherever the card is
        //now, so a card never jumps; MoveCardTriggers tags a move (draw arcs, install lifts, discard tumbles) and its
        //place in a multi-card stagger. Under reduced motion the card lands at once and fades in.
        var sqDist = dispDiff.x * dispDiff.x + dispDiff.y * dispDiff.y;
        var travelObj = this.zoomed === true || this.sprite.dragging === true ? this.storedPosition : this.sprite;
        var travelMode = travelObj === this.sprite ? 1 : 2;
        var destX = this.destinationPosition.x;
        var destY = this.destinationPosition.y;
        //trips run on the travel clock, which a hitch (texture loading at the opening deal, a GC pause) holds back
        //rather than letting cards skip to the end
        var now = CardRenderer.clock;
        var tw = this.travel;
        this.travelP = 1;
        if (reduced && this.sprite.dragging !== true) {
          if (sqDist > 64 && this.sprite.visible) this.fadeMs = 0;
          travelObj.x = destX;
          travelObj.y = destY;
          this.sprite.rotation = destRot;
          this.travel = null;
          this.travelTag = null;
        } else {
          if (!tw || Math.abs(tw.tx - destX) > 0.5 || Math.abs(tw.ty - destY) > 0.5 || Math.abs(tw.tr - destRot) > 0.001 || tw.mode !== travelMode) {
            var dr = destRot - this.sprite.rotation;
            while (dr > Math.PI) dr -= 2.0 * Math.PI;
            while (dr < -Math.PI) dr += 2.0 * Math.PI;
            var dist = Math.sqrt(sqDist);
            var tag = this.travelTag && now - this.travelTag.at < 1500 ? this.travelTag : null;
            this.travelTag = null;
            if (dist < 0.5 && Math.abs(dr) < 0.001) {
              this.travel = tw = null;
              travelObj.x = destX;
              travelObj.y = destY;
            } else {
              //short hops (a held card lifting) are quick; travel across the board takes 250-400 ms
              var ms = dist < 60 ? 120 + dist : 250 + Math.min(150, (dist - 60) / 5);
              var agenda = tag && tag.kind === "agenda" && typeof AgendaFx !== "undefined";
              //an agenda pauses, lifted, then flies its 500 ms arc (agendafx.js)
              var pause = agenda ? AgendaFx.HOLD : 0;
              if (agenda) ms = AgendaFx.FLY;
              //a drop flies into its slot and a refused one rubber-bands home, both in 200 ms (dragfx.js)
              if (tag && (tag.kind === "drop" || tag.kind === "snapback")) ms = 200;
              ms /= CardRenderer.TravelSpeed();
              pause /= CardRenderer.TravelSpeed();
              this.travel = tw = {
                fx: travelObj.x, fy: travelObj.y, fr: this.sprite.rotation, dr: dr,
                tx: destX, ty: destY, tr: destRot, mode: travelMode,
                t0: now + (tag ? tag.delay : 0) + pause, pause: pause, ms: ms, kind: tag ? tag.kind : null,
                arc: tag && tag.kind === "draw" ? Math.min(80, dist * 0.3) : agenda ? Math.min(140, dist * 0.35) : 0,
                tumble: tag && tag.kind === "discard" ? (Math.random() < 0.5 ? -0.2 : 0.2) : 0,
              };
            }
          }
          if (tw) {
            var tp = (now - tw.t0) / tw.ms;
            if (tp < 0) tp = 0;
            if (tp >= 1) {
              travelObj.x = tw.tx;
              travelObj.y = tw.ty;
              this.sprite.rotation = tw.tr;
              this.travel = null;
              if (tw.kind === "drop" && typeof Feel !== "undefined") Feel.juice(this.sprite, 0.2, 0, "action", 280);
            } else {
              var te = 1 - Math.pow(1 - tp, 4); //emphasized decelerate: leaves briskly, settles without overshoot
              if (tw.kind === "agenda") te = tp < 0.5 ? 4 * tp * tp * tp : 1 - Math.pow(-2 * tp + 2, 3) / 2; //a flight: eases out and in
              else if (tw.kind === "snapback") te = 1 + 2.70158 * Math.pow(tp - 1, 3) + 1.70158 * Math.pow(tp - 1, 2); //overshoots home
              var bump = Math.sin(Math.PI * tp);
              travelObj.x = tw.fx + (tw.tx - tw.fx) * te;
              //a draw arcs up the screen (the world is turned round in corp view)
              travelObj.y = tw.fy + (tw.ty - tw.fy) * te + (cardRenderer.world.rotation > 1 ? 1 : -1) * tw.arc * bump;
              this.sprite.rotation = tw.fr + tw.dr * te + tw.tumble * bump;
              this.travelP = tp;
            }
          }
        }
        this.travelKind = tw ? tw.kind : null;
        //an agenda lifts to 1.15 while it holds, and comes back to size as it flies
        this.agendaLift = 0;
        if (tw && tw.kind === "agenda") {
          var held = tw.pause > 0 ? Math.min(1, (now - (tw.t0 - tw.pause)) / tw.pause) : 1;
          this.agendaLift = 0.15 * (now < tw.t0 ? Math.max(0, held) : 1 - this.travelP);
        }
        this.glowSprite.rotation = this.sprite.rotation;
        //the glow follows game state, so it's recomputed only when that changes
        //(a new glow epoch), on hover (the pointer handlers call UpdateGlow)
        //and every frame while a card is dragged (it tracks the drop target)
        if (this.glowEpoch !== cardRenderer.stateEpoch || pixi_draggingData !== null) {
          this.glowEpoch = cardRenderer.stateEpoch;
          this.UpdateGlow();
        }

        //flips take 200 ms (design.md §7); a drawn card turns over at the top of its arc
        var flipStep = reduced ? 2 : cardRenderer.app.ticker.elapsedMS / 100;
        if (this.travelKind === "draw" && this.travelP < 0.45) flipStep = 0;
        if (showFace && this.flipProgress < 1.0) {
          //flipping face up
          this.flipProgress += flipStep;
          if (this.flipProgress > 0.0) this.SetTextureToFront();
        } else if (!showFace && this.flipProgress > -1.0) {
          //flipping face down
          this.flipProgress -= flipStep;
          if (this.flipProgress < 0.0) this.SetTextureToBack();
        } //in desired state already
        else {
          if (showFace) {
            this.flipProgress = 1.0;
            this.SetTextureToFront();
          } else {
            this.flipProgress = -1.0;
            this.SetTextureToBack();
          }
        }
        //show 'known' icon if relevant
        //for your own cards, show the ones the opponent can look at (except when face up in which case it's unnecessary)
        //for opponent's cards, show the ones you can look at (except when face up in which case it's unnecessary)
        var showKnownSprite = false;
        if (!IsFaceUp(this.card)) {
          var otherPlayer = corp;
          if (this.card.player == corp) otherPlayer = runner;
          if (this.card.player == viewingPlayer) {
            if (!this.zoomed)
              showKnownSprite = PlayerCanLook(otherPlayer, this.card);
            else showKnownSprite = false;
          } else if (this.canView && this.flipProgress < 0.0) {
            // only need to show icon if we can't see the front
            showKnownSprite = true;
          }
        }
        this.knownSprite.visible = showKnownSprite;
		this.knownSprite.rotation = -this.sprite.rotation;
        //this.knownSprite.anchor.set(-1.3,2);
        this.knownSprite.anchor.set(-0.35, 1.2);
	    if (Math.round(Math.abs(2*this.knownSprite.rotation/Math.PI)) == 1) this.knownSprite.anchor.set(-1, 0.6);
        //change scale as required
        var scalingratio = this.BaseScale();
        if (this.zoomed && (this.faceUp || this.canView)) {
          scalingratio = fieldZoom;
		  //load high-res version, if not already loaded/loading
		  // Determine whether to use hi-res images: LocalStorage setting overrides gauntletConfig
		  var useHiRes = false;
		  try {
			var savedJson = localStorage.getItem('chiriboga-settings');
			if (savedJson) {
				var savedSettings = JSON.parse(savedJson);
				if (savedSettings && typeof savedSettings.enableHiRes === 'boolean') {
					useHiRes = savedSettings.enableHiRes;
				} else if (typeof gauntletConfig !== 'undefined' && typeof gauntletConfig.enableHiRes === 'boolean') {
					useHiRes = gauntletConfig.enableHiRes;
				}
			} else if (typeof gauntletConfig !== 'undefined' && typeof gauntletConfig.enableHiRes === 'boolean') {
				useHiRes = gauntletConfig.enableHiRes;
			}
		  } catch (e) { /* ignore JSON parse/localStorage errors */ }

		  if (useHiRes) {
			if (this.hiresTexture) {
				this.frontTexture = this.hiresTexture;
			}
			else {
				const imgaddr = "images/hires/"+ChangeImageFileToJPG(this.card.imageFile);
				if (!this.app.loadingHiresTextures) {
					this.app.loadingHiresTextures = {};
					this.app.loadedHiresTextures = {};
				}
				if (!this.app.loadingHiresTextures[imgaddr]) {
					this.app.loadingHiresTextures[imgaddr] = PIXI.BaseTexture.from(imgaddr);
					this.app.loadingHiresTextures[imgaddr].resolution = 2;
					this.app.loadingHiresTextures[imgaddr].once('loaded', () => {
						this.app.loadedHiresTextures[imgaddr] = new PIXI.Texture(this.app.loadingHiresTextures[imgaddr]);
					});
				}
				if (this.app.loadedHiresTextures[imgaddr]) {
					this.hiresTexture = this.app.loadedHiresTextures[imgaddr];
					this.frontTexture = this.hiresTexture;
				}
			}
		  }
		  else {
			// configured to disable hires; use low-res image
			this.frontTexture = this.loresTexture;
		  }
		}
		else {
			this.frontTexture = this.loresTexture;
		}
		//update subroutine positions, if relevant (this needs to be done because we could switch dynamically between low and high res)
		if (strengthInfo.ice) {
	      for (var i = 0; i < this.card.subroutines.length; i++) {
		    if (typeof this.card.subroutines[i].visual !== "undefined") {
			  let sub_y = -209 + this.card.subroutines[i].visual.y; //-209 is half card height
			  if (this.frontTexture == this.hiresTexture) sub_y += (4 * i) + 5; //placement slightly different on hi-res versions
			  let sub_h = this.card.subroutines[i].visual.h / 149.0; //149.0 is the height of broken.png
			  this.brokenSprites[i].y = sub_y;
			  this.brokenSprites[i].scale.y = sub_h;
			  if (cardRenderer.subroutineChoices) {
				for (var j = 0; j < cardRenderer.subroutineChoices.length; j++) {
					if (cardRenderer.subroutineChoices[j].subroutine == this.card.subroutines[i]) {
                      cardRenderer.subroutineChoices[j].y = sub_y;
                      cardRenderer.subroutineChoices[j].scale.y = sub_h;
					}
				}
			  }
			}
		  }
	    }
        if (
          this == pixi_holdCard &&
          !pixi_holdZoom &&
          !(
            OptionsAreOnlyUniqueSubroutines() &&
            this.card === GetMostRelevantIce()
          )
        ) {
          scalingratio = this.BaseScale(); //this is different to forceCropped since it also unzooms dragging cards
          //special rules for facedown cards
          if (!this.faceUp) {
            this.flipProgress = -1.0;
            this.SetTextureToBack();
          }
		  //special rules for installed ice (to keep it sideways unless zoomed); an ice strip stays level
          if (this.card.cardType == "ice" && !this.tileActive) {
            if (CheckInstalled(this.card)) {
              this.sprite.rotation = 0.5 * Math.PI;
            }
          }
        }
        //make sure card isn't bigger than screen (assumes image dimensions 300x419)
        if ((scalingratio * 300) / fieldZoom > window.innerWidth)
          scalingratio = (fieldZoom * window.innerWidth) / 300;
        if ((scalingratio * 419) / fieldZoom > window.innerHeight)
          scalingratio = (fieldZoom * window.innerHeight) / 419;
        //animate the scale
        var scaleDiff = scalingratio - this.sprite.scale.y;
        var scalingSpeed = -0.5 * scaleDiff + 1; //creates a custom scale animation curve. Realistically this assumes -1 < x < 1
        if (reduced) scalingSpeed = scaleDiff > 0 ? 1e6 : -1e6; //snap (the clamp below lands it exactly)
        this.sprite.scale.y += scalingSpeed * delta;
        //now clamp
        if (scalingSpeed > 0) {
          if (this.sprite.scale.y > scalingratio)
            this.sprite.scale.y = scalingratio;
        } else {
          if (this.sprite.scale.y < scalingratio)
            this.sprite.scale.y = scalingratio;
        }
        this.sprite.scale.x = this.sprite.scale.y * Math.abs(this.flipProgress);

        var hideDummy = true;
        if (forceCropped) {
          //keep immovable cards where they are when unzoomed (prevents glitch when near edge of screen due to zoom realignment)
          this.sprite.x = this.destinationPosition.x;
          this.sprite.y = this.destinationPosition.y;
        } else if (this.zoomed) {
          //apply some last positionings
          //on mobile, move the card elsewhere other than your finger
          if (scalingratio > 0.5) {
            //i.e., actually zoomed
            hideDummy = false;
            if (pixi_holdZoom) {
              //i.e., on mobile
              var arbitraryExtraSpace = 100;
              if (this.storedPosition.x < cardRenderer.app.renderer.width * 0.5)
                this.sprite.x =
                  cardRenderer.app.renderer.width -
                  0.5 * this.sprite.width -
                  arbitraryExtraSpace;
              else
                this.sprite.x = 0.5 * this.sprite.width + arbitraryExtraSpace;
              this.sprite.y = 0.5 * cardRenderer.app.renderer.height;
            }
          }
          //prevent card going off the screen (except when can't see front e.g. choosing card for access in Corp hand)
		  if (showFace) {
			  if (this.sprite.x - 0.5 * this.sprite.width < 0)
				this.sprite.x = 0.5 * this.sprite.width;
			  if (
				this.sprite.x + 0.5 * this.sprite.width >
				cardRenderer.app.renderer.width
			  )
				this.sprite.x =
				  cardRenderer.app.renderer.width - 0.5 * this.sprite.width;
			  if (this.sprite.y - 0.5 * this.sprite.height < 0)
				this.sprite.y = 0.5 * this.sprite.height;
			  if (
				this.sprite.y + 0.5 * this.sprite.height >
				cardRenderer.app.renderer.height
			  )
				this.sprite.y =
				  cardRenderer.app.renderer.height - 0.5 * this.sprite.height;
		  }
        }

        //and dummy needs to be positioned correctly
        if (hideDummy) {
          this.dummy.alpha = 0.001;
        } else {
          this.dummy.alpha = 1.0;
        }
        this.dummy.x = this.storedPosition.x;
        this.dummy.y = this.storedPosition.y;
        this.dummy.rotation = this.storedRotation;

        //reduced motion's landing fade
        if (this.fadeMs < 120) {
          this.fadeMs += cardRenderer.app.ticker.elapsedMS;
          this.sprite.alpha *= Math.min(1, this.fadeMs / 120);
        }
        //a run (runfx.js): the encountered ice lifts to 1.1 over 200 ms and the rest of the corp's board eases to .6
        var runStep = reduced ? 1 : cardRenderer.app.ticker.elapsedMS / 200;
        var liftGoal = this.runLift ? 1 : 0;
        var dimGoal = this.runDim ? 1 : 0;
        this.runLiftNow = this.runLiftNow || 0;
        this.runDimNow = this.runDimNow || 0;
        if (this.runLiftNow !== liftGoal) this.runLiftNow = liftGoal > this.runLiftNow ? Math.min(liftGoal, this.runLiftNow + runStep) : Math.max(liftGoal, this.runLiftNow - runStep);
        if (this.runDimNow !== dimGoal) this.runDimNow = dimGoal > this.runDimNow ? Math.min(dimGoal, this.runDimNow + runStep) : Math.max(dimGoal, this.runDimNow - runStep);
        if (this.runDimNow > 0) this.sprite.alpha *= 1 - 0.4 * this.runDimNow;
        //juice on top of everything else, with an install's 1.03 lift-and-settle (both come off again next frame)
        var jz = this.sprite.anraJuice;
        var lift = this.travelKind === "install" && this.travelP < 1 ? 0.03 * Math.sin(Math.PI * this.travelP) : 0;
        if (this.runLiftNow > 0) lift = (1 + lift) * (1 + 0.1 * this.runLiftNow) - 1;
        if (this.agendaLift > 0) lift = (1 + lift) * (1 + this.agendaLift) - 1;
        //a press lifts, tilts and leans the card and parts its neighbours (dragfx.js)
        var dz = typeof DragFx !== "undefined" ? DragFx.Card(this, cardRenderer.app.ticker.elapsedMS) : null;
        var dragR = 0;
        if (dz) {
          if (dz.s) lift = (1 + lift) * (1 + dz.s) - 1;
          dragR = dz.r;
          if (dz.x || dz.y) {
            this.sprite.x += dz.x;
            this.sprite.y += dz.y;
            juiced.x = dz.x;
            juiced.y = dz.y;
          }
        }
        if (jz.s !== 0 || jz.r !== 0 || lift !== 0 || dragR !== 0) {
          var js = (1 + jz.s) * (1 + lift) - 1;
          this.sprite.scale.y *= 1 + js;
          this.sprite.scale.x *= 1 + js;
          this.sprite.rotation += jz.r + dragR;
          juiced.s = js;
          juiced.r = jz.r + dragR;
        }

        //scored and stolen agendas carry a foil sheen (agendafx.js)
        var inScore = this.card && (this.card.cardLocation === corp.scoreArea || this.card.cardLocation === runner.scoreArea);
        if ((inScore || this.sheen) && typeof AgendaFx !== "undefined") AgendaFx.Sheen(this, inScore);

        //glow needs to stay with card
        this.glowSprite.x = this.sprite.x;
        this.glowSprite.y = this.sprite.y;
        this.glowSprite.rotation = this.sprite.rotation;
        this.glowSprite.scale = this.sprite.scale;
        if (this.tileActive) {
          //a tile's glow sprite carries its contact shadow, and the rim when it is highlighted
          this.glowSprite.texture = this.glowLit ? this.rimLit : this.rimUnlit;
          this.glowSprite.visible = true;
          this.glowSprite.anchor.set(0.5, 0.5);
          this.glowSprite.scale.x = (Board.U / Board.RES) * Math.abs(this.flipProgress);
          this.glowSprite.scale.y = Board.U / Board.RES;
          this.glowSprite.alpha = this.sprite.alpha;
        }
      };
      app.ticker.add(this.tick, this);
    }
	
    //Sprite scale for the current form: a tile or strip is form.w spec px wide whatever its texture's size,
    //a full card at form.w spec px, otherwise the classic 0.5.
    BaseScale() {
      var f = this.form;
      if (!f) return 0.5;
      if (this.tileActive) return (f.w * Board.U) / this.sprite.texture.frame.width;
      if (f.kind === "card") return (f.w * Board.U) / 300;
      return 0.5;
    }

    //One frame of the tile path. The tile is drawn once into this card's own canvas (art crop, rounded corners,
    //name strip, stripe, badges, counters) and redrawn only when what it shows changes; the full-card masks are not
    //used. Nothing here allocates on a frame where nothing changed.
    ApplyTile(showFace, stateChanged) {
      var f = this.form;
      var bake = this.bake;
      if (f !== this.tileForm) {
        //forms are rebuilt every Render; only a different size or look needs new textures
        this.tileForm = f;
        var key = f.kind + ":" + f.w + "x" + f.h + ":" + (f.zoom || 1) + ":" + (f.top || 0) + ":" + (f.back || "") + ":" + (f.stripe ? 1 : 0);
        if (key !== this.tileKey) {
          this.tileKey = key;
          var isCorp = this.card.player == corp;
          this.tileBackShared = Board.BackTexture(isCorp, f.w, f.h, f.kind === "ice" ? "ice" : f.back || "card");
          this.rimLit = Board.RimTexture(f.w, f.h, true);
          this.rimUnlit = Board.RimTexture(f.w, f.h, false);
          bake.stale = true;
        }
      }
      this.tileActive = true;
      //piles always show their back
      var face = showFace && f.kind !== "pile";
      this.sprite.mask = null;
      this.dummy.mask = null;
      this.defaultMask.visible = this.dummyDefaultMask.visible = false;
      this.fullMask.visible = this.dummyFullMask.visible = false;
      if (this.iceMask) this.iceMask.visible = this.dummyIceMask.visible = false;
      this.sprite.anchor.set(0.5, 0.5);

      //what the tile shows; redraw when it changes (the image loading counts as a change)
      if (stateChanged || bake.counterKey === undefined) {
        bake.counterKey = Board.CounterKey(this.card);
        //an ice strip's subroutine threats, when the viewer can look at it (mobile/encounter.js, #18)
        bake.threatList = f.kind === "ice" && typeof Encounter !== "undefined" ? Encounter.Threats(this.card) : null;
        bake.threatKey = bake.threatList
          ? bake.threatList.map(function (t) {
              return t.label + (t.broken ? "/" : "");
            }).join(",")
          : "";
      }
      var image = this.loresTexture.baseTexture;
      var loaded = image.hasLoaded && image.width > 0;
      var strength = face && this.strengthText ? this.strengthText.text : "";
      var count = f.count === undefined || f.count === null ? "" : f.count;
      if (
        bake.stale ||
        bake.face !== face ||
        bake.loaded !== loaded ||
        bake.strength !== strength ||
        bake.count !== count ||
        bake.counters !== bake.counterKey ||
        bake.threats !== bake.threatKey ||
        bake.fonts !== Board.fontsReady
      ) {
        bake.stale = false;
        bake.face = face;
        bake.loaded = loaded;
        bake.strength = strength;
        bake.count = count;
        bake.counters = bake.counterKey;
        bake.threats = bake.threatKey;
        bake.fonts = Board.fontsReady;
        var ownCanvas = face || count !== "" || bake.counters !== "" || bake.threats !== "";
        if (ownCanvas) {
          if (!this.tileCanvas) this.tileCanvas = document.createElement("canvas");
          Board.DrawTile(this.tileCanvas, {
            w: f.w,
            h: f.h,
            kind: f.kind,
            face: face,
            image: loaded ? image.source : null,
            imageW: image.width,
            imageH: image.height,
            zoom: f.zoom || 1,
            top: f.top || 0,
            name: this.card.title,
            glyph: f.kind === "ice" ? Board.IceGlyph(this.card) : null,
            stripe: f.stripe ? Board.FactionColour(this.card) : null,
            faction: Board.FactionColour(this.card),
            type: this.card.cardType + (this.card.subTypes && this.card.subTypes.length ? ": " + this.card.subTypes.join(" · ") : ""),
            cost: Board.PrintedCost(this.card),
            strength: String(strength),
            count: String(count),
            counters: Board.Counters(this.card),
            threats: bake.threatList,
            back: this.tileBackShared.baseTexture.source,
          });
          if (!this.tileTexture) this.tileTexture = PIXI.Texture.fromCanvas(this.tileCanvas);
          else this.tileTexture.baseTexture.update();
        }
        if (face) {
          this.tileFront = this.tileTexture;
          this.tileBack = this.tileBackShared;
        } else {
          //a face-down card (or a pile) shows its back on both sides of a flip
          this.tileBack = ownCanvas ? this.tileTexture : this.tileBackShared;
          this.tileFront = this.tileBack;
        }
      }
      //the texture itself is chosen by the flip below (SetTextureToFront/Back); size the hit area to it
      var tex = face ? this.tileFront : this.tileBack;
      var hit = this.tileHitArea;
      hit.width = tex.frame.width;
      hit.height = tex.frame.height;
      hit.x = -0.5 * hit.width;
      hit.y = -0.5 * hit.height;
      this.sprite.hitArea = hit;
    }

	//destroys all the sprites
	Destroy() {
		this.app.ticker.remove(this.tick, this);
		if (typeof Feel !== "undefined") Feel.kill(this.sprite); //no tween outlives its card (rewinds destroy every card)
		var spritesToDestroy = [];
		spritesToDestroy.push(this.sprite);
		spritesToDestroy.push(this.dummy);
		spritesToDestroy.push(this.knownSprite);
		spritesToDestroy.push(this.strengthSprite);
		spritesToDestroy = spritesToDestroy.concat(this.brokenSprites);
		spritesToDestroy.push(this.costSprite);
		spritesToDestroy.push(this.trashCostSprite);
		spritesToDestroy.push(this.glowSprite);
		spritesToDestroy.push(this.sheen);
		for (var i=0; i<spritesToDestroy.length; i++) {
			if (spritesToDestroy[i]) spritesToDestroy[i].destroy();
		}
	}

    //FaceDown will change the sprite to show the card back
    FaceDown() {
      this.faceUp = false;
      if (this.strengthSprite) this.strengthSprite.visible = false;
      if (this.strengthText) this.strengthText.visible = false;
    }

    //FaceUp will change the sprite to show the card front
    FaceUp(text = "") {
      this.faceUp = true;
      if (this.strengthText && this.strengthSprite) {
        if (text === "") {
          this.strengthSprite.visible = false;
          this.strengthText.visible = true;
        } else {
          this.strengthSprite.visible = true;
          this.strengthText.visible = true;
          this.targetStrength = text * 1;
        }
      }
    }

    //SetRotation takes input in degrees
    SetRotation(angle) {
      this.destinationRotation = angle * (Math.PI / 180);
      this.storedRotation = this.destinationRotation;
    }

    ToggleZoom() {
      if (!this.zoomed && pixi_subroutineDelay >= 0) return; //don't zoom new cards during this time
      cardRenderer.MarkStateDirty();

      if (
        this.zoomed === true &&
        OptionsAreOnlyUniqueSubroutines() &&
        this.card === GetMostRelevantIce()
      ) {
        //stay zoomed
        this.app.layers.ui.addChild(this.glowSprite);
        this.app.layers.ui.addChild(this.sprite); //keep it on top!
      } else if (this.zoomed === true) {
        //unzoom: back into the cards layer where the dummy kept its place
        var cards = this.app.layers.cards;
        var slot = this.dummy.parent === cards ? cards.getChildIndex(this.dummy) : cards.children.length;
        if (this.dummy.parent) this.dummy.parent.removeChild(this.dummy);
        cards.addChildAt(this.glowSprite, Math.min(slot, cards.children.length));
        cards.addChildAt(this.sprite, cards.getChildIndex(this.glowSprite) + 1);
        this.zoomed = false;
        //some properties need to immediately change back when zooming out (rather than animating)
        if (this == pixi_holdCard && pixi_holdZoom) {
          //i.e. touch to zoom (we visually moved the card into another place to avoid finger obstructing)
          this.sprite.rotation = this.storedRotation;
          this.sprite.x = this.storedPosition.x;
          this.sprite.y = this.storedPosition.y;
        }
      } else if (
        this.faceUp ||
        this.canView ||
        this.availability == 2 ||
        this == pixi_holdCard
      ) {
        //zoom
        this.storedPosition.x = this.sprite.x;
        this.storedPosition.y = this.sprite.y;
        this.storedRotation = this.sprite.rotation;

        //the dummy holds the card's place (and hit area) in the cards layer
        var home = this.sprite.parent;
        home.addChildAt(this.dummy, home.getChildIndex(this.sprite));
        this.app.layers.ui.addChild(this.glowSprite);
        this.app.layers.ui.addChild(this.sprite); //over the counters while zoomed
        this.zoomed = true;
        if (this.canView) this.flipProgress = 1.0;
      }
    }

    //click callback (uses this.sprite as context)
    OnClick() {
      //a tap (as opposed to a drag) on a card the viewer can see may open the card reader below
      var tapDistance = {
        x: pixi_mousePosition.x - pixi_mouseStart.x,
        y: pixi_mousePosition.y - pixi_mouseStart.y,
      };
      var wasTap = tapDistance.x * tapDistance.x + tapDistance.y * tapDistance.y < 1000;
      var renderer = this.card;
      var openReader = function () {
        if (!wasTap || !(renderer.faceUp || renderer.canView) || typeof ShowCardReader !== "function") return;
        //this tap is choosing a server (resolved by the stage's pointerup handler after this)
        if (OptionsAreOnlyUniqueServers()) {
          for (var i = 0; i < validOptions.length; i++) {
            if (MouseIsOverServer(validOptions[i].server)) return;
          }
        }
        ShowCardReader(renderer.card);
      };
      if (this.card.availability == 2 && wasTap) {
        //tapping a card that can be dragged doesn't play it, so just show it
        this.pointerout(); //clear highlight
        openReader();
        return;
      }
      if (this.card.availability == 2) {
        //i.e. drag and drop to choose
        if (pixi_playThreshold(this.card)) {
          var dropped = ResolveClick(this.card);
          if (!dropped) PlayFeedback("blocked"); //dropped where it can't go
          var hand = PlayerHand(this.card.card.player);
          if (dropped && hand.indexOf(this.card.card) < 0 && typeof DragFx !== "undefined") {
            //it went: its next trip is the snap into its slot (the ghost)
            DragFx.Landing(this.card, "drop");
          } else if (dropped) {
            //still in hand while a choice settles where it goes: wait where it was let go
            this.card.storedPosition.x = this.x;
            this.card.storedPosition.y = this.y;
            this.card.destinationPosition.x = this.x;
            this.card.destinationPosition.y = this.y;
            if (this.card.card.player == corp)
              this.card.destinationRotation = Math.PI;
            else this.card.destinationRotation = 0;
          }
        }
        this.pointerout(); //clear highlight
        return;
      } else if (this.card.availability == 1 || this.card.availability == 3) {
        //i.e. click to interact (3 means card is toggled on, click toggles it off)
        this.pointerout(); //clear highlight
        if (ResolveClick(this.card) === true) return;
      }
      //if (this.card.availability != 2) this.card.ToggleZoom(); //click no longer toggles zoom, we're using hover instead

      //click-to-view pile (unless the card is in previousViewingGrid i.e. it is not currently rendered in that pile)
	  var cardIsInViewingGrid = false;
	  if (previousViewingGrid !== null) {
		  if (previousViewingGrid.includes(this.card.card)) cardIsInViewingGrid = true;
	  }
      if ( viewingPile == null && !cardIsInViewingGrid ) {
        if (
          (this.card.card.cardLocation == corp.archives.cards) ||
          (this.card.card.cardLocation == runner.heap) ||
          (typeof runner.identityCard.setAsideCards != 'undefined' && this.card.card.cardLocation == runner.identityCard.setAsideCards)
        ) {
		  cardRenderer.storedView = previousViewingGrid; //so any existing view can restored when this is closed          
		  viewingPile = this.card.card.cardLocation;
          Render(); //force the visual change
          return;
        }
      }
      openReader();
    }

    //in world transform, but relative to anchor
    Extents() {
      //start by saving current and using stored
      var savedRotation = this.sprite.rotation;
      var savedScaleX = this.sprite.scale.x;
      var savedScaleY = this.sprite.scale.y;
      var savedAnchorX = this.sprite.anchor.x;
      var savedAnchorY = this.sprite.anchor.y;
      this.sprite.rotation = this.storedRotation;
      this.sprite.scale.x = 0.5;
      this.sprite.scale.y = 0.5;
      this.sprite.anchor.set(0.5, 0.5);

      //now compute extents
      var oldTexture = null;
      if (!this.sprite.texture.valid) {
        //front texture not loaded, use back
        oldTexture = this.sprite.texture;
        this.sprite.texture = this.backTexture;
      }
      var bounds = this.sprite.getBounds();
      var extents = {};
      extents.l = -(this.sprite.anchor.x * bounds.width);
      extents.r = (1 - this.sprite.anchor.x) * bounds.width;
      extents.t = -(this.sprite.anchor.y * bounds.height);
      extents.b = (1 - this.sprite.anchor.y) * bounds.height;
      if (oldTexture) {
        this.sprite.texture = oldTexture;
      }

      //then restore any animating/modified values
      this.sprite.rotation = savedRotation;
      this.sprite.scale.x = savedScaleX;
      this.sprite.scale.y = savedScaleY;
      this.sprite.anchor.set(savedAnchorX, savedAnchorY);
      return extents;
    }

    //tint according to HSL
    Tint(h, s, l) {
      h /= 360;
      s /= 100;
      l /= 100;
      let r, g, b;
      if (s === 0) {
        r = g = b = l; // achromatic
      } else {
        const hue2rgb = (p, q, t) => {
          if (t < 0) t += 1;
          if (t > 1) t -= 1;
          if (t < 1 / 6) return p + (q - p) * 6 * t;
          if (t < 1 / 2) return q;
          if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
          return p;
        };
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        r = hue2rgb(p, q, h + 1 / 3);
        g = hue2rgb(p, q, h);
        b = hue2rgb(p, q, h - 1 / 3);
      }
      const toHex = (x) => {
        const hex = Math.round(x * 255).toString(16);
        return hex.length === 1 ? "0" + hex : hex;
      };
      const hexstr = `${toHex(r)}${toHex(g)}${toHex(b)}`;
      this.sprite.tint = parseInt(hexstr, 16);
    }
  },

  //Create one of these to initialise a renderer
  Renderer: class {
    constructor(resizeCallback, accessibilityMode="default") {
      var w = window.innerWidth;
      var h = window.innerHeight;
      this.app = new PIXI.Application(w, h, { transparent: true });
      //the travel clock (#9): real time, but a frame moves it on 50 ms at most, so a hitch pauses card travel and
      //staggers instead of skipping them; ticks before the cards do
      var clockLast = 0;
      this.app.ticker.add(
        function () {
          var t = performance.now();
          CardRenderer.clock += clockLast ? Math.min(50, t - clockLast) : 16.7;
          clockLast = t;
        },
        null,
        PIXI.UPDATE_PRIORITY ? PIXI.UPDATE_PRIORITY.HIGH : 25
      );
      //Everything on the board lives in `world`, which carries the field's
      //pivot and the corp view's half turn (ChangeSide). Its fixed layers set
      //the draw order, bottom to top:
      //  bg     backdrop art
      //  zones  server and run indicators, pile counts, counter glows
      //  cards  every card (Cascade.Apply orders them), server labels
      //  fx     effects over the cards; chosen-server markers
      //  ui     counters, then any zoomed card
      //The app carries them too, since cards and counters only get the app.
      this.world = new PIXI.Container();
      this.app.stage.addChild(this.world);
      this.layers = {};
      ["bg", "zones", "cards", "fx", "ui"].forEach(function (name) {
        var layer = new PIXI.Container();
        layer.name = name;
        this.layers[name] = layer;
        this.world.addChild(layer);
      }, this);
      this.app.world = this.world;
      this.app.layers = this.layers;
      Board.Init(this); //plinths, zone labels and the divider, in bg
      //the palette follows the tokens, including the ember swap while body.run-active is set
      BoardPalette.Read();
      if (typeof MutationObserver !== "undefined") {
        var runActive = document.body.classList.contains("run-active");
        new MutationObserver(function () {
          var now = document.body.classList.contains("run-active");
          if (now === runActive) return;
          runActive = now;
          BoardPalette.Read();
          if (cardRenderer) cardRenderer.MarkStateDirty();
        }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
      }

      //Per-frame code re-reads game state (glows, strength and cost badges)
      //only when this changes: Render and zoom/drag bump it, and the main
      //ticker bumps it when the options, phase, command or accessed card
      //change between Renders.
      this.stateEpoch = 0;
      this.stateWatch = {};
      var container = this.world;
      container.pivot.x = w / 2;
      container.pivot.y = h / 2;
      container.x = w / 2;
      container.y = h / 2;
      document.body.appendChild(this.app.view); //just during creation, in init.js we move it straight away

      this.loadingTextures = [];
      this.loadingMax = 1;

      //set up font styles (https://pixijs.io/pixi-text-style/)
      this.counterStyle = new PIXI.TextStyle({
        fontFamily: "Inter, PlayBoldNisei, sans-serif",
        fontSize: 46,
        fontWeight: "800",
        fill: BoardPalette.counterText,
        stroke: BoardPalette.counterStroke,
        strokeThickness: 7,
        lineJoin: "round",
      });
      //Inter is a web font: redraw the counters once it has loaded
      if (document.fonts && document.fonts.load) {
        var renderer = this;
        Promise.all([document.fonts.load('800 46px Inter'), document.fonts.load('600 20px Inter')]).then(function () {
          [renderer.counterStyle, renderer.tutorialStyle].forEach(function (style) { style.styleID++; });
        });
      }
      this.typeStyle = new PIXI.TextStyle({
        fontFamily: "PlayBoldNisei",
        fontSize: 13,
        fill: "#000000",
        stroke: "#DBDBDB",
        strokeThickness: 10,
      });
      this.wordStyle = new PIXI.TextStyle({
        fontFamily: "PlayBoldNisei",
        fontSize: 26,
        fill: "#000000",
        stroke: "#DBDBDB",
        strokeThickness: 3,
      });
      this.tutorialStyle = new PIXI.TextStyle({
        fontFamily: "Inter, PlayBoldNisei, sans-serif",
        fill: "white",
        fontWeight: "600",
        lineHeight: 34,
        miterLimit: 1,
        strokeThickness: 4,
        wordWrap: true,
        wordWrapWidth: 420,
      });
      this.tutorialText = new PIXI.Text("", this.tutorialStyle);
      this.tutorialText.anchor.set(0, 0.5);
      // Only add tutorialText to stage if t=1 parameter is present
      // Note: It will also be added in Render() when needed

      //store all particle containers created through this
      this.particleContainers = [];

      //load counter highlight texture
      this.counterGlow = PIXI.Texture.fromImage("images/glow_token.png");

      //set up global approachIce indicator
      this.iceGlow = new PIXI.Sprite(
        PIXI.Texture.fromImage("images/ice_white.png")
      );
      this.iceGlow.scale.x = this.iceGlow.scale.y = 0.5;
      this.iceGlow.anchor.set(0.5, 0.5);
      this.iceGlow.visible = false;
      this.layers.zones.addChild(this.iceGlow);
      this.UpdateGlow = function (card, glow, x = null, y = null) {
        //card is a CardRenderer.Card
        this.iceGlow.rotation = 0;
        this.iceGlow.scale.y = 0.5;
        if (card == null && glow == 0) {
          this.iceGlow.visible = false;
        } else if (card == null) {
          //approaching a server
          this.iceGlow.visible = true;
          this.iceGlow.x = x;
          this.iceGlow.y = y;
          this.iceGlow.scale.x = 0.4;
          if (accessingCard || accessedCards.root.length > 0 || accessedCards.cards.length > 0) this.iceGlow.tint = BoardPalette.progress;
          //accessing (blue)
          else if (movement) {
            //show at front of server just like if ice was passed
            this.iceGlow.tint = BoardPalette.progress; //movement (blue)
            this.iceGlow.rotation = Math.PI;
            this.iceGlow.scale.x = 0.5;
            this.iceGlow.y += 185; //tweak to feel right
          } else this.iceGlow.tint = BoardPalette.progress; //other (blue) by convention indicates 'in progress, not a choice to click'
        } //approaching ice
        else {
          this.iceGlow.visible = true;
          this.iceGlow.x = card.sprite.x;
          this.iceGlow.y = card.sprite.y;
          this.iceGlow.scale.x = 0.5;
          if (glow == 1) this.iceGlow.tint = BoardPalette.danger;
          //encountering (red)
          else if (glow == 2) this.iceGlow.tint = BoardPalette.warn;
          //interfacing (yellow)
          else if (glow == 3) {
            this.iceGlow.tint = BoardPalette.progress; //all broken/movement (blue)
            this.iceGlow.rotation = Math.PI;
          } else {
            this.iceGlow.tint = BoardPalette.progress; //approaching (blue) by convention indicates 'in progress, not a choice to click'
            this.iceGlow.y -= 40; //move indicator to match cropped ice
          }
        }
      };

      //and empty&unprotected archives/new remote indicators
      var indicatorsTexture = PIXI.Texture.fromImage(
        "images/glow_outline_dashed_cropped.png"
      );
      this.archivesIndicator = new PIXI.Sprite(indicatorsTexture);
      this.archivesIndicator.scale.x = this.archivesIndicator.scale.y = 0.5;
      this.archivesIndicator.anchor.set(0.5, 0.5);
      this.archivesIndicator.visible = false;
      this.layers.zones.addChild(this.archivesIndicator);
      this.newRemoteIndicator = new PIXI.Sprite(indicatorsTexture);
      this.newRemoteIndicator.scale.x = this.newRemoteIndicator.scale.y = 0.5;
      this.newRemoteIndicator.anchor.set(0.5, 0.5);
      this.newRemoteIndicator.visible = false;
      this.layers.zones.addChild(this.newRemoteIndicator);

      var serverSelectorTexture = PIXI.Texture.fromImage("images/particle.png");
      this.serverSelector = new PIXI.Sprite(serverSelectorTexture);
      this.serverSelector.scale.x = 6; //arbitrary choice to suit width of servers
      this.serverSelector.scale.y = 10; //will be changed realtime to match server heights
      this.serverSelector.anchor.set(0.5, 0.5);
      this.serverSelector.visible = false;
      this.layers.zones.addChild(this.serverSelector);
      this.serverText = new PIXI.Text(0, this.counterStyle);
      this.layers.cards.addChild(this.serverText);
      this.serverText.anchor.set(0.5, 0.5);
      this.serverText.scale.x = this.serverText.scale.y = 0.5;

      this.subroutineTexture = PIXI.Texture.fromImage("images/subroutine.png");
      this.subroutineChoices = []; //clickable subroutines - create when needed

      this.showFPS = false;
      this.framerates = []; //to calculate a periodic average
	  
	  if (accessibilityMode == "default") {
        //key events to toggle fps display and faceoff AI, and as shortcut for continue
        window.addEventListener(
          "keydown",
          function (event) {
            if (event.key == "f") {
              cardRenderer.showFPS = !cardRenderer.showFPS;
              if (cardRenderer.showFPS) $("#fps").show();
              else $("#fps").hide();
            }
		    else if (event.key == "g" && corp.AI && runner.AI) {
			  pauseFaceoff = !pauseFaceoff;
			  if (!pauseFaceoff) Main();
		    }
		    else if (event.key == "Enter") {
			  $('#footerbutton-n').click();
		    }
          },
          false
        );
	  }

      //add a global ticker
      this.app.ticker.add(function (delta) {
        //make sure all textures are loaded
        if (this.loadingTextures.length > 0) {
          if (this.loadingTextures.length > this.loadingMax)
            this.loadingMax = this.loadingTextures.length;

          for (var i = 0; i < this.loadingTextures.length; i++) {
            if (this.loadingTextures[i].valid) {
              this.loadingTextures.splice(i, 1);
              i--;
              if (
                this.loadingTextures.length == 0 &&
                $("#loading").is(":visible")
              ) {
                $("#loading").hide();
                StartGame();
              }
            }
          }
          var loadingPercent = Math.floor(
            (100 * (this.loadingMax - this.loadingTextures.length)) /
              this.loadingMax
          );
          $("#loading-text").text("Loading cards · " + (this.loadingMax - this.loadingTextures.length) + " / " + this.loadingMax);
          $("#loading").css("--progress", loadingPercent / 100); //drives the progress bar
        }

        //fps display (the 'f' key)
        if (this.showFPS) this.framerates.push(PIXI.ticker.shared.FPS);
        if (this.framerates.length == 20) {
          var fpsAverage = 0;
          for (var i = 0; i < this.framerates.length; i++) {
            fpsAverage += this.framerates[i];
          }
          fpsAverage *= 0.05; //average
          this.framerates = []; //reset
          $("#fps").html(Math.round(fpsAverage) + " fps");
        }

        //only show indicators when relevant (hovering and server is a valid option)
        this.archivesIndicator.visible = false;
        if (
          ServerIsValidOption(corp.archives) &&
          corp.archives.cards.length == 0 &&
          corp.archives.root.length == 0 &&
          corp.archives.ice.length == 0
        ) {
          //show indicator only if archives is not empty-and-unprotected
          this.archivesIndicator.visible = true;
          if (MouseIsOverServer(corp.archives)) {
            if (pixi_playThreshold(pixi_draggingCard))
              this.archivesIndicator.tint = BoardPalette.select;
            //purple
            else this.archivesIndicator.tint = BoardPalette.available; //white
          } else this.archivesIndicator.tint = BoardPalette.available; //white
        }
        if (corp.archives.xStart == corp.archives.xEnd)
          this.archivesIndicator.x =
            0.5 * (corp.archives.xStart + corp.archives.xEnd) - 100;
        //the subtract is arbitrary for aesthetics (spacing from RnD)
        else
          this.archivesIndicator.x =
            0.5 * (corp.archives.xStart + corp.archives.xEnd); //the subtract is arbitrary for aesthetics (spacing from RnD)

        this.newRemoteIndicator.visible = false;
        if (ServerIsValidOption(null)) {
          this.newRemoteIndicator.visible = true;
          if (MouseIsOverServer(null)) {
            if (pixi_playThreshold(pixi_draggingCard))
              this.newRemoteIndicator.tint = BoardPalette.select;
            //purple
            else this.newRemoteIndicator.tint = BoardPalette.available; //white
          } else this.newRemoteIndicator.tint = BoardPalette.available; //white
        }
        var largestServerX = corp.HQ.xEnd;
        if (corp.remoteServers.length > 0)
          largestServerX =
            corp.remoteServers[corp.remoteServers.length - 1].xEnd;
        this.newRemoteIndicator.x = largestServerX + 150; //arbitrary number
        if (corp.newRemoteSlot) this.newRemoteIndicator.x = corp.newRemoteSlot.xCentre; //portrait layout

        //show server selector highlight if relevant
        this.serverSelector.visible = false;
        this.serverText.visible = false;
        if (pixi_draggingData !== null || OptionsAreOnlyUniqueServers()) {
          //i.e. something is being dragged or a server selection is being made
          var serverTint = BoardPalette.available; //white
          if (pixi_playThreshold(pixi_draggingCard))
            serverTint = BoardPalette.select; //purple
          this.serverSelector.tint = serverTint;
          this.serverText.tint = serverTint;
          for (var i = 0; i < validOptions.length; i++) {
            if (
              typeof validOptions[i].card == "undefined" ||
              validOptions[i].card == pixi_draggingCard
            ) {
              if (typeof validOptions[i].server !== "undefined") {
                if (MouseIsOverServer(validOptions[i].server)) {
                  this.serverSelector.visible = true;
                  this.serverText.visible = true;
                  if (validOptions[i].server == null)
                    this.serverSelector.x = this.newRemoteIndicator.x;
                  else
                    this.serverSelector.x =
                      (validOptions[i].server.xStart +
                        validOptions[i].server.xEnd) *
                      0.5;
                  this.serverText.text = ServerName(
                    validOptions[i].server,
                    true,
                    true
                  ); //first true ignores remote numbers, second removes indefinite article
                  this.serverText.x = this.serverSelector.x;
                  //portrait layout: servers are in rows of different heights
                  var selected = validOptions[i].server == null ? corp.newRemoteSlot : validOptions[i].server;
                  if (selected && typeof selected.yCentre !== "undefined") {
                    this.serverSelector.y = selected.yCentre;
                    this.serverSelector.scale.y = selected.selectorScaleY;
                    this.serverText.y = selected.yCentre + (viewingPlayer == corp ? 111 : 105);
                  }
                }
              }
            }
          }
        }

        //special use of iceglow
		var specialTarget = null;
        //trash before install or discard at end of turn
		if (executingCommand == "trash" || executingCommand == "discard") {
          //NOTE: this currently assuming the player is trashing their own cards
		  if (viewingPlayer == runner) specialTarget = runner.heap;
		  else specialTarget = corp.archives; //viewingPlayer assumed to be corp
		}
		//drag to stack
	    if (viewingPlayer == runner && currentPhase
		  && typeof currentPhase.text != 'undefined' 
	      && typeof currentPhase.text.continue != 'undefined'
		  && currentPhase.text.continue == 'Drag to your stack') specialTarget = runner.stack;
		//set up iceGlow for special cases
        if (specialTarget) {
          if (viewingPlayer == runner) {
			var xTweak = -15; //arbitrary, tweak to look right
			var yTweak = -100; //arbitrary, tweak to look right
			if (specialTarget == runner.stack) {
				xTweak = 0;
				yTweak = -110;
			}
            this.iceGlow.x = 0.5 * (specialTarget.xStart + specialTarget.xEnd) + xTweak;
            this.iceGlow.y = specialTarget.yCards + yTweak;
            this.iceGlow.rotation = Math.PI;
          }
          else {
            this.iceGlow.x = 0.5 * (specialTarget.xStart + specialTarget.xEnd);
            this.iceGlow.y = specialTarget.yCards + 105; //the addition amount is arbitrary, tweak to look right
            this.iceGlow.rotation = 0;
          }

          this.iceGlow.visible = true;
          this.iceGlow.scale.x = 0.35;
          this.iceGlow.scale.y = 0.5;
          if (pixi_draggingCard !== null) {
            if (pixi_playThreshold(pixi_draggingCard))
              this.iceGlow.tint = BoardPalette.select;
            //purple
            else this.iceGlow.tint = BoardPalette.available; //white
          } else this.iceGlow.visible = false;
        }
		
        //hide subroutine choices when not longer needed
        // and run a timer to prevent accidentally zooming another card after choosing subroutines
        if (!OptionsAreOnlyUniqueSubroutines()) {
          cardRenderer.RenderSubroutineChoices(null, []);
          if (pixi_subroutineDelay >= 0) {
            pixi_subroutineDelay -= delta;
            //zoom ice out if choosing subroutines is finished
            if (pixi_subroutineDelay < 0) {
              var ice = GetApproachEncounterIce();
              if (ice !== null) {
                if (ice.renderer.zoomed) ice.renderer.ToggleZoom();
              }
            }
          }
        } else {
          pixi_subroutineDelay = 20; //tweak to work well
        }
		
		//or animate to make clearer
		const dfortime = new Date();
		let timeinms = dfortime.getTime();
		var gryscl = Math.round((Math.cos(timeinms*0.005)+1) * 40 + 175);
		var hex = gryscl.toString(16);
		if (hex.length == 1) hex = "0" + hex;
		var srtintcol = parseInt(hex+hex+hex,16);
        for (var i = 0; i < this.subroutineChoices.length; i++) {
		  if (this.subroutineChoices[i].visible && this.subroutineChoices[i].tint != BoardPalette.select) {
			this.subroutineChoices[i].tint = srtintcol;
		  }
	    }
		
		//glows and badges go stale when the choices change, even without a Render
		var watch = this.stateWatch;
		if (watch.options !== validOptions || watch.phase !== currentPhase || watch.command !== executingCommand || watch.accessing !== accessingCard || watch.active !== activePlayer) {
			watch.options = validOptions; watch.phase = currentPhase; watch.command = executingCommand; watch.accessing = accessingCard; watch.active = activePlayer;
			this.MarkStateDirty();
		}
		//counters: keep upright and animate
		this.TickCounters(delta);
		
		//update auto-continue timer (and proc, if appropriate)
		//the bar exists only while a decision auto-continues
		var timerbar = document.getElementById('timerbar');
		if (timerbar && $(timerbar).is(":visible")) {
			if (autoContinue && !Hud.Pause.active()) autoContinueTimer += PIXI.ticker.shared.elapsedMS / 1000.0;
			var timeLineLength = 100.0*autoContinueTimer/autoContinueLimit;
			var procTimer = false;
			if (timeLineLength > 100) {
				timeLineLength = 100;
				procTimer = true;
			}
			$('#timerbar').css('width',timeLineLength+'%');
			if (procTimer) {
				$('#timerbar').hide();
				autoContinueTimer = 0.0;
				$('#footerbutton-n').click();
			}
		}
		
      }, this);

      //a special particle trail that travels between breakers and encountered ice
      this.interfacer = new PIXI.ParticleContainer();
      this.interfacer.setProperties({
        scale: true,
        position: true,
        rotation: true,
        uvs: true,
        alpha: true,
      });
      this.interfacer.currentBreakerIdx = -1;
      this.layers.zones.addChild(this.interfacer);
      this.interfacer.x = 0;
      this.interfacer.y = 0;
      this.app.ticker.add(function (delta) {
        this.visible = false;
        if (approachIce > -1) {
          if (CheckEncounter()) {
            var encounteredIce = attackedServer.ice[approachIce];

            //loop through all breakers to find ones which can interface
            var installedRunnerCards = InstalledCards(runner);
            var breakers = [];
            for (var i = 0; i < installedRunnerCards.length; i++) {
              if (CheckSubType(installedRunnerCards[i], "Icebreaker")) {
                if (CheckStrength(installedRunnerCards[i])) {
                  if (
                    BreakerMatchesIce(installedRunnerCards[i], encounteredIce)
                  )
                    breakers.push(installedRunnerCards[i]);
                }
              }
            }
            if (breakers.length > 0) {
              this.visible = true;
              //check if reached target or no breaker selected yet
              var iceX = encounteredIce.renderer.sprite.x;
              var iceY = encounteredIce.renderer.sprite.y;
              var newX = this.emitter.spawnPos.x;
              var newY = this.emitter.spawnPos.y;
              var diffX = iceX - newX;
              var diffY = iceY - newY;
              var sqDistToIce = diffX * diffX + diffY * diffY;
              if (
                this.currentBreakerIdx > breakers.length - 1 ||
                this.currentBreakerIdx < 0 ||
                sqDistToIce < 10000
              ) {
                //need new target or else have moved close enough to cycle to next
                this.currentBreakerIdx++;
                if (this.currentBreakerIdx > breakers.length - 1)
                  this.currentBreakerIdx = 0;
                newX = breakers[this.currentBreakerIdx].renderer.sprite.x;
                newY = breakers[this.currentBreakerIdx].renderer.sprite.y;
              } //animate closer
              else {
                var interfacerSpeed = 50.0;
                var deltaSpeedInvDist =
                  (delta * interfacerSpeed) / Math.sqrt(sqDistToIce);
                newX += deltaSpeedInvDist * diffX;
                newY += deltaSpeedInvDist * diffY;
              }
              this.emitter.updateSpawnPos(newX, newY);
            }
          } else this.currentBreakerIdx = -1;
        }
      }, this.interfacer);
      //create the interfacer particle trail
      this.interfacer.emitter = new PIXI.particles.Emitter(
        this.interfacer,
        [PIXI.Texture.fromImage("images/particle.png")],
        particleSystems.interface
      );
      //the trail only runs while it shows (during an encounter with a breaker)
      this.interfacer.emitter.emit = true;
      this.app.ticker.add(function () {
        if (this.visible) this.emitter.update(cardRenderer.app.ticker.elapsedMS * 0.001);
      }, this.interfacer);

      //set up a callback to resize renderer if window is resized
      window.onresize = function (event) {
        onresize.callback();
      };
      window.onresize.callback = resizeCallback;

      this.counters = [];

      //pile size texts
      this.pileRnDText = new PIXI.Text("", this.counterStyle);
      this.pileRnDText.scale.x = this.pileRnDText.scale.y = 0.3;
      this.layers.zones.addChild(this.pileRnDText);
      this.pileStackText = new PIXI.Text("", this.counterStyle);
      this.pileStackText.scale.x = this.pileStackText.scale.y = 0.3;
      this.layers.zones.addChild(this.pileStackText);

      //global click callbacks
      this.closingView = false;
	  this.storedView = null;
      this.globalMouseIsDown = false;
      this.app.renderer.plugins.interaction.on("pointerdown", function (event) {
        this.globalMouseIsDown = true;
        pixi_mousePosition = event.data.getLocalPosition(
          cardRenderer.world
        );
        if (viewingPile !== null) this.closingView = true;
      });
      this.app.renderer.plugins.interaction.on("pointerup", function (event) {
        this.globalMouseIsDown = false;
        pixi_mousePosition = event.data.getLocalPosition(
          cardRenderer.world
        );
        //close any viewing pile and restore any viewing grid
        if (this.closingView) {
          this.closingView = false;
          viewingPile = null;
		  if (cardRenderer.storedView) {
			  viewingGrid = cardRenderer.storedView;
			  cardRenderer.storedView = null; 
		  }
          Render(); //force the visual change
        }

        //click can choose server, if relevant (not when the gesture panned the corp zone)
        if (OptionsAreOnlyUniqueServers() && !Board.ScrollConsumed()) {
          for (var i = 0; i < validOptions.length; i++) {
            if (MouseIsOverServer(validOptions[i].server))
              ResolveClick(validOptions[i].server);
          }
        }
      });
    }

    //function to get mouse position
    MousePosition() {
      //the first implementation was no good because it didn't support touch
      //return this.app.stage.toLocal(this.app.renderer.plugins.interaction.mouse.global);
      return pixi_mousePosition;
    }

    ChangeSide() {
      this.world.rotation += Math.PI;
    }

    /**
     * Create a card object from the specified front and back textures.
     *
     * @method Renderer.CreateCard
     * @param {PIXI.Texture} front texture for card front
     * @param {PIXI.Texture} back textures for card back
     * @param {PIXI.Texture} glow textures for card glow
     * @returns {CardRenderer.Card} created card object
     */
    CreateCard(card, front, back, glow, strengthInfo) {
      return new CardRenderer.Card(
        this.app,
        card,
        front,
        back,
        glow,
        strengthInfo,
        this.counterStyle,
		this.typeStyle,
      );
    }

    /**
     * Load an image to create a texture object.
     *
     * @method Renderer.LoadTexture
     * @param {String} str image file
     * @returns {PIXI.Texture} true if card can be played, false otherwise
     */
    LoadTexture(str) {
      var texture = PIXI.Texture.fromImage(str);
      return texture;
    }

    CreateCounter(texture, address, key, scale, hideWhenZero, clickCallback) {
      var ret = new CardRenderer.Counter(
        this.app,
        texture,
        this.counterStyle,
        address,
        key,
        scale,
        hideWhenZero,
        clickCallback
      );
      this.counters.push(ret);
      return ret;
    }

    UpdateCounters(skipUpdate=false) {
      for (var i = 0; i < this.counters.length; i++) {
		var parent = this.counters[i].sprite.parent;
		if (parent) {
			//keep the number upright whichever way the board (and card) faces
			var unrotation = this.world.rotation;
			if (parent != this.layers.ui) unrotation += parent.rotation;
			this.counters[i].sprite.rotation = -unrotation;
			this.counters[i].richText.rotation = -unrotation;
			if (!skipUpdate) {
				this.counters[i].Update();
				//a counter on a card stays over what the card gains later
				//(subroutine choices, chosen markers); ui counters need no raise
				if (parent != this.layers.ui) {
					parent.addChild(this.counters[i].sprite);
					this.counters[i].richText.parent.addChild(this.counters[i].richText);
				}
			}
		}
		else {
			//sprite parent has been destroyed, clean up
			this.counters[i].sprite.destroy();
			this.counters[i].richText.destroy();
			this.counters.splice(i,1);
			i--;
		}
      }
    }

    //Every card and counter re-reads game state on its next frame.
    MarkStateDirty() {
      this.stateEpoch++;
    }

    //Per frame: keep each counter's number upright and run its animation.
    TickCounters(delta) {
      var rotation = this.world.rotation;
      for (var i = 0; i < this.counters.length; i++) {
        var counter = this.counters[i];
        var parent = counter.sprite.parent;
        if (!parent) continue; //UpdateCounters cleans these up
        //most are zero counters hidden on cards: nothing to draw or animate
        //(Update() shows one when its value changes, and it ticks from then)
        if (!counter.sprite.visible) {
          counter.glowSprite.visible = false;
          continue;
        }
        //a card shown as a tile draws its counters into the tile (Board.DrawCounters)
        var onTile = parent.card !== undefined && parent.card.tileActive;
        counter.sprite.renderable = counter.richText.renderable = !onTile;
        if (onTile) {
          counter.glowSprite.visible = false;
          continue;
        }
        var unrotation = parent == this.layers.ui ? rotation : rotation + parent.rotation;
        counter.sprite.rotation = counter.richText.rotation = -unrotation;
        counter.Tick(delta);
      }
    }

    CreateParticleContainer() {
      var ret = new PIXI.ParticleContainer();
      ret.setProperties({
        scale: true,
        position: true,
        rotation: true,
        uvs: true,
        alpha: true,
      });
      this.particleContainers.push(ret);
      return ret;
    }

    HideParticleContainers() {
      for (var i = 0; i < this.particleContainers.length; i++) {
        this.particleContainers[i].visible = false;
      }
    }

    ShowParticleContainers() {
      for (var i = 0; i < this.particleContainers.length; i++) {
        this.particleContainers[i].visible = true;
      }
    }

    ParticleEffect(container, effect) {
      var emitter = new PIXI.particles.Emitter(
        container,
        [PIXI.Texture.fromImage("images/particle.png")],
        effect
      );
      emitter.playOnceAndDestroy();
    }

	//chosens but also other custom text
	RenderChosens(chosenTextStyle) {
		var allCards = AllCards();
		for (var i=0; i<allCards.length; i++) {
			var src = allCards[i];
			if (src.chosenCard || src.chosenServer) {
				//first, create the sprite if needed
				if (typeof src.renderer.chosenSprite == 'undefined') {
					src.renderer.chosenSprite = new PIXI.Sprite(src.renderer.frontTexture);
					if (src.chosenCard) src.renderer.chosenSprite.scale.x = src.renderer.chosenSprite.scale.y = 0.4;
					else src.renderer.chosenSprite.scale.x = src.renderer.chosenSprite.scale.y = 0.2;
					src.renderer.chosenSprite.anchor.set(0.5, 0.5);
					var cMD = { x: -120, y: -160, w: 240, h: 160, r: 70 };
					src.renderer.chosenSprite.mask = new PIXI.Graphics()
						.beginFill(0xffffff)
						.drawRoundedRect(cMD.x, cMD.y, cMD.w, cMD.h, cMD.r)
						.endFill();
					src.renderer.chosenSprite.addChild(src.renderer.chosenSprite.mask);
					//card choice rotates with rotation of target card
					if (src.chosenCard) {
						//positioning assumes ice for now		
						this.app.ticker.add(function (delta) {
							if (this.target && this.target.transform && this.transform) {
								this.rotation = -this.target.rotation;
							}
							//acount for the strange pivot (I don't know why it's 30)
							this.x = -30*Math.sin(this.rotation) + 25;
							this.y = 30*Math.cos(this.rotation) + 25;
						},src.renderer.chosenSprite);
					}
				}
				//then update target choice
				if (src.chosenCard) {
					src.renderer.chosenSprite.target = src.chosenCard.renderer.sprite;
					src.chosenCard.renderer.sprite.addChild(src.renderer.chosenSprite);
				}
				else if (src.chosenServer) {
					//if server is remote, check it exists
					var serverExists = (typeof src.chosenServer.cards != 'undefined');
					if (!serverExists) {
						for (var j=0; j<corp.remoteServers.length; j++) {
							if (corp.remoteServers[j] == src.chosenServer) {
								serverExists=true;
								break;
							}
						}
					}
					if (serverExists) {
						this.layers.fx.addChild(src.renderer.chosenSprite);
						src.renderer.chosenSprite.x = src.chosenServer.xEnd - 100;
						src.renderer.chosenSprite.y = src.chosenServer.yCards + 190;
					} else {
						src.chosenServer=null;
					}
				}
				src.renderer.chosenSprite.visible = true;
			}
			else if (src.chosenWord) {
				//first, create the text if needed
				if (typeof src.renderer.chosenText == 'undefined') {
					src.renderer.chosenText = new PIXI.Text("", chosenTextStyle);
					src.renderer.chosenText.anchor.set(0.5,2.5);
					src.renderer.sprite.addChild(src.renderer.chosenText);
				}
				//then update word choice
				src.renderer.chosenText.text = src.chosenWord;
				src.renderer.chosenText.visible = true;
			}
			else if (typeof src.originalAgendaPoints != 'undefined' && src.originalAgendaPoints != src.agendaPoints) {
				//first, create the text if needed
				var agendaPointsStyle = new PIXI.TextStyle({
					fontFamily: "PlayBoldNisei",
					fontSize: 48,
					fill: "#DBDBDB",
					stroke: "#000000",
					strokeThickness: 6,
				});
				if (typeof src.renderer.agendaPointsText == 'undefined') {
					src.renderer.agendaPointsText = new PIXI.Text("", agendaPointsStyle);
					src.renderer.agendaPointsText.x=-131;
					src.renderer.agendaPointsText.y=-51;
					src.renderer.sprite.addChild(src.renderer.agendaPointsText);
				}
				//then update word choice
				src.renderer.agendaPointsText.text = src.agendaPoints;
				src.renderer.agendaPointsText.visible = true;
			}
			else if (src.renderer.chosenSprite) {
				//no longer chosen, hide the icon
				src.renderer.chosenSprite.target = null;
				src.renderer.chosenSprite.visible = false;
			}
			else if (src.renderer.chosenText) {
				//no longer chosen, hide the text
				src.renderer.chosenText.text = "";
				src.renderer.chosenText.visible = false;
			}
		}
	}

    RenderSubroutineChoices(card, choices) {
      //first, reset all
      for (var i = 0; i < this.subroutineChoices.length; i++) {
        this.subroutineChoices[i].visible = false;
      }
      //then set choices
      if (card != null) {
        for (var i = 0; i < choices.length; i++) {
          if (typeof choices[i].subroutine !== "undefined") {
            var subroutine = choices[i].subroutine;
            //create new sprite if needed
            if (i > this.subroutineChoices.length - 1) {
              var newSrChoice = new PIXI.Sprite(this.subroutineTexture);
              this.subroutineChoices.push(newSrChoice);
              newSrChoice.anchor.set(0.5, 0.5);
              //apply click callback if provided
              newSrChoice.interactive = true;
              newSrChoice.pointerover = function (mouseData) {
                this.tint = BoardPalette.select; //purple (by our convention this means 'will immediately activate')
              };
              newSrChoice.pointerout = function (mouseData) {
                this.tint = BoardPalette.available; //white (by our convention this means 'an active choice')
              };
              newSrChoice.on("pointerdown", function () {
                this.tint = BoardPalette.select; //purple
                //});  //pointerout and pointerupoutside don't seem to be firing properly so this (firing on pointerdown with a delay) is my current solution
                var srchosen = this.subroutine;
                setTimeout(function () {
                  //newSrChoice.on('pointerup', function() {
                  if (ResolveClick(srchosen)) {
                    //hide all
                    for (
                      var j = 0;
                      j < cardRenderer.subroutineChoices.length;
                      j++
                    ) {
                      cardRenderer.subroutineChoices[j].visible = false;
                    }
                    Render();
                  }
                }, 100);
              });
              //extra to support touch
              newSrChoice.on("pointerupoutside", newSrChoice.pointerout);
            }
            this.subroutineChoices[i].subroutine = subroutine;
            card.renderer.sprite.addChild(this.subroutineChoices[i]);
            this.subroutineChoices[i].x = 10; //centre in correct area of card
            this.subroutineChoices[i].visible = true;
            this.subroutineChoices[i].tint = BoardPalette.available; //white by default
          }
        }
      }
    }
  },
};

//some utility variables and functions
var pixi_draggingData = null;
var pixi_draggingCard = null;
var pixi_mouseStart = { x: 0, y: 0 };
var pixi_mousePosition = { x: 0, y: 0 };
var pixi_holdTimeout = 0; //0 = timeout successful, -1 = ignore timeout, > 0 = timeout running
var pixi_holdCard = null; //for touch and hold
var pixi_holdZoom = false; //for touch to distinguish between lift-to-top and zoom
var pixi_subroutineDelay = 0; //to help prevent unwanted card unzoom when selecting subroutines

function pixi_onDragStart(event) {
  cardRenderer.MarkStateDirty();
  pixi_holdCard = this.card;
  pixi_holdZoom = false;
  //note this is all in the context of sprite
  if (event.data.pointerType == "touch") {
    //touch (left-click is "mouse")
    pixi_holdCard.ToggleZoom(); //bring to front
    //start a timeout to detect hold-to-zoom with touch
    pixi_holdTimeout = setTimeout(function () {
      if (pixi_holdCard != null) {
        if (pixi_holdCard.faceUp || pixi_holdCard.canView) {
          pixi_holdZoom = true;
          pixi_holdCard.hover = false;
          pixi_holdCard.UpdateGlow();
        }
      }
      pixi_holdTimeout = 0;
    }, Number(AnraPrefs.get("longPress")) || 200); //Settings › Play › Long-press
  }

  pixi_mousePosition = event.data.getLocalPosition(this.parent);
  pixi_mouseStart = pixi_mousePosition;

  if (this.card.availability < 1) return; //1+ means available to click

  //if the card was zoomed, restore its position (it may have been adjusted due to edge of screen)
  pixi_holdCard.sprite.x = pixi_holdCard.storedPosition.x;
  pixi_holdCard.sprite.y = pixi_holdCard.storedPosition.y;

  if (this.card.availability != 2) return; //2 is dragging
  if (typeof DragFx !== "undefined") DragFx.Press(this.card, pixi_mousePosition);

  // store a reference to the data (in 'this' i.e. the sprite)
  // the reason for this is because of multitouch
  // we could track the movement of this particular touch
  // (not currently implemented, though)
  this.data = event.data;
  pixi_draggingData = this.data;
  //this.alpha = 0.5;
  this.dragging = true;
  pixi_draggingCard = this.card;
}

function pixi_onDragEnd(event) {
  cardRenderer.MarkStateDirty();
  if (pixi_holdCard !== null) {
    if (pixi_holdCard.zoomed) pixi_holdCard.ToggleZoom();
  }
  pixi_holdCard = null;
  pixi_holdZoom = false;
  //note this is all in the context of sprite
  pixi_mousePosition = event.data.getLocalPosition(this.parent);
  this.alpha = 1;
  //a card let go of goes home in a 200 ms rubber band, unless OnClick (next) drops it in place
  if (this.dragging && typeof DragFx !== "undefined") DragFx.Landing(this.card, "snapback");
  if (typeof DragFx !== "undefined" && DragFx.state.press === this.card) DragFx.Release();
  this.dragging = false;
  this.lifted = false;
  pixi_draggingCard = null;
  // set the interaction data to null
  this.data = null;
  pixi_draggingData = null;
}

function pixi_onDragMove(event) {
  //require a minimum distance
  pixi_mousePosition = event.data.getLocalPosition(this.parent);
  var diff = {
    x: pixi_mousePosition.x - pixi_mouseStart.x,
    y: pixi_mousePosition.y - pixi_mouseStart.y,
  };
  var sqDist = diff.x * diff.x + diff.y * diff.y;
  var tolerance = Number(AnraPrefs.get("tapTolerance")) || 32; //Settings › Play › Tap tolerance, px before a press is a drag
  if (sqDist < tolerance * tolerance) return;
  pixi_holdZoom = false;
  //note this is all in the context of sprite
  if (pixi_holdTimeout > 0) {
    clearTimeout(pixi_holdTimeout);
    pixi_holdTimeout = -1;
  } else if (pixi_holdCard != null) {
    pixi_holdTimeout = 1; //I'm not sure why this doesn't lead to a loop between this and the previous condition since this function is called repeatedly...but it's fine for now apparently
    pixi_holdCard.hover = true;
    pixi_holdCard.UpdateGlow();
  }

  if (this.dragging && !this.lifted) {
    this.lifted = true;
    PlayFeedback("lift", { x: EventX(this.card.card) });
  }
  if (this.dragging) {
    //the card chases the finger from its tick (dragfx.js); without it, it sits under the finger
    if (typeof DragFx !== "undefined") this.card.dragTo = { x: pixi_mousePosition.x, y: pixi_mousePosition.y };
    else {
      this.position.x = pixi_mousePosition.x;
      this.position.y = pixi_mousePosition.y;
    }
  }
}

function pixi_SqDistToPile(pile, player) {
  //player is used to determine offset
  //measure pythagorean distance to pile
  var mouse = cardRenderer.MousePosition();
  var pileX = 0.5 * (pile.xEnd + pile.xStart);
  var pileY = pile.yCards;
  //arbitrary offset to feel right
  if (player == runner) pileY -= 80;
  else pileY += 170; //this is not the centre of the pile (it's a bit above it)
  var diff = { x: mouse.x - pileX, y: mouse.y - pileY };
  var sqdist = diff.x * diff.x + diff.y * diff.y;
  return sqdist;
}

var pixi_playY = 180;
function pixi_playThreshold(cardToPlay) {
  if (cardToPlay != null) {
	var pile = null;
    if (executingCommand == "trash" || executingCommand == "discard") {
	  //trash before install or discard at end of turn
      if (cardToPlay.card.player == corp) pile = corp.archives;
      else if (cardToPlay.card.player == runner) pile = runner.heap;
	}
	else if (typeof currentPhase.text != 'undefined' 
	  && typeof currentPhase.text.continue != 'undefined'
	  && currentPhase.text.continue == 'Drag to your stack') pile = runner.stack;
    if (pile) {
      return pixi_SqDistToPile(pile, cardToPlay.card.player) < 50000; //arbitrary to feel right
    } else if (
      activePlayer == corp &&
	  typeof phaseOptions.draw != 'undefined' &&
      cardToPlay.card == corp.RnD.cards[corp.RnD.cards.length - 1]
    ) {
      //corp drawing card
      return pixi_SqDistToPile(corp.RnD, corp) > 20000; //arbitrary to feel right
    }
    if (
      activePlayer == runner &&
	  typeof phaseOptions.draw != 'undefined' &&
      cardToPlay.card == runner.stack[runner.stack.length - 1]
    ) {
      //runner drawing card
      return pixi_SqDistToPile(runner.stack, runner) > 20000; //arbitrary to feel right
    }
    if (typeof cardToPlay.card.installOnlyOn === "function") {
      //install a card that needs to be hosted
      //check if any host is near enough to select (and determine closest in the process)
      var validHosts = ChoicesInstalledCards(
        null,
        cardToPlay.card.installOnlyOn
      ); //null means both players
      var closestHost = null;
      var closestSqDistance = 30000; //start with max distance
      for (var i = 0; i < validHosts.length; i++) {
        var xdiff = cardToPlay.sprite.x - validHosts[i].card.renderer.sprite.x;
        var ydiff = cardToPlay.sprite.y - validHosts[i].card.renderer.sprite.y;
        var sqDist = xdiff * xdiff + ydiff * ydiff;
        if (sqDist < closestSqDistance) {
          closestSqDistance = sqDist;
          closestHost = validHosts[i].card.renderer;
        }
      }
      //notify hosts of their closeness status
      for (var i = 0; i < validHosts.length; i++) {
        if (closestHost == validHosts[i].card.renderer)
          validHosts[i].card.renderer.isClosestHost = true;
        else validHosts[i].card.renderer.isClosestHost = false;
      }
      if (closestHost != null) return true;
      return false;
    }
    //maybe installing a corp card
    if (activePlayer == corp) {
      //installing?
      if (!CheckCardType(cardToPlay.card, ["operation"])) {
        for (var i = 0; i < validOptions.length; i++) {
          if (validOptions[i].card == cardToPlay.card) {
            if (MouseIsOverServer(validOptions[i].server)) return true;
          }
        }
        return false;
      }
    }
  }
  //nothing yet? maybe drag from hand to field
  var y = cardRenderer.MousePosition().y;
  if (activePlayer == corp) return y > pixi_playY;
  return y < cardRenderer.app.renderer.height - pixi_playY;
}
