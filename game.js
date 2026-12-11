/* Veggibrook — original lane-defense game. All code, art and sound are generated procedurally. */
(() => {
  'use strict';

  // ---------- Platform adapter (CrazyGames SDK v3 only on crazygames domains) ----------
  const Platform = {
    sdk: null, ready: false, loaded: false, sdkMute: false, adMute: false,
    init() {
      if (!/crazygames/.test(location.hostname)) return;
      const s = document.createElement('script');
      s.src = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
      s.onload = async () => {
        try {
          await window.CrazyGames.SDK.init(); this.sdk = window.CrazyGames.SDK; this.ready = true;
          if (this.loaded) { try { this.sdk.game.loadingStop(); } catch (e) {} }
          try {
            const st = this.sdk.game.settings; this.sdkMute = !!(st && st.muteAudio); Sound.apply();
            this.sdk.game.addSettingsChangeListener((ns) => { this.sdkMute = !!(ns && ns.muteAudio); Sound.apply(); });
          } catch (e) {}
        } catch (e) {}
      };
      document.head.appendChild(s);
    },
    loadingStop() { this.loaded = true; try { this.ready && this.sdk.game.loadingStop(); } catch (e) {} },
    gameplayStart() { try { this.ready && this.sdk.game.gameplayStart(); } catch (e) {} },
    gameplayStop() { try { this.ready && this.sdk.game.gameplayStop(); } catch (e) {} },
    happytime() { try { this.ready && this.sdk.game.happytime(); } catch (e) {} },
    midgame(done) {
      if (!this.ready) { done(); return; }
      let finished = false;
      const fin = () => { if (finished) return; finished = true; this.adMute = false; Sound.apply(); done(); };
      const to = setTimeout(fin, 4000);
      try {
        this.sdk.ad.requestAd('midgame', {
          adStarted: () => { clearTimeout(to); this.adMute = true; Sound.apply(); },
          adFinished: fin, adError: () => { clearTimeout(to); fin(); }
        });
      } catch (e) { clearTimeout(to); fin(); }
    }
  };
  Platform.init();

  // ---------- Ads (rewarded + interstitial), one config for all placements ----------
  const Ads = window.Ads || { rewarded: () => Promise.resolve(false), interstitial: () => Promise.resolve(), canShow: () => false, cooldownLeft: () => 0, configure() {} };
  Ads.configure({
    noAdsFirstSec: 90, interstitialGapSec: 180,
    placements: {
      win_x2:         { on: true },                                  // x2 coins after a won level
      continue:       { on: true },                                  // second chance after losing (once per level)
      shop_coins:     { on: true, cooldownSec: 300, dailyLimit: 12 }, // free coins in the shop
      daily_x2:       { on: true, dailyLimit: 1 },                   // double the daily gift
      try_plant:      { on: true, cooldownSec: 180, dailyLimit: 10 }, // try a not-yet-unlocked veggie for one level
      free_upgrade:   { on: true, cooldownSec: 900, dailyLimit: 6 },  // one free veggie level every 15 minutes
      between_levels: { on: true }                                   // interstitial, only between levels
    }
  });
  Ads.onPause = () => { Platform.adPlaying = true; Platform.adMute = true; Sound.apply(); };
  Ads.onResume = () => { Platform.adPlaying = false; Platform.adMute = false; Sound.apply(); lastT = performance.now(); };
  Ads.onMessage = (m) => showToast(m);

  const store = {
    get(k, d) { try { const v = localStorage.getItem('veggibrook_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('veggibrook_' + k, JSON.stringify(v)); } catch (e) {} }
  };

  // ---------- Sound ----------
  const Sound = {
    ctx: null, master: null, muted: store.get('muted', false), noiseBuf: null, last: {},
    ensure() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination); this.apply();
      const len = this.ctx.sampleRate * 0.4, b = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1);
      this.noiseBuf = b;
    },
    apply() { if (this.master) this.master.gain.value = (this.muted || Platform.sdkMute || Platform.adMute) ? 0 : 0.4; },
    toggle() { this.muted = !this.muted; store.set('muted', this.muted); this.apply(); },
    gate(k, ms) { const n = performance.now(); if (this.last[k] && n - this.last[k] < ms) return false; this.last[k] = n; return true; },
    tone(f, d, type = 'sine', v = 0.3, f2 = null, delay = 0) {
      if (!this.ctx) return; const t = this.ctx.currentTime + delay;
      const o = this.ctx.createOscillator(), gn = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
      gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(v, t + 0.01); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(gn); gn.connect(this.master); o.start(t); o.stop(t + d + 0.02);
    },
    noise(d, v = 0.2, freq = 1200, q = 1, delay = 0) {
      if (!this.ctx || !this.noiseBuf) return; const t = this.ctx.currentTime + delay;
      const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
      const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
      const gn = this.ctx.createGain(); gn.gain.setValueAtTime(v, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
      s.connect(f); f.connect(gn); gn.connect(this.master); s.start(t); s.stop(t + d + 0.02);
    },
    click() { this.tone(660, 0.06, 'triangle', 0.18, 880); },
    plant() { this.tone(300, 0.09, 'sine', 0.3, 520); this.noise(0.12, 0.12, 600, 0.8); this.tone(780, 0.08, 'triangle', 0.15, 1040, 0.06); },
    shoot() { if (this.gate('shoot', 60)) this.tone(520, 0.06, 'square', 0.06, 360); },
    plink() { if (this.gate('plink', 40)) this.tone(900 + Math.random() * 200, 0.05, 'triangle', 0.1, 600); },
    squish() { if (this.gate('squish', 50)) { this.noise(0.12, 0.15, 500 + Math.random() * 300, 2); this.tone(180, 0.1, 'sine', 0.12, 90); } },
    pop() { if (this.gate('pop', 40)) { this.tone(400 + Math.random() * 200, 0.12, 'sine', 0.3, 1200); this.noise(0.08, 0.15, 2000, 1); } },
    collect() { if (this.gate('col', 30)) { this.tone(1046, 0.08, 'sine', 0.22); this.tone(1568, 0.12, 'sine', 0.2, null, 0.05); } },
    munch() { if (this.gate('munch', 280)) { this.noise(0.07, 0.12, 900, 3); this.noise(0.07, 0.1, 700, 3, 0.1); } },
    boom() { this.noise(0.5, 0.45, 300, 0.6); this.tone(120, 0.4, 'sine', 0.4, 40); this.tone(900, 0.2, 'triangle', 0.15, 1800, 0.05); },
    freeze() { if (this.gate('frz', 90)) this.tone(1800, 0.12, 'sine', 0.08, 2600); },
    lob() { if (this.gate('lob', 80)) this.tone(240, 0.12, 'sine', 0.15, 420); },
    splat() { if (this.gate('splat', 60)) { this.noise(0.2, 0.25, 400, 1); this.tone(200, 0.15, 'sine', 0.15, 80); } },
    deny() { this.tone(200, 0.12, 'square', 0.08, 150); },
    ouch() { this.tone(500, 0.2, 'sawtooth', 0.1, 200); this.tone(380, 0.25, 'sawtooth', 0.08, 150, 0.12); },
    wave() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.18, null, i * 0.12)); },
    win() { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.22, null, i * 0.11)); },
    lose() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.2, null, i * 0.18)); },
    boss() { this.tone(110, 0.6, 'sawtooth', 0.15, 80); this.tone(165, 0.6, 'sawtooth', 0.1, 120, 0.1); }
  };

  // ---------- Canvas ----------
  const cv = document.getElementById('c'), g = cv.getContext('2d');
  const COVER = /[?&]cover/.test(location.search); // clean frame for store covers (no HUD)
  let W = 0, H = 0, DPR = 1;
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const ROWS = 5, COLS = 9;

  // ---------- Data ----------
  const PLANTS = {
    dewcap:  { name: 'Dewcap',        cost: 50,  cd: 6,  hp: 70,  desc: 'Makes dew drops' },
    carrot:  { name: 'Carrot Blaster', cost: 100, cd: 6,  hp: 70,  desc: 'Shoots seeds', rate: 1.45, dmg: 20 },
    cabbage: { name: 'Cabbage Block', cost: 50,  cd: 20, hp: 520, desc: 'Tough leafy wall' },
    bomb:    { name: 'Bomb Berry',    cost: 150, cd: 28, hp: 999, desc: 'Big juicy burst!' },
    frost:   { name: 'Frost Mint',    cost: 150, cd: 7,  hp: 70,  desc: 'Slows slimes', rate: 1.6, dmg: 16 },
    tomato:  { name: 'Tomato Lobber', cost: 175, cd: 8,  hp: 70,  desc: 'Splash over walls', rate: 2.4, dmg: 34 },
    corn:    { name: 'Corn Popper',   cost: 225, cd: 8,  hp: 80,  desc: 'Super fast kernels', rate: 0.62, dmg: 17 },
    bramble: { name: 'Bramble Mat',   cost: 100, cd: 10, hp: 1,   desc: 'Prickles walkers' },
    peatwin: { name: 'Pea Twins',     cost: 200, cd: 7,  hp: 75,  desc: 'Two seeds at once', rate: 1.45, dmg: 20 },
    potato:  { name: 'Potato Mine',   cost: 25,  cd: 20, hp: 60,  desc: 'Wakes up, then POP!' },
    garlic:  { name: 'Garlic Guard',  cost: 75,  cd: 14, hp: 320, desc: 'Slimes hop to another lane' },
    lettuce: { name: 'Lettuce Nurse', cost: 100, cd: 12, hp: 90,  desc: 'Heals veggies around it' },
    sunbloom:{ name: 'Sunny Bloom',   cost: 125, cd: 10, hp: 80,  desc: 'Makes BIG dew drops' },
    bean:    { name: 'Tall Bean',     cost: 125, cd: 24, hp: 1000, desc: 'Too tall to hop over' },
    chili:   { name: 'Chili Puff',    cost: 125, cd: 32, hp: 999, desc: 'Spicy puff clears a lane' },
    kiwi:    { name: 'Kiwi Spikes',   cost: 125, cd: 10, hp: 1,   desc: 'Extra-prickly carpet' },
    cactus:  { name: 'Cactus Poker',  cost: 175, cd: 8,  hp: 90,  desc: 'Needles pierce every slime', rate: 1.7, dmg: 24 },
    onion:   { name: 'Onion Whiff',   cost: 125, cd: 14, hp: 160, desc: 'Stinky! Pushes slimes back' },
    starfruit:{ name: 'Star Fruit',   cost: 150, cd: 8,  hp: 75,  desc: 'Shoots into 3 lanes', rate: 1.6, dmg: 18 },
    melon:   { name: 'Melon Lobber',  cost: 300, cd: 9,  hp: 80,  desc: 'Huge splashy melons', rate: 2.8, dmg: 75 },
    pumpkin: { name: 'Pumpkin Shell', cost: 125, cd: 20, hp: 650, desc: 'Cozy armor over a veggie' }
  };
  const UNLOCK_ORDER = ['dewcap', 'carrot', 'cabbage', 'bomb', 'frost', 'tomato', 'corn', 'bramble'];
  // later defenders open with new worlds (world 1 stays exactly as before)
  const LATE_UNLOCK = [['peatwin', 21], ['garlic', 24], ['lettuce', 28], ['sunbloom', 32], ['potato', 36], ['bean', 40], ['chili', 44], ['kiwi', 48],
    ['cactus', 52], ['onion', 56], ['starfruit', 60], ['melon', 70], ['pumpkin', 80]];
  const TRAPS = { bramble: 1, kiwi: 1 };          // lie flat: slimes walk over them
  const SHELLABLE = (p) => p && !TRAPS[p.type] && !['potato', 'bomb', 'chili', 'pumpkin'].includes(p.type) && !(p.shell > 0);
  // team slots: 8 covers all of world 1 (unchanged); +1 at level 40 and 70, or buy earlier (Seed Pouch)
  const slotsFor = (L) => 8 + Math.max(meta.slotBuy || 0, L >= 70 ? 2 : L >= 40 ? 1 : 0);
  const SLOT_COST = [1500, 4000];
  const nextLocked = (L) => { const n = LATE_UNLOCK.find(([k, at]) => at > L); return n ? n[0] : null; };
  const plantsForLevel = (L) => UNLOCK_ORDER.slice(0, Math.min(UNLOCK_ORDER.length, L + 1)).concat(LATE_UNLOCK.filter(([k, at]) => L >= at).map(([k]) => k));

  const ENEMIES = {
    gloop:    { hp: 190, spd: 0.24, bite: 38, r: 0.36, col: '#7ddc5a', dark: '#2f7a2a' },
    beetle:   { hp: 190, armor: 320, spd: 0.21, bite: 38, r: 0.36, col: '#5aa8ff', dark: '#1f4f9a' },
    zippy:    { hp: 110, spd: 0.48, bite: 30, r: 0.28, col: '#ff8ad0', dark: '#a8337a' },
    hopper:   { hp: 230, spd: 0.3, bite: 38, r: 0.36, col: '#ffb347', dark: '#a8581a' },
    splitter: { hp: 420, spd: 0.17, bite: 50, r: 0.45, col: '#b98cff', dark: '#5b2f9a' },
    king:     { hp: 3200, spd: 0.11, bite: 110, r: 0.62, col: '#c6e84a', dark: '#5f7a12' },
    shield:   { hp: 200, spd: 0.22, bite: 38, r: 0.36, col: '#e8e070', dark: '#7a7012', shield: 180 },
    balloon:  { hp: 170, spd: 0.26, bite: 34, r: 0.34, col: '#ffa0a0', dark: '#a03a4a', balloon: 70 },
    bouncy:   { hp: 220, spd: 0.32, bite: 36, r: 0.34, col: '#ffb070', dark: '#a8501a' },
    mama:     { hp: 520, spd: 0.14, bite: 46, r: 0.5, col: '#a8f0b0', dark: '#2a7a4a' },
    ice:      { hp: 240, spd: 0.22, bite: 34, r: 0.36, col: '#bfefff', dark: '#3a7ab0' },
    ghost:    { hp: 230, spd: 0.25, bite: 36, r: 0.36, col: '#f4f4ff', dark: '#7a7ab0' },
    gummy:    { hp: 330, spd: 0.21, bite: 40, r: 0.38, col: '#ff8ac8', dark: '#a02a6a' }
  };
  // world 1 keeps its five slimes; new ones join from world 2 on
  const ENEMY_UNLOCK = { gloop: 1, beetle: 2, zippy: 3, hopper: 4, splitter: 5, shield: 23, balloon: 27, bouncy: 38, mama: 45, ice: 53, ghost: 67, gummy: 88 };
  const ENEMY_NAMES = { gloop: 'Gloop', beetle: 'Acorn Beetle', zippy: 'Zippy', hopper: 'Hopper', splitter: 'Splitter', shield: 'Leaf Shield', balloon: 'Balloon Slime', bouncy: 'Bouncy Ball', mama: 'Mama Gloop', ice: 'Frosty', ghost: 'Ghosty', gummy: 'Gummy', king: 'Boss' };
  const ENEMY_TIPS = {
    shield: 'Its leaf blocks seeds. Tomato and Melon lob right over it!',
    balloon: 'Floats over your veggies! Corn, Star Fruit and Cactus pop the balloon.',
    bouncy: 'Bounces over TWO veggies. A Tall Bean stops it!',
    mama: 'Brings little baby slimes. Stop her quickly!',
    ice: 'Cold bites can freeze a veggie for a moment. Lettuce Nurse helps!',
    ghost: 'Too see-through to hit far away. Get ready when it comes closer!',
    gummy: 'Heals itself when nobody hits it. Keep the seeds coming!'
  };
  const BOSS_TIPS = ['', 'Its spores make veggies sleepy for a moment.', 'Sometimes it rolls forward really fast!', 'Freezes a few veggies with a snowy puff.', 'Vanishes for a moment — seeds fly right through!', 'Heals the slimes around her. Bring big hitters!'];
  const BOSS_NAMES = ['King Gloop', 'Mushroom Mega', 'Pumpkin Rolly', 'Snow Blob', 'Moon Jelly', 'Candy Queen'];
  const BOSS_LOOK = [['#c6e84a', '#5f7a12'], ['#ff8a7a', '#8a2a20'], ['#ffb04a', '#8a4a08'], ['#e8f6ff', '#4a7aa8'], ['#c8a8ff', '#4a2a8a'], ['#ffa8e0', '#8a2a6a']];
  const BOSS_SUMMON = ['gloop', 'gloop', 'bouncy', 'ice', 'ghost', 'gummy'];
  const NLEVELS = 101;
  // 6 worlds; a boss every 10 levels (+ an early intro boss on 6), grand finale on 101
  const WORLDS = [
    { name: 'Sunny Patch',       from: 1,  to: 20,  sky: ['#8fdc6a', '#4e9f3e'], lawn: ['#7fd05a', '#6fc24c'], edge: '#2f6f28', path: '#c89a5e', tint: null,                      dew: 1 },
    { name: 'Mushroom Woods',    from: 21, to: 35,  sky: ['#7cc79a', '#2f7a5a'], lawn: ['#74c47a', '#62b36a'], edge: '#1f5a3a', path: '#a8805a', tint: 'rgba(40,80,90,0.10)',  dew: 1 },
    { name: 'Pumpkin Fields',    from: 36, to: 50,  sky: ['#f0d27a', '#c08a3a'], lawn: ['#a8d05a', '#98c04c'], edge: '#6a5a20', path: '#d09a5a', tint: 'rgba(255,170,60,0.10)', dew: 1 },
    { name: 'Frosty Orchard',    from: 51, to: 65,  sky: ['#d8f0ff', '#8ab8d8'], lawn: ['#bfe6d0', '#acd8c0'], edge: '#4a7a8a', path: '#c8d8e8', tint: 'rgba(200,230,255,0.12)', dew: 1.25 },
    { name: 'Night Garden',      from: 66, to: 85,  sky: ['#3a4a8a', '#1a2050'], lawn: ['#5aa05a', '#4c904c'], edge: '#1a3a2a', path: '#7a6a5a', tint: 'rgba(20,20,80,0.22)',  dew: 1.45 },
    { name: 'Candy Greenhouse',  from: 86, to: 101, sky: ['#ffd0ec', '#d890c8'], lawn: ['#a8e8a0', '#98d890'], edge: '#7a3a6a', path: '#f0b8d8', tint: 'rgba(255,190,230,0.10)', dew: 1.1 }
  ];
  const worldOf = (L) => WORLDS.findIndex(w => L >= w.from && L <= w.to);
  const BOSS_LEVELS = Array.from({ length: NLEVELS }, (_, i) => i + 1).filter(L => L === 6 || L % 10 === 0 || L === NLEVELS);
  const levelMul = (L) => L <= 12 ? 1 + (L - 1) * 0.07 : 1.77 + (L - 12) * 0.025;

  // ---------- Meta progress ----------
  const meta = {
    unlocked: store.get('unlocked', 1), stars: store.get('stars', []), coins: store.get('coins', 0),
    upg: store.get('upg', { dew: 0, dmg: 0, hp: 0, cd: 0 }), seenHelp: store.get('help', false),
    slotBuy: store.get('slotBuy', 0), squad: store.get('squad', []), plv: store.get('plv', {}), seen: store.get('seen', {}),
    save() { store.set('unlocked', this.unlocked); store.set('stars', this.stars); store.set('coins', this.coins); store.set('upg', this.upg); store.set('help', this.seenHelp); store.set('slotBuy', this.slotBuy); store.set('squad', this.squad); store.set('plv', this.plv); store.set('seen', this.seen); }
  };
  if (meta.unlocked === 12 && (meta.stars[11] || 0) > 0) { meta.unlocked = 13; meta.save(); } // migration from the 12-level version
  const UPGRADES = [
    { id: 'dew', name: 'Morning Dew', desc: '+25 starting dew' },
    { id: 'dmg', name: 'Sharp Seeds', desc: '+15% veggie damage' },
    { id: 'hp',  name: 'Thick Leaves', desc: '+20% veggie health' },
    { id: 'cd',  name: 'Quick Sprout', desc: '-10% planting cooldown' }
  ];
  const upCost = (lv) => 80 + lv * 70;
  // per-veggie levels: Lv 1..8, each step +12% power and health (generators: faster drops)
  const PMAX = 8;
  const plv = (k) => (meta.plv[k] || 0);
  const pMul = (k) => 1 + plv(k) * 0.12;
  const pCost = (k) => [120, 240, 420, 650, 950, 1300, 1750][plv(k)] || 0;
  const todayStr = () => new Date().toISOString().slice(0, 10);
  const daily = store.get('daily', { day: '', claimed: false, doubled: false });
  if (daily.day !== todayStr()) { daily.day = todayStr(); daily.claimed = false; daily.doubled = false; }
  const dailyAmount = () => 60 + meta.unlocked * 10;
  const shopAdAmount = () => 50 + meta.unlocked * 15;
  const MAXUP = 10;

  // ---------- Game state ----------
  let state = 'menu';
  let level = 1, G = null, sel = null, speed = 1, t = 0, paused = false;
  const plants = [], enemies = [], shots = [], drops = [], parts = [], floats = [];
  let cards = [], buttons = [], lay = null, toast = null, shake = 0, menuT = 0;
  let deathCount = 0, levelPage = 0, lastSquad = null;

  // Team picking: the squad screen appears only when there are more veggies than slots (never in world 1)
  function enemiesOfLevel(L) { const s = new Set(); for (const e of buildSchedule(L)) if (e.type) s.add(e.type); return [...s]; }
  function recommend(L, pool, n) {
    const en = enemiesOfLevel(L);
    const want = ['dewcap', 'sunbloom', 'peatwin', 'carrot', en.includes('hopper') && pool.includes('bean') ? 'bean' : 'cabbage'];
    if (en.includes('beetle')) want.push('tomato', 'melon');
    if (en.includes('zippy')) want.push('frost');
    if (en.includes('king')) want.push('bomb', 'chili');
    if (en.includes('balloon')) want.splice(4, 0, 'corn', 'starfruit', 'cactus');
    if (en.includes('shield')) want.push('melon', 'tomato');
    if (en.includes('ice')) want.push('lettuce');
    want.push('corn', 'melon', 'cactus', 'tomato', 'starfruit', 'frost', 'bomb', 'chili', 'potato', 'lettuce', 'pumpkin', 'garlic', 'onion', 'kiwi', 'bramble', 'cabbage', 'bean');
    const out = [];
    for (const k of want) if (pool.includes(k) && !out.includes(k)) out.push(k);
    for (const k of pool) if (!out.includes(k)) out.push(k);
    return out.slice(0, n);
  }
  let squadL = 1, squadSel = [], squadPool = [], squadTry = null, squadInfo = null;
  function startLevel(L) {
    const pool = plantsForLevel(L), n = slotsFor(L);
    if (pool.length <= n) { newLevel(L); return; }
    squadL = L; squadPool = pool; squadTry = null; squadInfo = null;
    squadSel = (meta.squad || []).filter(k => pool.includes(k)).slice(0, n);
    if (squadSel.length < n) for (const k of recommend(L, pool, n)) if (squadSel.length < n && !squadSel.includes(k)) squadSel.push(k);
    squadSel.sort((a, b) => pool.indexOf(a) - pool.indexOf(b));
    if (lastSquad && lastSquad.L === L && lastSquad.tryK) squadTry = lastSquad.tryK;
    setState('squad');
  }
  function newLevel(L, squad, tryK) {
    level = L; plants.length = 0; enemies.length = 0; shots.length = 0; drops.length = 0; parts.length = 0; floats.length = 0;
    const avail = (squad && squad.length ? squad.slice() : plantsForLevel(L).slice(0, slotsFor(L)));
    if (tryK && !avail.includes(tryK)) avail.push(tryK);
    lastSquad = { L, squad: squad || null, tryK: tryK || null };
    G = {
      dew: 50 + meta.upg.dew * 25 + (L === 1 ? 100 : L <= 3 ? 25 : 0), hearts: 3, time: 0, spawnIdx: 0, schedule: buildSchedule(L),
      cds: Object.fromEntries(avail.map(k => [k, 0])), avail, skyT: 6, won: false, lost: false, endT: 0,
      bannerT: 0, banner: '', help: L === 1 ? 0 : -1, killed: 0, bossAlive: false, world: worldOf(L)
    };
    if (bgWorld !== G.world) { bgWorld = G.world; bgCache = null; }
    layout();
    G.total = G.schedule.length;
    sel = null; speed = 1; paused = false;
    setState('play');
    Platform.gameplayStart();
    showBanner(L === 1 ? 'Protect the garden!' : L === WORLDS[G.world].from ? WORLDS[G.world].name + '!' : 'Level ' + L);
  }

  function buildSchedule(L) {
    const rand = mulberry(L * 7919 + 13);
    const Math = { random: rand, floor: (x) => globalThis.Math.floor(x), min: globalThis.Math.min, max: globalThis.Math.max };
    const rnd = (a, b) => a + rand() * (b - a);
    const types = Object.keys(ENEMY_UNLOCK).filter(k => ENEMY_UNLOCK[k] <= L);
    const lanes = L === 1 ? [1, 2, 3] : [0, 1, 2, 3, 4];
    const list = [];
    let tm = L === 1 ? 32 : 22;
    const n = 7 + Math.min(L, 12) * 3 + Math.floor(Math.max(0, L - 12) * 0.25);
    for (let i = 0; i < n; i++) {
      const frac = i / n;
      let type = 'gloop';
      if (types.length > 1 && Math.random() < 0.25 + frac * 0.45) type = types[1 + Math.floor(Math.random() * (types.length - 1))];
      list.push({ t: tm, type, row: lanes[Math.floor(Math.random() * lanes.length)] });
      tm += lerp(L === 1 ? 14 : 10, L === 1 ? 7 : 4, frac) * rnd(0.8, 1.2);
      if (L >= 3 && i === Math.floor(n / 2)) { // mid wave
        list.push({ t: tm, flag: 'A big wave is coming!' });
        for (let k = 0; k < 3 + Math.floor(Math.min(L, 12) / 2) + Math.floor(Math.max(0, L - 12) / 15); k++) list.push({ t: tm + 3 + k * 0.9, type: k % 3 === 0 ? (types[types.length - 1]) : 'gloop', row: lanes[Math.floor(Math.random() * lanes.length)] });
        tm += 14;
      }
    }
    tm += 6;
    list.push({ t: tm, flag: L === NLEVELS ? 'All the Bosses are here!' : BOSS_LEVELS.includes(L) ? BOSS_NAMES[Math.max(0, WORLDS.findIndex(w => L >= w.from && L <= w.to))] + ' approaches!' : 'Final wave!' });
    const fin = 4 + Math.min(L, 12) + Math.floor(Math.max(0, L - 12) / 8);
    for (let k = 0; k < fin; k++) list.push({ t: tm + 3 + k * 1.1, type: k % 2 ? types[Math.floor(Math.random() * types.length)] : 'gloop', row: lanes[k % lanes.length] });
    if (BOSS_LEVELS.includes(L)) list.push({ t: tm + 5, type: 'king', row: 2 });
    if (L === NLEVELS) { list.push({ t: tm + 14, type: 'king', row: 0, boss: 2 }); list.push({ t: tm + 14, type: 'king', row: 4, boss: 4 }); }
    return list.sort((a, b) => a.t - b.t);
  }

  function setState(s) {
    const wasPlay = state === 'play'; state = s;
    if (wasPlay && s !== 'play') Platform.gameplayStop();
    if (!wasPlay && s === 'play' && G) Platform.gameplayStart();
  }
  function showBanner(txt) { G.banner = txt; G.bannerT = 2.6; }
  function showToast(txt) { toast = { txt, t: 2.2 }; }

  // ---------- Layout ----------
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    layout(); bgCache = null;
  }
  function layout() {
    const portrait = H > W * 1.05;
    const pad = Math.max(6, Math.min(W, H) * 0.015);
    const nCards = 9;
    let L = { portrait, pad };
    if (!portrait) {
      const top = clamp(H * 0.16, 62, 112);
      L.top = top;
      L.cell = Math.min((W - pad * 2) / 9.9, (H - top - pad * 2) / 5.15);
      L.bw = L.cell * 9; L.bh = L.cell * 5;
      L.bx = Math.max(pad + L.cell * 0.6, (W - L.bw) / 2 + L.cell * 0.15); L.by = top + (H - top - L.bh) / 2;
      const cw = Math.min(top * 0.86, (W * 0.72) / nCards);
      L.cardW = cw; L.cardH = Math.min(top - pad * 1.6, cw * 1.28);
      L.cardsX = pad + 120 * Math.min(1, top / 90); L.cardsY = (top - L.cardH) / 2; L.cardRows = 1;
      L.dewX = pad; L.dewY = top / 2;
    } else {
      const top = clamp(H * 0.075, 48, 74);
      const nC = (G && G.avail ? G.avail.length : 8) + 1;
      const cols = Math.max(5, Math.ceil(nC / 2)), rows = 2;
      const cw = Math.min((W - pad * 2) / cols - 6, 80);
      const chh = cw * 0.98;
      const bottom = rows * (chh + 6) + pad * 1.5;
      L.top = top; L.bottom = bottom;
      L.cell = Math.min((W - pad * 2) / 5.1, (H - top - bottom - pad) / 9.35);
      L.bw = L.cell * 5; L.bh = L.cell * 9;
      L.bx = (W - L.bw) / 2; L.by = top + (H - top - bottom - L.bh) / 2 + L.cell * 0.35;
      L.cardW = cw; L.cardH = chh; L.cardRows = rows; L.cardCols = cols;
      L.cardsX = (W - (cols * (cw + 6) - 6)) / 2; L.cardsY = H - bottom + pad * 0.5;
      L.dewX = pad; L.dewY = top / 2;
    }
    lay = L;
  }
  // lane coordinates -> screen. x in cells from the house side (0) toward the slime side (9)
  function scr(row, x) {
    if (!lay.portrait) return [lay.bx + x * lay.cell, lay.by + (row + 0.5) * lay.cell];
    return [lay.bx + (row + 0.5) * lay.cell, lay.by + (9 - x) * lay.cell];
  }
  function cellAt(px, py) {
    let row, col;
    if (!lay.portrait) { col = Math.floor((px - lay.bx) / lay.cell); row = Math.floor((py - lay.by) / lay.cell); }
    else { row = Math.floor((px - lay.bx) / lay.cell); col = 8 - Math.floor((py - lay.by) / lay.cell); }
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return null;
    return { row, col };
  }

  // ---------- Drawing helpers ----------
  function rr(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function txt(s, x, y, size, col = '#fff', align = 'center', stroke = 'rgba(30,40,20,0.85)', weight = 900) {
    g.font = `${weight} ${size}px "Trebuchet MS", system-ui, sans-serif`; g.textAlign = align; g.textBaseline = 'middle';
    if (stroke) { g.lineJoin = 'round'; g.lineWidth = Math.max(2, size * 0.18); g.strokeStyle = stroke; g.strokeText(s, x, y); }
    g.fillStyle = col; g.fillText(s, x, y);
  }
  function rg(x, y, r, c1, c2) { const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.1); gr.addColorStop(0, c1); gr.addColorStop(1, c2); return gr; }
  function shadow(w = 34, y = 34) { g.fillStyle = 'rgba(20,50,10,0.25)'; g.beginPath(); g.ellipse(0, y, w, w * 0.32, 0, 0, TAU); g.fill(); }
  function eyes(x, y, sp, r, blink, look = 0.2, angry = false) {
    for (const s of [-1, 1]) {
      const ex = x + s * sp;
      g.fillStyle = '#fff'; g.strokeStyle = '#2a1d10'; g.lineWidth = 2.5;
      g.beginPath(); g.ellipse(ex, y, r * 0.85, r * (blink ? 0.12 : 1), 0, 0, TAU); g.fill(); g.stroke();
      if (!blink) {
        g.fillStyle = '#1b1410'; g.beginPath(); g.arc(ex + look * r * 0.4, y + r * 0.12, r * 0.5, 0, TAU); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(ex + look * r * 0.4 - r * 0.18, y - r * 0.12, r * 0.18, 0, TAU); g.fill();
      }
      if (angry) { g.strokeStyle = '#2a1d10'; g.lineWidth = 3; g.beginPath(); g.moveTo(ex - r * 0.8 * s - s * 2, y - r * 1.25); g.lineTo(ex + r * 0.7 * s, y - r * 0.85); g.stroke(); }
    }
  }
  function cheeks(x, y, sp, r = 5) { g.fillStyle = 'rgba(255,110,120,0.45)'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(x + s * sp, y, r, r * 0.6, 0, 0, TAU); g.fill(); } }
  function smile(x, y, w, open = 0) {
    g.strokeStyle = '#2a1d10'; g.lineWidth = 2.8; g.lineCap = 'round';
    if (open > 0) { g.fillStyle = '#7a2626'; g.beginPath(); g.ellipse(x, y + 2, w * 0.55, w * 0.45 * open + 1, 0, 0, TAU); g.fill(); g.stroke(); }
    else { g.beginPath(); g.arc(x, y - w * 0.3, w * 0.6, 0.25 * Math.PI, 0.75 * Math.PI); g.stroke(); }
  }
  function blinkOf(seed) { const p = (t * 0.37 + seed * 7.3) % 4.2; return p < 0.12; }

  // ---------- Plant sprites (drawn in a 100-unit cell space, origin at cell centre) ----------
  function drawPlant(type, p, icon = false) {
    const tt = icon ? menuT : t;
    const seed = p ? p.seed : 0.3;
    const br = Math.sin(tt * 2.6 + seed * 9) * 0.035;                     // breathing
    let sq = p && p.kick > 0 ? p.kick : 0;                                   // shoot squash
    const blink = blinkOf(seed);
    const hurt = p && p.hurtT > 0;
    g.save();
    if (!icon) shadow(type === 'bramble' ? 40 : 30, 34);
    g.scale(1 + sq * 0.12 - br * 0.5, 1 - sq * 0.12 + br);
    g.translate(0, (1 - (1 - sq * 0.12 + br)) * 30);
    if (hurt) g.translate(Math.sin(t * 60) * 2, 0);
    const shelled = p && p.shell > 0;
    if (shelled) { pumpkinBody(0, 8, 1.22, 1 - p.shell / p.shellMax, true); g.save(); g.translate(0, -6); g.scale(0.82, 0.82); }
    switch (type) {
      case 'dewcap': {
        const glow = p ? clamp(1 - p.timer / 1.2, 0, 1) : 0;
        if (glow > 0) { g.fillStyle = `rgba(140,230,255,${glow * 0.45})`; g.beginPath(); g.arc(0, -12, 46, 0, TAU); g.fill(); }
        g.fillStyle = rg(0, 14, 22, '#fff8e6', '#e6c99a'); g.strokeStyle = '#6b4b25'; g.lineWidth = 3.5;
        rr(-17, -6, 34, 42, 14); g.fill(); g.stroke();
        g.fillStyle = rg(0, -20, 46, '#8ff0ff', '#1f8fc4'); g.beginPath();
        g.moveTo(-42, -6); g.quadraticCurveTo(-44, -44, 0, -46); g.quadraticCurveTo(44, -44, 42, -6); g.quadraticCurveTo(0, 4, -42, -6); g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.9)';
        [[-22, -24, 7], [6, -34, 6], [24, -18, 5], [-4, -18, 4]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); });
        eyes(0, 12, 8, 6, blink, 0.1); cheeks(0, 22, 12, 4); smile(0, 24, 8);
        break;
      }
      case 'carrot': {
        g.fillStyle = '#4fbf3a'; g.strokeStyle = '#1f5f18'; g.lineWidth = 3;
        for (const a of [-0.5, 0, 0.5]) { g.save(); g.translate(0, -34); g.rotate(a + Math.sin(tt * 3 + a) * 0.08); g.beginPath(); g.ellipse(0, -14, 7, 16, 0, 0, TAU); g.fill(); g.stroke(); g.restore(); }
        g.fillStyle = rg(-4, -6, 40, '#ffc06a', '#f06a12'); g.strokeStyle = '#8a3a08'; g.lineWidth = 3.5;
        g.beginPath(); g.moveTo(-26, -30); g.quadraticCurveTo(-30, 10, -4, 38); g.quadraticCurveTo(0, 42, 4, 38); g.quadraticCurveTo(30, 10, 26, -30); g.quadraticCurveTo(0, -40, -26, -30); g.fill(); g.stroke();
        g.strokeStyle = 'rgba(138,58,8,0.5)'; g.lineWidth = 2.5;
        [[-16, 8, -6], [10, 18, 16], [-8, 26, 2]].forEach(([x1, y, x2]) => { g.beginPath(); g.moveTo(x1, y); g.lineTo(x2, y + 2); g.stroke(); });
        eyes(0, -14, 10, 7, blink, lay && lay.portrait ? 0 : 0.6); cheeks(0, -3, 15, 4.5);
        smile(4, 2, 8, sq > 0.2 ? 0.9 : 0);
        // little seed nozzle
        g.fillStyle = '#ffd27a'; g.strokeStyle = '#8a3a08'; g.lineWidth = 2.5; g.beginPath(); g.arc(22, -10, 6, 0, TAU); g.fill(); g.stroke();
        break;
      }
      case 'cabbage': {
        const dmg = p ? 1 - p.hp / p.maxHp : 0;
        g.fillStyle = rg(0, 0, 44, '#d6ff9e', '#4caf3a'); g.strokeStyle = '#1f5f18'; g.lineWidth = 3.5;
        g.beginPath(); g.arc(0, 2, 38, 0, TAU); g.fill(); g.stroke();
        g.strokeStyle = 'rgba(31,95,24,0.55)'; g.lineWidth = 2.5;
        for (const a of [-1.1, -0.4, 0.4, 1.1]) { g.beginPath(); g.moveTo(0, 36); g.quadraticCurveTo(Math.sin(a) * 50, 0, Math.sin(a) * 28, -32); g.stroke(); }
        g.fillStyle = rg(0, -8, 30, '#eaffc6', '#7fd35a'); g.strokeStyle = '#1f5f18'; g.lineWidth = 3;
        g.beginPath(); g.ellipse(0, -2, 22, 26, 0, 0, TAU); g.fill(); g.stroke();
        if (dmg > 0.35) { g.fillStyle = '#fff3d6'; g.strokeStyle = '#a88a5a'; g.lineWidth = 2; g.save(); g.translate(20, -18); g.rotate(0.6); rr(-12, -5, 24, 10, 3); g.fill(); g.stroke(); g.restore(); }
        if (dmg > 0.7) { g.fillStyle = '#2f7a2a'; g.beginPath(); g.arc(-30, 10, 9, 0, TAU); g.fill(); }
        eyes(0, -8, 9, 6.5, blink || dmg > 0.7, 0.3); cheeks(0, 4, 14, 4); smile(0, 10, 8, dmg > 0.5 ? 0.5 : 0);
        break;
      }
      case 'bomb': {
        const fuse = p ? p.fuse : -1; const swell = fuse >= 0 ? (1 - fuse / 0.9) * 0.25 + Math.sin(t * 40) * 0.03 : 0;
        g.scale(1 + swell, 1 + swell);
        if (fuse >= 0 && Math.floor(t * 12) % 2) { g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(0, 0, 46, 0, TAU); g.fill(); }
        g.fillStyle = rg(0, 2, 40, '#ff8ab8', '#b0124f'); g.strokeStyle = '#5e0626'; g.lineWidth = 3.5;
        g.beginPath(); g.arc(0, 4, 34, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.35)'; [[-14, -10], [12, -14], [18, 10], [-18, 14], [0, 20]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 3.2, 0, TAU); g.fill(); });
        g.fillStyle = '#4fbf3a'; g.strokeStyle = '#1f5f18'; g.lineWidth = 3;
        g.beginPath(); g.ellipse(-9, -32, 12, 6, -0.5, 0, TAU); g.fill(); g.stroke(); g.beginPath(); g.ellipse(9, -32, 12, 6, 0.5, 0, TAU); g.fill(); g.stroke();
        eyes(0, -2, 10, 7, false, 0.3, true); smile(0, 16, 9, fuse >= 0 ? 1 : 0.4);
        break;
      }
      case 'frost': {
        g.fillStyle = 'rgba(200,250,255,0.4)'; g.beginPath(); g.arc(0, -4, 44, 0, TAU); g.fill();
        g.fillStyle = '#58c08a'; g.strokeStyle = '#1c6a48'; g.lineWidth = 3;
        for (const a of [-1.2, -0.6, 0.6, 1.2]) { g.save(); g.translate(0, 14); g.rotate(a + Math.sin(tt * 2 + a) * 0.05); g.beginPath(); g.ellipse(0, -30, 11, 22, 0, 0, TAU); g.fill(); g.stroke(); g.restore(); }
        g.fillStyle = rg(0, -2, 32, '#e6fff6', '#7fe0c8'); g.strokeStyle = '#1c6a48'; g.lineWidth = 3.5;
        g.beginPath(); g.ellipse(0, 2, 26, 30, 0, 0, TAU); g.fill(); g.stroke();
        g.strokeStyle = 'rgba(28,106,72,0.4)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 30); g.lineTo(0, -26); g.stroke();
        g.fillStyle = '#fff'; for (let i = 0; i < 3; i++) { const a = tt * 1.5 + i * 2.1; g.save(); g.translate(Math.cos(a) * 34, -6 + Math.sin(a) * 26); g.rotate(a); g.fillRect(-1, -5, 2, 10); g.fillRect(-5, -1, 10, 2); g.restore(); }
        eyes(0, -6, 9, 6.5, blink, 0.5); cheeks(0, 6, 14, 4); smile(0, 12, 7, sq > 0.2 ? 0.8 : 0);
        break;
      }
      case 'tomato': {
        g.fillStyle = '#3f9f34'; g.strokeStyle = '#1f5f18'; g.lineWidth = 3;
        g.beginPath(); g.ellipse(-20, 30, 18, 7, -0.2, 0, TAU); g.fill(); g.stroke(); g.beginPath(); g.ellipse(20, 30, 18, 7, 0.2, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = rg(0, 0, 40, '#ff9a7a', '#d62a1a'); g.strokeStyle = '#6e0f08'; g.lineWidth = 3.5;
        g.beginPath(); g.ellipse(0, 2, 36, 31, 0, 0, TAU); g.fill(); g.stroke();
        g.strokeStyle = 'rgba(110,15,8,0.35)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-12, -26); g.quadraticCurveTo(-18, 2, -10, 30); g.stroke(); g.beginPath(); g.moveTo(12, -26); g.quadraticCurveTo(18, 2, 10, 30); g.stroke();
        g.fillStyle = '#4fbf3a'; g.strokeStyle = '#1f5f18'; g.lineWidth = 2.5;
        g.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * TAU / 5; g.lineTo(Math.cos(a) * 14, -28 + Math.sin(a) * 6); g.lineTo(Math.cos(a + 0.6) * 5, -28 + Math.sin(a + 0.6) * 3); } g.closePath(); g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.ellipse(-16, -10, 6, 10, 0.5, 0, TAU); g.fill();
        eyes(0, -2, 11, 7, blink, 0.4); cheeks(0, 10, 18, 5); smile(0, 16, 9, sq > 0.2 ? 1 : 0);
        break;
      }
      case 'corn': {
        g.fillStyle = '#7fcf4a'; g.strokeStyle = '#2f6f18'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(-6, 36); g.quadraticCurveTo(-40, 10, -30, -24); g.quadraticCurveTo(-18, 6, -4, 20); g.fill(); g.stroke();
        g.beginPath(); g.moveTo(6, 36); g.quadraticCurveTo(40, 10, 30, -24); g.quadraticCurveTo(18, 6, 4, 20); g.fill(); g.stroke();
        g.fillStyle = rg(0, -6, 36, '#fff3a0', '#f2b51a'); g.strokeStyle = '#8a5a08'; g.lineWidth = 3.5;
        g.beginPath(); g.ellipse(0, -4, 22, 38, 0, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = 'rgba(200,130,10,0.35)';
        for (let yy = -34; yy <= 26; yy += 9) for (let xx = -14; xx <= 14; xx += 9) { if ((xx * xx) / 400 + (yy * yy) / 1300 < 1) { g.beginPath(); g.arc(xx + ((yy / 9) % 2 ? 4 : 0), yy, 2.6, 0, TAU); g.fill(); } }
        eyes(0, -10, 8, 6.5, blink, 0.5); cheeks(0, 1, 13, 4); smile(0, 8, 7, sq > 0.2 ? 0.9 : 0);
        break;
      }
      case 'bramble': {
        g.strokeStyle = '#3d6a1f'; g.lineWidth = 7; g.lineCap = 'round';
        g.beginPath(); g.ellipse(0, 26, 40, 13, 0, 0, TAU); g.stroke();
        g.strokeStyle = '#6fae3a'; g.lineWidth = 4; g.beginPath(); g.ellipse(0, 26, 40, 13, 0, 0, TAU); g.stroke();
        g.fillStyle = '#f4f0d8'; g.strokeStyle = '#5e4a20'; g.lineWidth = 1.5;
        for (let i = 0; i < 12; i++) { const a = i * TAU / 12; const x = Math.cos(a) * 40, y = 26 + Math.sin(a) * 13; g.beginPath(); g.moveTo(x - 3, y); g.lineTo(x + Math.cos(a) * 7, y - 9); g.lineTo(x + 3, y); g.closePath(); g.fill(); g.stroke(); }
        g.fillStyle = '#ff7ab8'; [[-24, 20], [22, 32], [6, 15]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 4, 0, TAU); g.fill(); });
        if (icon) { eyes(0, 8, 8, 6, blink, 0); }
        else { eyes(0, 22, 7, 4.5, blink, 0); }
        break;
      }
      case 'peatwin': {
        g.fillStyle = '#4fbf3a'; g.strokeStyle = '#1f5f18'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(0, 38); g.quadraticCurveTo(-4, 10, 0, -6); g.stroke();
        g.beginPath(); g.ellipse(-16, 30, 16, 6, -0.3, 0, TAU); g.fill(); g.stroke(); g.beginPath(); g.ellipse(16, 30, 16, 6, 0.3, 0, TAU); g.fill(); g.stroke();
        for (const [ox, oy, ph] of [[-15, -10, 0], [15, -18, 1.7]]) {
          g.save(); g.translate(ox, oy + Math.sin(tt * 3 + ph) * 2);
          g.fillStyle = rg(-4, -6, 26, '#d8ffa0', '#58b830'); g.strokeStyle = '#1f5f18'; g.lineWidth = 3.2;
          g.beginPath(); g.arc(0, 0, 19, 0, TAU); g.fill(); g.stroke();
          g.fillStyle = '#3f9f2a'; g.beginPath(); g.ellipse(17, -2, 7, 6, 0, 0, TAU); g.fill(); g.stroke();
          g.fillStyle = '#1f5f18'; g.beginPath(); g.arc(19, -2, 3, 0, TAU); g.fill();
          eyes(-3, -4, 6, 4.5, blink, 0.6); cheeks(-3, 4, 9, 3); smile(-3, 7, 5, sq > 0.2 ? 0.9 : 0);
          g.restore();
        }
        break;
      }
      case 'potato': {
        const armed = !p || p.arm <= 0;
        g.fillStyle = 'rgba(110,70,30,0.45)'; g.beginPath(); g.ellipse(0, 30, 38, 10, 0, 0, TAU); g.fill();
        const up = armed ? 0 : 14;
        g.translate(0, up);
        g.fillStyle = rg(-6, -2, 36, '#f6d89a', '#b8843e'); g.strokeStyle = '#5a3a14'; g.lineWidth = 3.5;
        g.beginPath(); g.ellipse(0, 10, 30, 22, 0, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = 'rgba(90,58,20,0.35)'; [[-14, 14], [12, 18], [4, 4]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 2.6, 0, TAU); g.fill(); });
        if (armed) {
          g.strokeStyle = '#5a3a14'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, -12); g.lineTo(0, -26); g.stroke();
          g.fillStyle = Math.floor(tt * 3) % 2 ? '#ff4a4a' : '#ffb0b0'; g.beginPath(); g.arc(0, -28, 5, 0, TAU); g.fill();
          eyes(0, 6, 8, 6, blink, 0.2); cheeks(0, 16, 13, 4); smile(0, 20, 7, 0.6);
        } else {
          g.strokeStyle = '#5a3a14'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-12, 6); g.lineTo(-4, 6); g.moveTo(4, 6); g.lineTo(12, 6); g.stroke();
          txt('z', 22, -8 - (tt * 10 % 8), 14, '#fff', 'center', null, 800);
        }
        break;
      }
      case 'garlic': {
        const dmg = p ? 1 - p.hp / p.maxHp : 0;
        g.fillStyle = rg(-6, 0, 44, '#ffffff', '#e2d2ee'); g.strokeStyle = '#6a4a7a'; g.lineWidth = 3.5;
        g.beginPath(); g.moveTo(0, -36); g.bezierCurveTo(16, -28, 40, -10, 36, 14); g.bezierCurveTo(32, 40, -32, 40, -36, 14); g.bezierCurveTo(-40, -10, -16, -28, 0, -36); g.fill(); g.stroke();
        g.strokeStyle = 'rgba(140,90,170,0.45)'; g.lineWidth = 2.5;
        for (const a of [-20, 0, 20]) { g.beginPath(); g.moveTo(a * 0.3, -30); g.quadraticCurveTo(a * 1.3, 0, a * 0.9, 34); g.stroke(); }
        g.strokeStyle = '#4f9f3a'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, -36); g.quadraticCurveTo(5, -48, -3, -56 + Math.sin(tt * 3 + seed) * 2); g.stroke();
        eyes(0, 4, 10, 6.5, blink || dmg > 0.6, 0.3); cheeks(0, 16, 16, 4.5); smile(0, 20, 8, dmg > 0.4 ? 0.5 : 0);
        break;
      }
      case 'lettuce': {
        const heal = p ? p.kick : 0;
        if (heal > 0) { g.fillStyle = `rgba(150,255,140,${heal * 0.35})`; g.beginPath(); g.arc(0, 0, 52, 0, TAU); g.fill(); }
        for (let i = 0; i < 8; i++) {
          const a = i * TAU / 8 + Math.sin(tt * 2 + i) * 0.05;
          g.save(); g.rotate(a); g.fillStyle = i % 2 ? '#8fe05a' : '#6fcc44'; g.strokeStyle = '#2f7a1f'; g.lineWidth = 2.5;
          g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-22, -30, -6, -40); g.quadraticCurveTo(0, -46, 6, -40); g.quadraticCurveTo(22, -30, 0, 0); g.fill(); g.stroke(); g.restore();
        }
        g.fillStyle = rg(0, 0, 30, '#f2ffd8', '#a8e46a'); g.strokeStyle = '#2f7a1f'; g.lineWidth = 3;
        g.beginPath(); g.arc(0, 4, 24, 0, TAU); g.fill(); g.stroke();
        g.save(); g.translate(0, -34 - (heal > 0 ? 6 : 0)); g.fillStyle = '#ff6a8a'; g.strokeStyle = '#8a1a3a'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(0, 7); g.bezierCurveTo(-12, -2, -6, -12, 0, -5); g.bezierCurveTo(6, -12, 12, -2, 0, 7); g.fill(); g.stroke(); g.restore();
        eyes(0, 0, 8, 6, blink, 0.2); cheeks(0, 11, 13, 4); smile(0, 14, 7, heal > 0.3 ? 0.6 : 0);
        break;
      }
      case 'sunbloom': {
        const glow = p ? clamp(1 - p.timer / 1.2, 0, 1) : 0;
        if (glow > 0) { g.fillStyle = `rgba(255,230,120,${glow * 0.5})`; g.beginPath(); g.arc(0, -10, 52, 0, TAU); g.fill(); }
        g.strokeStyle = '#2f7a1f'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, 40); g.quadraticCurveTo(-6, 16, 0, -6); g.stroke();
        g.fillStyle = '#5fbf3a'; g.strokeStyle = '#1f5f18'; g.lineWidth = 2.5; g.beginPath(); g.ellipse(-16, 26, 14, 6, -0.4, 0, TAU); g.fill(); g.stroke(); g.beginPath(); g.ellipse(16, 22, 14, 6, 0.4, 0, TAU); g.fill(); g.stroke();
        g.save(); g.translate(0, -12); g.rotate(Math.sin(tt * 1.2 + seed) * 0.08);
        g.fillStyle = '#ffd23a'; g.strokeStyle = '#b07a08'; g.lineWidth = 2.5;
        for (let i = 0; i < 12; i++) { g.save(); g.rotate(i * TAU / 12); g.beginPath(); g.ellipse(0, -30, 8, 15, 0, 0, TAU); g.fill(); g.stroke(); g.restore(); }
        g.fillStyle = rg(0, 0, 26, '#c8823a', '#7a4a1a'); g.strokeStyle = '#4a2a08'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 22, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,220,150,0.35)'; for (let i = 0; i < 8; i++) { const a = i * 0.8; g.beginPath(); g.arc(Math.cos(a) * 14, Math.sin(a) * 14, 2, 0, TAU); g.fill(); }
        eyes(0, -4, 8, 5.5, blink, 0.1); cheeks(0, 6, 12, 4); smile(0, 9, 7, glow > 0.5 ? 0.7 : 0);
        g.restore();
        break;
      }
      case 'bean': {
        const dmg = p ? 1 - p.hp / p.maxHp : 0;
        g.strokeStyle = '#2f7a1f'; g.lineWidth = 6; g.lineCap = 'round';
        g.beginPath(); g.moveTo(-8, 40); g.bezierCurveTo(-30, 10, 20, -10, -4, -60); g.stroke();
        g.fillStyle = '#6fcc44'; g.strokeStyle = '#1f5f18'; g.lineWidth = 2.5;
        [[-22, 18, -0.6], [16, -6, 0.5], [-14, -36, -0.4], [10, -54, 0.6]].forEach(([x, y, r]) => { g.beginPath(); g.ellipse(x, y, 13, 7, r, 0, TAU); g.fill(); g.stroke(); });
        g.fillStyle = rg(0, 0, 34, '#d8ff9a', '#58b030'); g.strokeStyle = '#1f5f18'; g.lineWidth = 3.5;
        g.beginPath(); g.ellipse(4, 6, 20, 36, 0.08, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.ellipse(-4, -8, 5, 14, 0.1, 0, TAU); g.fill();
        if (dmg > 0.5) { g.fillStyle = '#fff3d6'; g.strokeStyle = '#a88a5a'; g.lineWidth = 2; g.save(); g.translate(14, -20); g.rotate(-0.5); rr(-10, -4, 20, 8, 3); g.fill(); g.stroke(); g.restore(); }
        eyes(4, -4, 8, 6, blink || dmg > 0.75, 0.3); cheeks(4, 8, 12, 4); smile(4, 12, 7, dmg > 0.4 ? 0.5 : 0);
        break;
      }
      case 'chili': {
        const fuse = p ? p.fuse : -1; const swell = fuse >= 0 ? (1 - fuse / 0.8) * 0.3 + Math.sin(t * 40) * 0.03 : 0;
        g.scale(1 + swell, 1 + swell);
        if (fuse >= 0) { g.fillStyle = `rgba(255,140,40,${0.3 + swell})`; g.beginPath(); g.arc(0, 0, 48, 0, TAU); g.fill(); }
        g.fillStyle = rg(-6, -4, 44, '#ff8a6a', '#d0201a'); g.strokeStyle = '#6e0f08'; g.lineWidth = 3.5;
        g.beginPath(); g.moveTo(-14, -26); g.bezierCurveTo(-34, -10, -26, 30, 10, 40); g.bezierCurveTo(26, 44, 30, 36, 18, 30); g.bezierCurveTo(4, 20, 16, -10, 14, -26); g.quadraticCurveTo(0, -34, -14, -26); g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.ellipse(-14, -6, 4, 12, 0.2, 0, TAU); g.fill();
        g.fillStyle = '#4fbf3a'; g.strokeStyle = '#1f5f18'; g.lineWidth = 2.5; g.beginPath(); g.ellipse(0, -30, 16, 7, 0, 0, TAU); g.fill(); g.stroke();
        g.beginPath(); g.moveTo(0, -34); g.quadraticCurveTo(4, -46, 12, -48); g.stroke();
        eyes(-2, -8, 8, 6, false, 0.3, true); smile(-2, 8, 7, fuse >= 0 ? 1 : 0.3);
        break;
      }
      case 'kiwi': {
        for (const [x, y, s_] of [[-22, 26, 1], [20, 28, 1], [0, 18, 0.9]]) {
          g.save(); g.translate(x, y); g.scale(s_, s_ * 0.45);
          g.fillStyle = '#7a5a2a'; g.beginPath(); g.arc(0, 0, 22, 0, TAU); g.fill();
          g.fillStyle = rg(0, 0, 20, '#f4ffd0', '#7cc63a'); g.beginPath(); g.arc(0, 0, 18, 0, TAU); g.fill();
          g.fillStyle = '#fff9e0'; g.beginPath(); g.arc(0, 0, 5, 0, TAU); g.fill();
          g.fillStyle = '#2a1a0a'; for (let i = 0; i < 10; i++) { const a = i * TAU / 10; g.beginPath(); g.ellipse(Math.cos(a) * 10, Math.sin(a) * 10, 1.6, 2.6, a, 0, TAU); g.fill(); }
          g.restore();
        }
        g.fillStyle = '#e8f0c8'; g.strokeStyle = '#4a5a20'; g.lineWidth = 1.5;
        for (let i = 0; i < 10; i++) { const a = i * TAU / 10; const x = Math.cos(a) * 38, y = 26 + Math.sin(a) * 12; g.beginPath(); g.moveTo(x - 3, y); g.lineTo(x + Math.cos(a) * 6, y - 10); g.lineTo(x + 3, y); g.closePath(); g.fill(); g.stroke(); }
        if (icon) eyes(0, 4, 8, 6, blink, 0); else eyes(0, 16, 7, 4.5, blink, 0);
        break;
      }
      case 'cactus': {
        g.fillStyle = '#c8a070'; g.strokeStyle = '#6a4a20'; g.lineWidth = 3; rr(-22, 24, 44, 16, 5); g.fill(); g.stroke();
        g.fillStyle = rg(-4, -4, 40, '#b8f08a', '#3f9f4a'); g.strokeStyle = '#1f5a28'; g.lineWidth = 3.5;
        g.beginPath(); g.ellipse(-26, -4, 8, 14, -0.2, 0, TAU); g.fill(); g.stroke();
        g.beginPath(); g.ellipse(26, -12, 8, 14, 0.2, 0, TAU); g.fill(); g.stroke();
        rr(-17, -40, 34, 66, 17); g.fill(); g.stroke();
        g.fillStyle = '#fffbe6'; [[-10, -30], [10, -24], [-12, 4], [12, 10], [0, -40], [-28, -14], [28, -22]].forEach(([x, y]) => { g.beginPath(); g.moveTo(x - 1.5, y); g.lineTo(x, y - 6); g.lineTo(x + 1.5, y); g.fill(); });
        g.fillStyle = '#ff7ab8'; for (let i = 0; i < 5; i++) { const a = i * TAU / 5; g.beginPath(); g.arc(Math.cos(a) * 5, -44 + Math.sin(a) * 5, 4, 0, TAU); g.fill(); }
        g.fillStyle = '#ffe14a'; g.beginPath(); g.arc(0, -44, 3, 0, TAU); g.fill();
        eyes(0, -14, 8, 6, blink, 0.5); cheeks(0, -3, 12, 4); smile(0, 1, 6, sq > 0.2 ? 0.9 : 0);
        break;
      }
      case 'onion': {
        const puff = p ? (p.puff || 0) : 0;
        if (puff > 0) {
          g.strokeStyle = `rgba(190,230,110,${puff})`; g.lineWidth = 4; g.lineCap = 'round';
          for (let i = 0; i < 3; i++) { const yy = -20 + i * 18; g.beginPath(); g.moveTo(28, yy); g.bezierCurveTo(44, yy - 10, 52, yy + 10, 70 + (1 - puff) * 20, yy); g.stroke(); }
        }
        g.fillStyle = rg(-6, 0, 44, '#f6c8f0', '#a04aa8'); g.strokeStyle = '#4a1a5a'; g.lineWidth = 3.5;
        g.beginPath(); g.moveTo(0, -38); g.bezierCurveTo(12, -26, 38, -14, 34, 12); g.bezierCurveTo(30, 38, -30, 38, -34, 12); g.bezierCurveTo(-38, -14, -12, -26, 0, -38); g.fill(); g.stroke();
        g.strokeStyle = 'rgba(74,26,90,0.35)'; g.lineWidth = 2.5; for (const a of [-16, 16]) { g.beginPath(); g.moveTo(a * 0.2, -32); g.quadraticCurveTo(a * 1.5, 0, a * 0.6, 34); g.stroke(); }
        g.strokeStyle = '#4fbf3a'; g.lineWidth = 4; g.lineCap = 'round';
        g.beginPath(); g.moveTo(0, -38); g.lineTo(-6, -54); g.moveTo(0, -38); g.lineTo(6, -56); g.stroke();
        eyes(0, 2, 9, 6, puff > 0 ? true : blink, 0.4); cheeks(0, 13, 15, 4.5); smile(0, 18, 8, puff > 0 ? 0.9 : 0.1);
        break;
      }
      case 'starfruit': {
        g.save(); g.rotate(Math.sin(tt * 1.6 + seed) * 0.06);
        g.fillStyle = rg(-6, -6, 46, '#fff8b0', '#f2c01a'); g.strokeStyle = '#8a6208'; g.lineWidth = 3.5; g.lineJoin = 'round';
        g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r_ = i % 2 ? 19 : 42; g.lineTo(Math.cos(a) * r_, Math.sin(a) * r_ + 4); } g.closePath(); g.fill(); g.stroke();
        g.strokeStyle = 'rgba(138,98,8,0.35)'; g.lineWidth = 2; for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * TAU / 5; g.beginPath(); g.moveTo(0, 4); g.lineTo(Math.cos(a) * 34, Math.sin(a) * 34 + 4); g.stroke(); }
        eyes(0, 0, 9, 6, blink, 0.4); cheeks(0, 11, 14, 4); smile(0, 14, 7, sq > 0.2 ? 0.9 : 0);
        g.restore();
        break;
      }
      case 'melon': {
        g.fillStyle = '#3f9f34'; g.strokeStyle = '#1f5f18'; g.lineWidth = 3;
        g.beginPath(); g.ellipse(-24, 32, 18, 7, -0.2, 0, TAU); g.fill(); g.stroke(); g.beginPath(); g.ellipse(24, 32, 18, 7, 0.2, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = rg(-6, -6, 46, '#a8f07a', '#2f8a2a'); g.strokeStyle = '#124a12'; g.lineWidth = 3.5;
        g.beginPath(); g.ellipse(0, 4, 40, 33, 0, 0, TAU); g.fill(); g.stroke();
        g.save(); g.beginPath(); g.ellipse(0, 4, 40, 33, 0, 0, TAU); g.clip();
        g.strokeStyle = 'rgba(18,74,18,0.55)'; g.lineWidth = 5; for (const a of [-26, -9, 9, 26]) { g.beginPath(); g.moveTo(a, -32); g.quadraticCurveTo(a * 1.4, 4, a, 40); g.stroke(); }
        g.restore();
        g.strokeStyle = '#2f7a1f'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -29); g.bezierCurveTo(6, -40, 16, -36, 12, -46); g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.4)'; g.beginPath(); g.ellipse(-18, -10, 6, 11, 0.5, 0, TAU); g.fill();
        eyes(0, -2, 11, 7, blink, 0.4); cheeks(0, 11, 19, 5); smile(0, 14, 9, sq > 0.2 ? 1 : 0);
        break;
      }
      case 'pumpkin': {
        const dmg = p ? 1 - p.hp / p.maxHp : 0;
        pumpkinBody(0, 6, 1, dmg);
        eyes(0, 0, 11, 7, blink || dmg > 0.7, 0.3); cheeks(0, 12, 18, 5); smile(0, 16, 9, dmg > 0.4 ? 0.5 : 0);
        break;
      }
      case 'shovel': {
        g.rotate(-0.6);
        g.fillStyle = '#c98a4a'; g.strokeStyle = '#5a3a18'; g.lineWidth = 3; rr(-5, -40, 10, 46, 4); g.fill(); g.stroke();
        g.fillStyle = rg(0, 22, 20, '#f2f6ff', '#8a98b0'); g.strokeStyle = '#3a4458'; g.beginPath(); g.moveTo(-16, 6); g.lineTo(16, 6); g.lineTo(12, 30); g.quadraticCurveTo(0, 44, -12, 30); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = '#c98a4a'; g.strokeStyle = '#5a3a18'; rr(-12, -46, 24, 9, 4); g.fill(); g.stroke();
        break;
      }
    }
    if (shelled) { g.restore(); pumpkinFront(1 - p.shell / p.shellMax); }
    if (p && p.frozenT > 0) { g.fillStyle = 'rgba(200,240,255,0.5)'; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 2.5; rr(-38, -46, 76, 86, 16); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-20, -30, 5, 12, 0.5, 0, TAU); g.fill(); }
    g.restore();
  }
  function pumpkinBody(x, y, k, dmg, back) {
    g.save(); g.translate(x, y); g.scale(k, k);
    g.fillStyle = back ? rg(0, -6, 44, '#ffb860', '#c85a10') : rg(-6, -6, 44, '#ffd090', '#f07a1a'); g.strokeStyle = '#6a2a04'; g.lineWidth = 3.2;
    for (const [ox, w] of [[-18, 20], [18, 20], [0, 22]]) { g.beginPath(); g.ellipse(ox, 0, w, 32, 0, 0, TAU); g.fill(); g.stroke(); }
    g.fillStyle = '#4f8a2a'; g.strokeStyle = '#1f4a10'; g.lineWidth = 2.5; rr(-4, -40, 8, 12, 3); g.fill(); g.stroke();
    if (dmg > 0.5) { g.strokeStyle = '#4a1a04'; g.lineWidth = 2; g.beginPath(); g.moveTo(-20, -16); g.lineTo(-12, -6); g.lineTo(-18, 4); g.stroke(); }
    g.restore();
  }
  function pumpkinFront(dmg) {
    g.save(); g.translate(0, 10);
    g.fillStyle = rg(-6, 10, 50, '#ffd090', '#f07a1a'); g.strokeStyle = '#6a2a04'; g.lineWidth = 3.2;
    g.beginPath(); g.moveTo(-52, 0); g.quadraticCurveTo(-50, 40, 0, 40); g.quadraticCurveTo(50, 40, 52, 0); g.quadraticCurveTo(0, 18, -52, 0); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(106,42,4,0.45)'; g.lineWidth = 2.5; for (const a of [-26, 0, 26]) { g.beginPath(); g.moveTo(a, 12); g.quadraticCurveTo(a * 1.1, 28, a * 0.9, 38); g.stroke(); }
    if (dmg > 0.5) { g.strokeStyle = '#4a1a04'; g.lineWidth = 2; g.beginPath(); g.moveTo(18, 14); g.lineTo(26, 24); g.lineTo(20, 32); g.stroke(); }
    g.restore();
  }

  // ---------- Enemy sprites ----------
  function drawEnemy(e) {
    const d = ENEMIES[e.type];
    const sc = e.type === 'king' ? 1.75 : e.small ? 0.72 : e.type === 'splitter' ? 1.25 : e.type === 'mama' ? 1.35 : e.type === 'zippy' || e.type === 'bouncy' ? 0.85 : 1;
    const flying = e.type === 'balloon' && e.fly !== false;
    const wob = Math.sin(t * 7 + e.seed * 5);
    let sx = 1 + wob * 0.05, sy = 1 - wob * 0.05;
    if (e.eating) { const k = Math.abs(Math.sin(t * 9)); sx += k * 0.1; sy -= k * 0.1; }
    let hop = 0;
    if (e.type === 'hopper') hop = Math.abs(Math.sin(t * 5 + e.seed)) * 10;
    if (e.type === 'bouncy') hop = Math.abs(Math.sin(t * 6 + e.seed)) * 16;
    if (flying) hop = e.icon ? 6 : 46 + Math.sin(t * 2 + e.seed * 3) * 5;
    if (e.jump > 0) hop = Math.sin((1 - e.jump / 0.7) * Math.PI) * 60;
    g.save();
    const ghosty = (e.type === 'ghost' && (e.x == null || e.x > 6.5)) || e.ghostT > 0;
    if (ghosty) g.globalAlpha *= 0.35 + Math.sin(t * 4 + e.seed) * 0.1;
    else if (e.type === 'ghost') g.globalAlpha *= 0.85;
    shadow(30 * sc * (flying ? 0.6 : 1), 34);
    g.translate(0, -hop);
    if (flying) { // balloon on a string
      g.strokeStyle = '#7a5a5a'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -28); g.quadraticCurveTo(6, -46, 0, -60); g.stroke();
      g.fillStyle = rg(-8, -86, 30, '#ffd0d8', '#ff4a6a'); g.strokeStyle = '#8a1a2a'; g.lineWidth = 3;
      g.beginPath(); g.ellipse(0, -84, 22, 26, Math.sin(t * 2) * 0.1, 0, TAU); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.ellipse(-8, -92, 5, 9, 0.4, 0, TAU); g.fill();
      g.fillStyle = '#8a1a2a'; g.beginPath(); g.moveTo(-4, -57); g.lineTo(4, -57); g.lineTo(0, -62); g.fill();
    }
    g.scale(sc * sx, sc * sy); g.translate(0, (1 - sy) * 30);
    const slow = e.slowT > 0;
    const flash = e.flash > 0;
    const look = e.type === 'king' ? BOSS_LOOK[e.boss || 0] : [d.col, d.dark];
    const body = flash ? '#ffffff' : slow ? '#bfefff' : look[0];
    const dark = slow ? '#3a8ab0' : look[1];
    if (e.type === 'beetle') {
      g.strokeStyle = '#1a2a4a'; g.lineWidth = 3.5;
      for (let i = -1; i <= 1; i++) { const k = Math.sin(t * 14 + i * 2) * 5; g.beginPath(); g.moveTo(i * 14, 22); g.lineTo(i * 16 + k, 36); g.stroke(); }
      g.fillStyle = rg(0, 0, 40, flash ? '#fff' : '#bfe0ff', body); g.strokeStyle = dark; g.lineWidth = 3.5;
      g.beginPath(); g.ellipse(0, 6, 34, 28, 0, 0, TAU); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(20,40,80,0.4)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, -18); g.lineTo(0, 32); g.stroke();
      eyes(-10, 0, 8, 6.5, blinkOf(e.seed), -0.6); smile(-12, 14, 7, e.eating ? 0.8 : 0);
      if (e.armor > 0) {
        const cr = e.armor < d.armor * 0.5;
        g.fillStyle = rg(0, -22, 30, '#e0a868', '#8a5220'); g.strokeStyle = '#4a2a0a'; g.lineWidth = 3;
        g.beginPath(); g.ellipse(0, -14, 30, 16, 0, Math.PI, TAU); g.closePath(); g.fill(); g.stroke();
        g.strokeStyle = 'rgba(74,42,10,0.5)'; g.lineWidth = 2; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * 10, -14); g.lineTo(i * 8, -27); g.stroke(); }
        g.fillStyle = '#6a3a12'; rr(-3, -36, 6, 8, 2); g.fill();
        if (cr) { g.strokeStyle = '#2a1404'; g.lineWidth = 2; g.beginPath(); g.moveTo(-8, -26); g.lineTo(-2, -18); g.lineTo(-10, -15); g.stroke(); }
      }
    } else {
      // jelly slime body
      g.fillStyle = rg(0, 0, 42, flash ? '#fff' : 'rgba(255,255,255,0.9)', body); g.strokeStyle = dark; g.lineWidth = 3.5;
      g.beginPath(); g.moveTo(-36, 30); g.quadraticCurveTo(-40, -30, 0, -32); g.quadraticCurveTo(40, -30, 36, 30);
      g.quadraticCurveTo(24, 36, 12, 32); g.quadraticCurveTo(0, 38, -12, 32); g.quadraticCurveTo(-24, 36, -36, 30); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.ellipse(-18, -16, 6, 11, 0.5, 0, TAU); g.fill();
      if (e.type === 'splitter') { g.fillStyle = 'rgba(255,255,255,0.35)'; [[12, 12, 6], [20, -4, 4], [-6, 20, 4]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x + Math.sin(t * 2 + r) * 2, y, r, 0, TAU); g.fill(); }); }
      if (e.type === 'zippy' && !e.eating) { g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 3; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(42 + i * 4, -10 + i * 12); g.lineTo(58 + i * 4, -10 + i * 12); g.stroke(); } }
      const ey = e.type === 'king' ? -6 : -4;
      eyes(-6, ey, 11, 8, blinkOf(e.seed), -0.6, e.type === 'king' && !(e.boss > 0 && e.boss !== 2));
      cheeks(-6, 10, 18, 5);
      smile(-6, 16, 9, e.eating ? 0.9 : 0.2);
      if (e.type === 'king' && !(e.boss > 0)) {
        g.fillStyle = rg(0, -44, 26, '#fff4a0', '#f2b01a'); g.strokeStyle = '#7a4a08'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(-22, -28); g.lineTo(-24, -50); g.lineTo(-12, -40); g.lineTo(0, -56); g.lineTo(12, -40); g.lineTo(24, -50); g.lineTo(22, -28); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = '#ff4a8a'; g.beginPath(); g.arc(0, -38, 4, 0, TAU); g.fill(); g.fillStyle = '#4ad6ff'; g.beginPath(); g.arc(-13, -34, 3, 0, TAU); g.arc(13, -34, 3, 0, TAU); g.fill();
      }
      if (e.type === 'hopper') { g.fillStyle = dark; g.beginPath(); g.ellipse(-20, 30, 10, 5, 0, 0, TAU); g.ellipse(20, 30, 10, 5, 0, 0, TAU); g.fill(); }
      if (e.type === 'king' && (e.boss || 0) > 0) bossHat(e.boss);
      if (e.type === 'bouncy') { g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 26, -2.6, -0.5); g.stroke(); g.strokeStyle = 'rgba(80,120,255,0.55)'; g.beginPath(); g.arc(0, 4, 32, 0.4, 2.7); g.stroke(); }
      if (e.type === 'mama') { g.fillStyle = '#ff7ab8'; g.strokeStyle = '#8a1a4a'; g.lineWidth = 2.5; g.beginPath(); g.ellipse(-12, -32, 11, 7, -0.4, 0, TAU); g.ellipse(12, -32, 11, 7, 0.4, 0, TAU); g.fill(); g.stroke(); g.beginPath(); g.arc(0, -32, 5, 0, TAU); g.fill(); g.stroke(); }
      if (e.type === 'ice') { g.fillStyle = 'rgba(255,255,255,0.9)'; g.strokeStyle = '#3a7ab0'; g.lineWidth = 2; g.beginPath(); g.moveTo(-18, -26); g.lineTo(-12, -44); g.lineTo(-4, -30); g.lineTo(2, -50); g.lineTo(8, -30); g.lineTo(16, -42); g.lineTo(18, -26); g.closePath(); g.fill(); g.stroke(); }
      if (e.type === 'gummy') { [['#ffe14a', -14, -14], ['#7ad6ff', 10, -20], ['#ffffff', 18, 2], ['#9de07a', -20, 6], ['#ffe14a', 4, 22]].forEach(([c, x, y]) => { g.fillStyle = c; g.save(); g.translate(x, y); g.rotate(x); g.fillRect(-4, -1.5, 8, 3); g.restore(); }); }
      if (e.type === 'ghost') { g.fillStyle = 'rgba(120,120,200,0.3)'; g.beginPath(); g.arc(-6, 22, 8, 0, Math.PI); g.fill(); }
      if (e.type === 'shield' && e.shield > 0) {
        const k = e.shield / e.shieldMax;
        g.save(); g.translate(-34, 4); g.rotate(-0.15);
        g.fillStyle = rg(-4, -6, 34, '#c8ff9a', '#3f9f34'); g.strokeStyle = '#1f5f18'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(0, -38); g.quadraticCurveTo(-24, -8, 0, 36); g.quadraticCurveTo(22, -8, 0, -38); g.fill(); g.stroke();
        g.strokeStyle = 'rgba(31,95,24,0.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -34); g.lineTo(0, 32); g.stroke();
        if (k < 0.5) { g.strokeStyle = '#1f3a10'; g.beginPath(); g.moveTo(-8, -10); g.lineTo(0, 0); g.lineTo(-6, 10); g.stroke(); }
        g.restore();
      }
    }
    if (slow) { g.fillStyle = 'rgba(255,255,255,0.9)'; g.save(); g.translate(26, -30); g.rotate(t); for (let i = 0; i < 3; i++) { g.rotate(Math.PI / 3); g.fillRect(-1.5, -7, 3, 14); } g.restore(); }
    g.restore();
  }

  function bossHat(b) {
    g.save();
    if (b === 1) { // mushroom cap
      g.fillStyle = rg(0, -40, 40, '#ff9a8a', '#d0302a'); g.strokeStyle = '#6a1010'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(-40, -22); g.quadraticCurveTo(-36, -62, 0, -62); g.quadraticCurveTo(36, -62, 40, -22); g.quadraticCurveTo(0, -30, -40, -22); g.fill(); g.stroke();
      g.fillStyle = '#fff'; [[-18, -42, 6], [8, -50, 5], [22, -34, 4]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); });
    } else if (b === 2) { // pumpkin helmet
      g.fillStyle = rg(0, -44, 30, '#ffd090', '#f07a1a'); g.strokeStyle = '#6a2a04'; g.lineWidth = 3;
      for (const [ox, w] of [[-12, 14], [12, 14], [0, 16]]) { g.beginPath(); g.ellipse(ox, -40, w, 16, 0, 0, TAU); g.fill(); g.stroke(); }
      g.fillStyle = '#4f8a2a'; rr(-3, -62, 6, 9, 2); g.fill();
    } else if (b === 3) { // snow hat
      g.fillStyle = '#5aa8ff'; g.strokeStyle = '#1a3a7a'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(-24, -26); g.quadraticCurveTo(-10, -70, 18, -58); g.lineTo(22, -26); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#fff'; rr(-28, -32, 54, 10, 5); g.fill(); g.beginPath(); g.arc(20, -60, 7, 0, TAU); g.fill();
    } else if (b === 4) { // moon + stars
      g.fillStyle = '#fff4a0'; g.strokeStyle = '#8a7a20'; g.lineWidth = 2.5;
      g.beginPath(); g.arc(0, -48, 14, 0, TAU); g.fill(); g.stroke(); g.fillStyle = BOSS_LOOK[4][0]; g.beginPath(); g.arc(7, -52, 12, 0, TAU); g.fill();
      g.fillStyle = '#fff'; for (const [x, y] of [[-26, -36], [24, -38]]) { g.save(); g.translate(x, y); g.rotate(t); star(5); g.restore(); }
    } else if (b === 5) { // candy tiara
      g.fillStyle = rg(0, -44, 26, '#fff', '#ff8ad0'); g.strokeStyle = '#8a1a5a'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(-22, -28); g.lineTo(-18, -48); g.lineTo(-8, -38); g.lineTo(0, -54); g.lineTo(8, -38); g.lineTo(18, -48); g.lineTo(22, -28); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#7ad6ff'; g.beginPath(); g.arc(0, -42, 4, 0, TAU); g.fill();
    }
    g.restore();
  }
  // ---------- Entities ----------
  function addPlant(type, row, col) {
    const d = PLANTS[type];
    const hp = Math.round(d.hp * (1 + meta.upg.hp * 0.2) * (d.hp >= 999 ? 1 : pMul(type)));
    const p = { type, row, col, x: col + 0.5, hp, maxHp: hp, timer: type === 'dewcap' ? 3.5 : type === 'sunbloom' ? 4.5 : rnd(0.2, 0.6), kick: 0, hurtT: 0, seed: Math.random(), pop: 0.4, fuse: type === 'bomb' ? 0.9 : type === 'chili' ? 0.8 : -1, arm: type === 'potato' ? 9 : 0 };
    plants.push(p);
    for (let i = 0; i < 10; i++) part(row, col + 0.5, { col: i % 2 ? '#7a5a2a' : '#5aa83a', sp: 2.2, life: 0.6, size: 0.06, grav: 6 });
    return p;
  }
  function putShell(p) {
    p.shell = p.shellMax = Math.round(PLANTS.pumpkin.hp * (1 + meta.upg.hp * 0.2) * pMul('pumpkin')); p.pop = 0.4;
    for (let i = 0; i < 10; i++) part(p.row, p.x, { col: i % 2 ? '#ff9a2a' : '#ffd27a', sp: 2.2, life: 0.6, size: 0.06, grav: 6 });
  }
  function plantAt(row, col) { return plants.find(p => p.row === row && p.col === col); }
  function addEnemy(type, row, x = 9.5, small = false) {
    const d = ENEMIES[type];
    const lvMul = type === 'king' ? 1 + (levelMul(level) - 1) * 0.6 : levelMul(level);
    const e = { type, row, x, hp: d.hp * lvMul * (small ? 0.5 : 1), maxHp: d.hp * lvMul * (small ? 0.5 : 1), armor: (d.armor || 0) * lvMul, eating: null, slowT: 0, flash: 0, seed: Math.random(), jumped: false, jump: 0, small, spawnT: 0, bram: 0 };
    if (type === 'king') { e.summonT = 6; e.skillT = 5; e.boss = G.world; G.bossAlive = true; Sound.boss(); }
    if (d.shield) e.shield = e.shieldMax = d.shield * lvMul;
    if (d.balloon) { e.fly = true; e.balloon = d.balloon * lvMul; }
    if (type === 'mama') { e.babyT = 5; e.babies = 0; }
    e.lastHit = 0;
    enemies.push(e);
    return e;
  }
  function part(row, x, o) {
    if (parts.length > 400) return;
    const a = rnd(0, TAU), s = (o.sp || 2) * rnd(0.4, 1);
    parts.push({ row, x, ox: 0, oy: 0, vx: Math.cos(a) * s, vy: Math.sin(a) * s - (o.up || 1.5), life: o.life || 0.6, max: o.life || 0.6, col: o.col, size: o.size || 0.07, grav: o.grav == null ? 5 : o.grav, star: o.star });
  }
  function floatTxt(row, x, s, col = '#fff') { floats.push({ row, x, s, col, life: 1.1 }); }
  function spawnDew(row, x, val = 25, fromSky = false) {
    drops.push({ row: clamp(row + (fromSky ? 0 : rnd(-0.2, 0.2)), -0.2, 4.2), x: clamp(x + (fromSky ? 0 : rnd(-0.3, 0.4)), 0.3, 8.7), val, fall: fromSky ? 1 : 0, pop: fromSky ? 0 : 1, life: 9, fly: -1, seed: Math.random() });
  }

  function damage(e, amt, kind) {
    amt *= 1 + meta.upg.dmg * 0.15;
    e.lastHit = G.time;
    if (e.shield > 0 && !kind) { const a = Math.min(e.shield, amt); e.shield -= a; amt -= a; e.flash = 0.06; Sound.plink(); if (e.shield <= 0) { for (let i = 0; i < 8; i++) part(e.row, e.x - 0.2, { col: '#7fcf4a', sp: 3, size: 0.07 }); Sound.pop(); floatTxt(e.row, e.x, 'Leaf off!', '#e8ffd0'); } if (amt <= 0) return; }
    if (e.fly) { e.balloon -= amt; e.flash = 0.06; if (e.balloon <= 0) popBalloon(e); return; }
    if (e.armor > 0) { const a = Math.min(e.armor, amt); e.armor -= a; amt -= a; if (e.armor <= 0) { for (let i = 0; i < 8; i++) part(e.row, e.x, { col: '#a86a2a', sp: 3, size: 0.07 }); Sound.pop(); } }
    e.hp -= amt; e.flash = 0.08;
    if (kind !== 'quiet') Sound.plink();
    if (e.hp <= 0 && !e.dead) kill(e);
  }
  function popBalloon(e) {
    e.fly = false; e.jump = 0.5; Sound.pop(); floatTxt(e.row, e.x, 'Pop!', '#ffe0e0');
    for (let i = 0; i < 10; i++) part(e.row, e.x, { col: i % 2 ? '#ff6a7a' : '#ffffff', sp: 3, size: 0.07, up: 3 });
  }
  // can this shot / blast touch the slime right now?
  function hittable(e, kind) {
    if (e.ghostT > 0) return false;
    if (e.type === 'ghost' && e.x > 6.5) return false;
    if (e.fly) return kind === 'kernel' || kind === 'star' || kind === 'needle' || kind === 'melon' || kind === 'blast';
    return true;
  }
  function kill(e) {
    e.dead = true; G.killed++;
    const d = ENEMIES[e.type];
    for (let i = 0; i < 14; i++) part(e.row, e.x, { col: i % 3 ? d.col : '#ffffff', sp: 3.2, size: rnd(0.05, 0.1), up: 2 });
    for (let i = 0; i < 4; i++) part(e.row, e.x, { col: '#ffe14a', sp: 2.5, size: 0.09, star: true, up: 2.5 });
    Sound.pop();
    if (e.type === 'splitter' && !e.small) { addEnemy('zippy', e.row, e.x + 0.15, true); const z = addEnemy('zippy', e.row, e.x + 0.55, true); z.spawnT = 0.3; }
    if (e.type === 'king') { G.bossAlive = false; shake = 0.6; Platform.happytime(); for (let i = 0; i < 4; i++) spawnDew(e.row, e.x, 25); showBanner(BOSS_NAMES[e.boss || 0] + ' defeated!'); for (let i = 0; i < 30; i++) part(e.row, e.x, { col: ['#ffe14a', '#ff8ad0', '#7ddc5a', '#5aa8ff'][i % 4], sp: 5, size: 0.1, star: i % 2 === 0, up: 3 }); }
    else if (Math.random() < 0.12) spawnDew(e.row, e.x, 15);
  }

  // ---------- Update ----------
  function update(dt) {
    t += dt; G.time += dt;
    if (G.bannerT > 0) G.bannerT -= dt;
    // spawns
    while (G.spawnIdx < G.schedule.length && G.schedule[G.spawnIdx].t <= G.time) {
      const s = G.schedule[G.spawnIdx++];
      if (s.flag) { showBanner(s.flag); Sound.wave(); }
      else {
        const e = addEnemy(s.type, s.row); if (s.boss != null) e.boss = s.boss;
        const key = s.type === 'king' ? 'boss' + (e.boss || 0) : s.type;
        if (!meta.seen[key] && (ENEMY_TIPS[s.type] || (s.type === 'king' && e.boss > 0))) { G.intro = { type: s.type, boss: e.boss || 0, key }; paused = true; }
      }
    }
    // sky dew
    G.skyT -= dt;
    if (G.skyT <= 0) { G.skyT = rnd(7, 10) * WORLDS[G.world].dew; spawnDew(Math.floor(rnd(0, 5)), rnd(1, 8.5), 25, true); }
    // cooldowns
    for (const k in G.cds) G.cds[k] = Math.max(0, G.cds[k] - dt);
    // plants
    for (let i = plants.length - 1; i >= 0; i--) {
      const p = plants[i];
      p.kick = Math.max(0, p.kick - dt * 4); p.hurtT -= dt; p.pop = Math.max(0, p.pop - dt);
      if (p.hp <= 0) { plants.splice(i, 1); for (let k = 0; k < 10; k++) part(p.row, p.x, { col: '#5aa83a', sp: 2.5, size: 0.07 }); Sound.squish(); continue; }
      const d = PLANTS[p.type];
      if (p.frozenT > 0) { p.frozenT -= dt; if (p.type !== 'bomb' && p.type !== 'chili') continue; }
      if (p.type === 'dewcap') { p.timer -= dt; if (p.timer <= 0) { p.timer = 10 / (1 + plv('dewcap') * 0.06); spawnDew(p.row, p.x, 25); Sound.tone(880, 0.1, 'sine', 0.12, 1320); } continue; }
      if (p.type === 'sunbloom') { p.timer -= dt; if (p.timer <= 0) { p.timer = 11 / (1 + plv('sunbloom') * 0.06); spawnDew(p.row, p.x, 50); Sound.tone(660, 0.12, 'sine', 0.14, 1320); } continue; }
      if (p.type === 'bomb') { p.fuse -= dt; if (p.fuse <= 0) { explode(p); plants.splice(i, 1); } continue; }
      if (p.type === 'chili') { p.fuse -= dt; if (p.fuse <= 0) { chiliPuff(p); plants.splice(i, 1); } continue; }
      if (TRAPS[p.type] || p.type === 'garlic' || p.type === 'bean' || p.type === 'pumpkin') { continue; }
      if (p.type === 'lettuce') {
        p.timer -= dt;
        if (p.timer <= 0) {
          p.timer = 1;
          for (const q of plants) if (q !== p && Math.abs(q.row - p.row) <= 1 && Math.abs(q.col - p.col) <= 1 && q.hp < q.maxHp && q.hp > 0 && !TRAPS[q.type]) {
            q.hp = Math.min(q.maxHp, q.hp + (14 + q.maxHp * 0.012) * pMul('lettuce')); p.kick = 0.6;
            if (Math.random() < 0.6) part(q.row, q.x, { col: '#8dff8a', sp: 1, size: 0.05, up: 2.2, grav: -1, life: 0.6, star: true });
          }
        }
        continue;
      }
      if (p.type === 'onion') {
        p.timer -= dt; p.puff = Math.max(0, (p.puff || 0) - dt);
        if (p.timer <= 0) {
          const near = enemies.filter(e => !e.dead && e.row === p.row && e.x - p.x > -0.15 && e.x - p.x < 1.6 && e.type !== 'king' && e.jump <= 0 && !e.fly);
          if (near.length) {
            p.timer = 3.5; p.puff = 0.8; p.kick = 1; Sound.noise(0.35, 0.15, 500, 0.7);
            for (const e of near) { e.x = Math.min(9.3, e.x + 1.2); e.eating = null; e.slowT = Math.max(e.slowT, 0.6); damage(e, 10 * pMul('onion'), 'quiet'); }
            for (let k = 0; k < 14; k++) part(p.row, p.x + 0.4 + k * 0.08, { col: k % 2 ? '#d8f59a' : '#b6e07a', sp: 1.6, size: rnd(0.05, 0.1), up: 0.6, grav: -0.5, life: 0.8 });
          } else p.timer = 0.2;
        }
        continue;
      }
      if (p.type === 'potato') {
        if (p.arm > 0) { p.arm -= dt; if (p.arm <= 0) { p.pop = 0.4; Sound.tone(520, 0.12, 'sine', 0.15, 880); } continue; }
        if (enemies.some(e => !e.dead && e.row === p.row && Math.abs(e.x - p.x) < 0.7 && e.jump <= 0 && !e.fly)) {
          Sound.boom(); shake = 0.25;
          for (const e of enemies) if (!e.dead && !e.fly && e.row === p.row && Math.abs(e.x - p.x) <= 0.9) damage(e, (e.type === 'king' ? 900 : 700 * levelMul(level)) * pMul('potato'), 'quiet');
          for (let k = 0; k < 24; k++) part(p.row, p.x + rnd(-0.5, 0.5), { col: ['#e8c07a', '#a8783a', '#ffe14a', '#ffffff'][k % 4], sp: 3.2, size: rnd(0.05, 0.11), up: 2.2, star: k % 6 === 0 });
          floatTxt(p.row, p.x, 'POP!', '#fff0c0'); plants.splice(i, 1);
        }
        continue;
      }
      if (p.type === 'cabbage') continue;
      p.timer -= dt;
      if (p.timer <= 0) {
        const sk = p.type === 'corn' ? 'kernel' : p.type === 'starfruit' ? 'star' : p.type === 'cactus' ? 'needle' : p.type === 'melon' ? 'melon' : p.type === 'tomato' ? 'tomato' : 'seed';
        const target = enemies.find(e => !e.dead && (p.type === 'starfruit' ? Math.abs(e.row - p.row) <= 1 : e.row === p.row) && e.x > p.x - 0.1 && e.x < 9.4 && hittable(e, sk));
        if (target) {
          p.timer = d.rate; p.kick = 1;
          if (p.type === 'tomato' || p.type === 'melon') {
            const tx = target.x - (ENEMIES[target.type].spd * 0.9);
            shots.push({ kind: p.type, row: p.row, x: p.x, x0: p.x, x1: Math.max(p.x + 0.3, tx), t: 0, dur: p.type === 'melon' ? 1.0 : 0.9, dmg: d.dmg * pMul(p.type) }); Sound.lob();
          } else if (p.type === 'starfruit') {
            for (const r of [p.row - 1, p.row, p.row + 1]) if (r >= 0 && r < ROWS) shots.push({ kind: 'star', row: r, x: p.x + 0.25, dmg: d.dmg * pMul(p.type), spd: 6 });
            Sound.shoot();
          } else if (p.type === 'cactus') {
            shots.push({ kind: 'needle', row: p.row, x: p.x + 0.3, dmg: d.dmg * pMul(p.type), spd: 7.5, hit: [] }); Sound.shoot();
          } else {
            shots.push({ kind: p.type === 'frost' ? 'mint' : p.type === 'corn' ? 'kernel' : 'seed', row: p.row, x: p.x + 0.3, dmg: d.dmg * pMul(p.type), spd: p.type === 'corn' ? 8 : 6.5 });
            if (p.type === 'peatwin') shots.push({ kind: 'seed', row: p.row, x: p.x + 0.02, dmg: d.dmg * pMul(p.type), spd: 6.5 });
            Sound.shoot();
          }
        } else p.timer = 0.15;
      }
    }
    // shots
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      if (s.kind === 'tomato' || s.kind === 'melon') {
        s.t += dt; const k = s.t / s.dur; s.x = lerp(s.x0, s.x1, k);
        if (k >= 1) {
          const big = s.kind === 'melon';
          for (const e of enemies) if (!e.dead && hittable(e, s.kind)) {
            if (e.row === s.row && Math.abs(e.x - s.x1) < (big ? 1.0 : 0.75)) damage(e, s.dmg, 'quiet');
            else if (big && Math.abs(e.row - s.row) === 1 && Math.abs(e.x - s.x1) < 0.8) damage(e, s.dmg * 0.5, 'quiet');
          }
          for (let j = 0; j < (big ? 20 : 12); j++) part(s.row, s.x1, { col: big ? (j % 3 === 0 ? '#ff5a6a' : j % 3 === 1 ? '#7ad04a' : '#2f8a2a') : (j % 2 ? '#e0301a' : '#ff9a7a'), sp: big ? 4 : 3, size: big ? 0.09 : 0.07, up: 1 });
          if (big) shake = Math.max(shake, 0.12);
          Sound.splat(); shots.splice(i, 1);
        }
        continue;
      }
      s.x += s.spd * dt;
      if (s.x > 9.8) { shots.splice(i, 1); continue; }
      const e = enemies.find(e => !e.dead && e.row === s.row && Math.abs(e.x - s.x) < 0.28 && (e.jump <= 0 || e.fly) && hittable(e, s.kind) && !(s.hit && s.hit.includes(e)));
      if (e && s.kind === 'needle') { damage(e, s.dmg); s.hit.push(e); part(s.row, s.x, { col: '#eaffd0', sp: 1.5, size: 0.04, life: 0.3 }); continue; }
      if (e) {
        damage(e, s.dmg);
        if (s.kind === 'mint') { e.slowT = 3.2; Sound.freeze(); }
        for (let j = 0; j < 5; j++) part(s.row, s.x, { col: s.kind === 'mint' ? '#bff6ff' : s.kind === 'kernel' ? '#ffe46a' : '#ffb347', sp: 2, size: 0.05, life: 0.35 });
        shots.splice(i, 1);
      }
    }
    // enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i]; const d = ENEMIES[e.type];
      if (e.dead) { enemies.splice(i, 1); continue; }
      e.flash -= dt; e.slowT -= dt; e.spawnT -= dt;
      const sp = d.spd * (e.slowT > 0 ? 0.5 : 1) * (e.small ? 1.1 : 1);
      if (e.jump > 0) { e.jump -= dt; e.x -= dt * 1.4; continue; }
      // bramble prickles
      if (e.vr == null) e.vr = e.row; e.vr += (e.row - e.vr) * Math.min(1, dt * 6);
      if (e.ghostT > 0) e.ghostT -= dt;
      if (e.type === 'gummy' && G.time - e.lastHit > 2 && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.02 * dt);
      if (e.type === 'mama' && (e.babies || 0) < 3) { e.babyT -= dt; if (e.babyT <= 0) { e.babyT = 8; e.babies++; const b = addEnemy('gloop', e.row, Math.min(9.4, e.x + 0.45), true); b.spawnT = 0.4; for (let j = 0; j < 6; j++) part(e.row, e.x + 0.3, { col: '#a8f0b0', sp: 2, size: 0.06 }); } }
      if (e.type === 'king') bossSkill(e, dt);
      if (e.fly) { e.x -= sp * dt; if (e.x < 5.5) popBalloon(e); if (e.x < -0.35) { e.x = -0.4; } else continue; }
      const br = plants.find(p => TRAPS[p.type] && p.row === e.row && Math.abs(p.x - e.x) < 0.55);
      if (br) { e.bram -= dt; if (e.bram <= 0) { e.bram = 0.5; damage(e, (br.type === 'kiwi' ? 32 : 14) * pMul(br.type), 'quiet'); part(e.row, e.x, { col: br.type === 'kiwi' ? '#9be04a' : '#f4f0d8', sp: 1.5, size: 0.04, life: 0.3 }); } }
      const food = plants.find(p => !TRAPS[p.type] && p.row === e.row && e.x - p.x < 0.62 && e.x - p.x > -0.1);
      if (food && food.type !== 'bean' && ((e.type === 'hopper' && !e.jumped) || (e.type === 'bouncy' && (e.jumpsN || 0) < 2))) { e.jumped = true; e.jumpsN = (e.jumpsN || 0) + 1; e.jump = 0.7; Sound.tone(300 + e.jumpsN * 80, 0.2, 'sine', 0.2, 700); continue; }
      if (food && food.type === 'garlic' && e.type !== 'king') {
        e.garlic = (e.garlic || 0) + dt;
        if (e.garlic > 0.7) {
          e.garlic = 0; food.hp -= d.bite * 0.5; food.hurtT = 0.2;
          const opts = [e.row - 1, e.row + 1].filter(r => r >= 0 && r < ROWS);
          e.row = opts.length === 1 ? opts[0] : opts[Math.floor(Math.random() * 2)]; e.eating = null; e.x = Math.max(e.x, food.x + 0.65);
          Sound.tone(700, 0.15, 'sine', 0.12, 300); floatTxt(e.vr, e.x, 'Phew!', '#f0e8ff');
          for (let j = 0; j < 8; j++) part(food.row, food.x + 0.4, { col: '#f6f0ff', sp: 1.6, size: 0.06, up: 0.5, life: 0.6 });
          continue;
        }
      }
      if (food) {
        e.eating = food; let bite = d.bite * dt * (e.slowT > 0 ? 0.5 : 1);
        if (food.shell > 0) { const a = Math.min(food.shell, bite); food.shell -= a; bite -= a; if (food.shell <= 0) { for (let j = 0; j < 10; j++) part(food.row, food.x, { col: '#ff9a2a', sp: 2.5, size: 0.07 }); Sound.pop(); } }
        food.hp -= bite; food.hurtT = 0.1; Sound.munch();
        if (e.type === 'ice' && !(food.frozenT > 0) && Math.random() < dt * 0.8) { food.frozenT = 2.5; Sound.freeze(); for (let j = 0; j < 6; j++) part(food.row, food.x, { col: '#dff6ff', sp: 1.5, size: 0.05 }); }
        if (Math.random() < dt * 4) part(food.row, food.x, { col: '#7fd35a', sp: 1.5, size: 0.04, life: 0.4 });
      } else {
        e.eating = null; e.x -= sp * dt * (e.rollT > 0 ? 5 : 1);
      }

      if (e.x < -0.35) {
        e.dead = true; enemies.splice(i, 1); G.hearts--; shake = 0.4; Sound.ouch();
        for (let j = 0; j < 12; j++) part(e.row, 0, { col: '#ff5a7a', sp: 3, size: 0.07 });
        floatTxt(e.row, 0.4, 'Ouch!', '#ff8aa0');
        if (G.hearts <= 0) lose();
      }
    }
    // dew drops
    for (let i = drops.length - 1; i >= 0; i--) {
      const dr = drops[i];
      if (dr.fly >= 0) {
        dr.fly += dt * 2.2;
        if (dr.fly >= 1) { G.dew += dr.val; drops.splice(i, 1); }
        continue;
      }
      if (dr.fall > 0) dr.fall = Math.max(0, dr.fall - dt * 0.55);
      dr.pop = Math.max(0, dr.pop - dt * 2);
      dr.life -= dt;
      if (dr.life <= 0) collectDrop(dr); // auto-collect so little players never lose dew
    }
    // particles / floats
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; } p.vy += p.grav * dt; p.ox += p.vx * dt; p.oy += p.vy * dt; }
    for (let i = floats.length - 1; i >= 0; i--) { floats[i].life -= dt; if (floats[i].life <= 0) floats.splice(i, 1); }
    if (shake > 0) shake -= dt;
    // help steps for level 1
    if (G.help >= 0) {
      if (G.help === 0 && plants.some(p => p.type === 'dewcap')) G.help = 1;
      if (G.help === 1 && plants.some(p => p.type === 'carrot')) G.help = 2;
      if (G.help === 2 && G.time > 40) G.help = -1;
    }
    // win
    if (!G.won && !G.lost && G.spawnIdx >= G.schedule.length && enemies.length === 0) win();
  }

  // each world's boss has its own trick (all gentle: sleepy plants, frost, hiding, healing)
  function bossSkill(e, dt) {
    const b = e.boss || 0;
    e.summonT -= dt; if (e.rollT > 0) e.rollT -= dt;
    if (e.summonT <= 0) {
      e.summonT = 9; const r = clamp(e.row + (Math.random() < 0.5 ? -1 : 1), 0, 4);
      const k = (b > 0 && level >= (ENEMY_UNLOCK[BOSS_SUMMON[b]] || 1)) ? BOSS_SUMMON[b] : 'gloop';
      addEnemy(k, r, Math.min(9.3, e.x + 0.2)); for (let j = 0; j < 10; j++) part(r, e.x, { col: BOSS_LOOK[b][0], sp: 3, size: 0.07 });
    }
    if (b === 0) return;
    e.skillT -= dt; if (e.skillT > 0) return;
    e.skillT = b === 5 ? 8 : 9;
    const near = plants.filter(p => !TRAPS[p.type] && Math.abs(p.row - e.row) <= 2);
    if (b === 1) { // sleepy spores
      for (let i = 0; i < 2 && near.length; i++) { const p = near.splice(Math.floor(Math.random() * near.length), 1)[0]; p.frozenT = 2.5; floatTxt(p.row, p.x, 'zZz', '#e8d0ff'); for (let j = 0; j < 8; j++) part(p.row, p.x, { col: '#d8a8ff', sp: 1.5, size: 0.06, grav: -1 }); }
      Sound.tone(500, 0.3, 'sine', 0.12, 250);
    } else if (b === 2) { e.rollT = 1.2; floatTxt(e.row, e.x, 'Roll!', '#ffe0a0'); Sound.tone(150, 0.4, 'sawtooth', 0.1, 300); }
    else if (b === 3) {
      if (near.length) { const c = near[Math.floor(Math.random() * near.length)]; for (const p of plants) if (Math.abs(p.row - c.row) <= 1 && Math.abs(p.col - c.col) <= 1 && !TRAPS[p.type]) { p.frozenT = 3; for (let j = 0; j < 4; j++) part(p.row, p.x, { col: '#ffffff', sp: 1.5, size: 0.06 }); } Sound.freeze(); }
    } else if (b === 4) { e.ghostT = 3; Sound.tone(900, 0.4, 'sine', 0.08, 400); }
    else if (b === 5) {
      for (const o of enemies) if (!o.dead && o !== e && Math.abs(o.row - e.row) <= 2 && Math.abs(o.x - e.x) < 3) { o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.25); part(o.row, o.x, { col: '#ffb0e0', sp: 1, size: 0.07, star: true, grav: -1 }); }
      floatTxt(e.row, e.x, 'Sweet!', '#ffd0f0'); Sound.tone(1200, 0.3, 'triangle', 0.1, 1600);
    }
  }
  function explode(p) {
    Sound.boom(); shake = 0.45;
    for (const e of enemies) if (!e.dead && Math.abs(e.row - p.row) <= 1 && Math.abs(e.x - p.x) <= 1.5) { if (e.fly) popBalloon(e); damage(e, 1200 * pMul('bomb'), 'quiet'); }
    for (let i = 0; i < 40; i++) part(p.row + rnd(-1, 1), p.x + rnd(-1.2, 1.2), { col: ['#ff4a8a', '#ff8ab8', '#ffe14a', '#ffffff'][i % 4], sp: 4, size: rnd(0.06, 0.13), up: 2.5, star: i % 5 === 0 });
    floatTxt(p.row, p.x, 'SPLASH!', '#ffd2e6');
  }

  function chiliPuff(p) {
    Sound.boom(); shake = 0.35;
    for (const e of enemies) if (!e.dead && e.row === p.row) { if (e.fly) popBalloon(e); damage(e, (e.type === 'king' ? 900 : 1300) * pMul('chili'), 'quiet'); }
    for (let i = 0; i < 46; i++) part(p.row + rnd(-0.25, 0.25), rnd(0.2, 9.2), { col: ['#ff6a2a', '#ffb02a', '#ffe14a', '#ffffff'][i % 4], sp: 2.2, size: rnd(0.07, 0.14), up: 1.5, grav: -1, life: 0.9 });
    floatTxt(p.row, p.x + 1.5, 'SPICY!', '#ffe0a0');
  }
  function collectDrop(dr) { if (dr.fly >= 0) return; dr.fly = 0; const [sx, sy] = dropPos(dr); dr.sx = sx; dr.sy = sy; Sound.collect(); floatTxt(dr.row, dr.x, '+' + dr.val, '#bff3ff'); }
  function dropPos(dr) {
    const [x, y] = scr(dr.row, dr.x);
    const fallOff = dr.fall * dr.fall * (lay.by + lay.cell * 3);
    const bob = Math.sin(t * 3 + dr.seed * 6) * lay.cell * 0.04;
    return [x, y - fallOff - dr.pop * lay.cell * 0.4 + bob];
  }

  function win() {
    G.won = true; Sound.win(); Platform.happytime();
    const stars = G.hearts;
    const reward = 40 + level * 12 + stars * 10;
    meta.coins += reward; G.reward = reward; G.stars = stars;
    meta.stars[level - 1] = Math.max(meta.stars[level - 1] || 0, stars);
    const firstClear = meta.unlocked === level;
    if (meta.unlocked === level && level < NLEVELS) meta.unlocked = level + 1;
    G.newPlant = firstClear && level < NLEVELS ? (plantsForLevel(level + 1).find(k => !plantsForLevel(level).includes(k)) || null) : null;
    meta.save();
    setTimeout(() => setState('win'), 900);
  }
  function lose() {
    if (G.lost) return; G.lost = true; Sound.lose(); deathCount++;
    setTimeout(() => {
      setState('lose');
    }, 700);
  }

  function continueLevel() {
    G.continued = true; G.lost = false; G.hearts = 1;
    for (let i = enemies.length - 1; i >= 0; i--) { const e = enemies[i]; if (e.x < 4 && e.type !== 'king') { for (let k = 0; k < 6; k++) part(e.row, e.x, { col: '#bff3ff', sp: 2, size: 0.06 }); enemies.splice(i, 1); } else if (e.x < 4) e.x = 4; }
    G.dew += 100; setState('play'); showBanner('Second chance!'); Sound.win();
  }

  // ---------- Background (cached) ----------
  let bgCache = null, bgWorld = 0;
  function buildBg() {
    const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
    const b = c.getContext('2d'); b.scale(DPR, DPR);
    const sky = b.createLinearGradient(0, 0, 0, H); const WP = WORLDS[bgWorld] || WORLDS[0]; sky.addColorStop(0, WP.sky[0]); sky.addColorStop(1, WP.sky[1]); b.fillStyle = sky; b.fillRect(0, 0, W, H);
    // soft bushes around
    const rand = mulberry(7);
    for (let i = 0; i < 40; i++) { const x = rand() * W, y = rand() * H, r = 20 + rand() * 50; b.fillStyle = `rgba(${40 + rand() * 30 | 0},${120 + rand() * 40 | 0},${40 + rand() * 20 | 0},0.35)`; b.beginPath(); b.arc(x, y, r, 0, TAU); b.fill(); }
    const cl = lay.cell;
    // enemy path (dirt) beyond the board
    b.fillStyle = WP.path;
    if (!lay.portrait) { rr2(b, lay.bx + lay.bw - cl * 0.05, lay.by - cl * 0.1, cl * 1.2, lay.bh + cl * 0.2, cl * 0.2); }
    else { rr2(b, lay.bx - cl * 0.1, lay.by - cl * 0.95, lay.bw + cl * 0.2, cl * 1.1, cl * 0.2); }
    b.fill();
    b.fillStyle = 'rgba(120,80,40,0.35)'; for (let i = 0; i < 26; i++) { let x, y; if (!lay.portrait) { x = lay.bx + lay.bw + rand() * cl * 1.05; y = lay.by + rand() * lay.bh; } else { x = lay.bx + rand() * lay.bw; y = lay.by - cl * 0.9 + rand() * cl; } b.beginPath(); b.ellipse(x, y, 4 + rand() * 6, 3 + rand() * 3, 0, 0, TAU); b.fill(); }
    // lawn
    b.fillStyle = WP.edge; rr2(b, lay.bx - 6, lay.by - 6, lay.bw + 12, lay.bh + 12, 14); b.fill();
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const [x, y] = cellRect(r, c);
      const even = (r + c) % 2 === 0;
      b.fillStyle = even ? WP.lawn[0] : WP.lawn[1];
      b.fillRect(x, y, cl + 0.5, cl + 0.5);
      b.fillStyle = even ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.04)';
      if (!lay.portrait) b.fillRect(x, y, cl, cl * 0.5); else b.fillRect(x, y, cl * 0.5, cl);
      // grass tufts
      b.strokeStyle = 'rgba(40,110,30,0.45)'; b.lineWidth = 1.5;
      for (let k = 0; k < 3; k++) { const gx = x + rand() * cl, gy = y + rand() * cl; b.beginPath(); b.moveTo(gx, gy); b.lineTo(gx - 2, gy - 6); b.moveTo(gx, gy); b.lineTo(gx + 3, gy - 5); b.stroke(); }
      if (rand() < 0.12) { const fx = x + rand() * cl, fy = y + rand() * cl; b.fillStyle = ['#fff', '#ffe14a', '#ff9ad0'][Math.floor(rand() * 3)]; for (let k = 0; k < 5; k++) { const a = k * TAU / 5; b.beginPath(); b.arc(fx + Math.cos(a) * 3, fy + Math.sin(a) * 3, 2.2, 0, TAU); b.fill(); } b.fillStyle = '#ffb31a'; b.beginPath(); b.arc(fx, fy, 1.8, 0, TAU); b.fill(); }
    }
    // picket fence on the house side
    const fenceN = lay.portrait ? 9 : 9;
    b.fillStyle = '#fff6e6'; b.strokeStyle = '#a88a5a'; b.lineWidth = 2;
    for (let i = 0; i < fenceN; i++) {
      if (!lay.portrait) { const y = lay.by + (i + 0.1) * lay.bh / fenceN, x = lay.bx - cl * 0.42; b.beginPath(); b.moveTo(x, y); b.lineTo(x + cl * 0.26, y); b.lineTo(x + cl * 0.26, y + lay.bh / fenceN * 0.8); b.lineTo(x, y + lay.bh / fenceN * 0.8); b.closePath(); b.fill(); b.stroke(); }
      else { const x = lay.bx + (i + 0.1) * lay.bw / fenceN, y = lay.by + lay.bh + cl * 0.12; b.beginPath(); b.moveTo(x, y); b.lineTo(x + lay.bw / fenceN * 0.8, y); b.lineTo(x + lay.bw / fenceN * 0.8, y + cl * 0.24); b.lineTo(x, y + cl * 0.24); b.closePath(); b.fill(); b.stroke(); }
    }
    if (WP.tint) { b.fillStyle = WP.tint; b.fillRect(0, 0, W, H); }
    if (bgWorld === 4) { const sr = mulberry(99); for (let i = 0; i < 60; i++) { b.fillStyle = 'rgba(255,255,220,' + (0.3 + sr() * 0.6) + ')'; b.beginPath(); b.arc(sr() * W, sr() * H, 0.8 + sr() * 1.6, 0, TAU); b.fill(); } }
    if (bgWorld === 3) { const sr = mulberry(55); b.fillStyle = 'rgba(255,255,255,0.55)'; for (let i = 0; i < 50; i++) { b.beginPath(); b.arc(sr() * W, sr() * H, 1 + sr() * 2.5, 0, TAU); b.fill(); } }
    bgCache = c;
  }
  function rr2(b, x, y, w, h, r) { b.beginPath(); b.moveTo(x + r, y); b.arcTo(x + w, y, x + w, y + h, r); b.arcTo(x + w, y + h, x, y + h, r); b.arcTo(x, y + h, x, y, r); b.arcTo(x, y, x + w, y, r); b.closePath(); }
  function cellRect(r, c) { if (!lay.portrait) return [lay.bx + c * lay.cell, lay.by + r * lay.cell]; return [lay.bx + r * lay.cell, lay.by + (8 - c) * lay.cell]; }
  function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }

  // ---------- Render ----------
  function withCell(x, y, sc, fn) { g.save(); g.translate(x, y); g.scale(sc / 100, sc / 100); fn(); g.restore(); }

  let G3 = null, A3 = false;
  function ensureG3() { if (G3 === null) { G3 = false; try { const c3 = document.getElementById('g3'); G3 = !!(c3 && window.Garden3D && !/[?&]flat/.test(location.search) && window.Garden3D.init(c3)); if (!G3 && c3) c3.style.display = 'none'; } catch (e) { G3 = false; } } return G3; }
  function frame3d(pl, en, world, tt) {
    A3 = false;
    try { A3 = !!window.Garden3D.frame({ lay, WP: WORLDS[world] || WORLDS[0], rows: ROWS, cols: COLS, cellRect, world, w: W, h: H, dpr: DPR, plants: pl, enemies: en, scr, t: tt == null ? t : tt, cl: lay.cell, portrait: lay.portrait }); }
    catch (e) { console.error(e); G3 = false; A3 = false; document.getElementById('g3').style.display = 'none'; }
  }
  function renderGame() {
    ensureG3();
    if (G3) {
      g.clearRect(0, 0, W, H);
      frame3d(plants, enemies, bgWorld);
      const WP = WORLDS[bgWorld] || WORLDS[0]; if (WP.tint) { g.fillStyle = WP.tint; g.fillRect(0, 0, W, H); }
    } else {
    if (!bgCache) buildBg();
    g.drawImage(bgCache, 0, 0, W, H);
    }
    g.save();
    if (shake > 0) g.translate(rnd(-1, 1) * shake * 14, rnd(-1, 1) * shake * 14);
    const cl = lay.cell;
    // hover / selection preview
    if (sel && hover) {
      const c = cellAt(hover.x, hover.y);
      if (c) {
        const [x, y] = cellRect(c.row, c.col);
        const ex_ = plantAt(c.row, c.col);
        const ok = sel === 'shovel' ? !!ex_ : sel === 'pumpkin' ? (!ex_ || SHELLABLE(ex_)) : !ex_;
        g.fillStyle = ok ? 'rgba(255,255,255,0.25)' : 'rgba(255,60,60,0.2)'; g.fillRect(x, y, cl, cl);
        if (ok && sel !== 'shovel') { const [sx, sy] = scr(c.row, c.col + 0.5); g.globalAlpha = 0.5; withCell(sx, sy, cl, () => drawPlant(sel, null, true)); g.globalAlpha = 1; }
      }
    }
    // collect draw list
    const list = [];
    if (!A3) for (const p of plants) { const [x, y] = scr(p.row, p.x); list.push({ y: y - (p.type === 'bramble' ? cl : 0), f: () => withCell(x, y, cl * (1 + p.pop * 0.6 * Math.sin(p.pop * 20)), () => drawPlant(p.type, p)) }); }
    for (const e of enemies) { const [x, y] = scr(e.vr == null ? e.row : e.vr, e.x); const k = e.spawnT > 0 ? 0.6 : 1; list.push({ y: y + 1, f: () => { if (!A3) withCell(x, y, cl * k, () => drawEnemy(e)); if (e.type === 'king' || (e.hp < e.maxHp && e.maxHp > 300)) hpBar(x, y - cl * (e.type === 'king' ? 1.25 : 0.6), cl * (e.type === 'king' ? 1.2 : 0.6), e.hp / e.maxHp); } }); }
    list.sort((a, b) => a.y - b.y);
    for (const it of list) it.f();
    // shots
    for (const s of shots) {
      let [x, y] = scr(s.row, s.x);
      if (s.kind === 'tomato' || s.kind === 'melon') {
        const k = s.t / s.dur, h = Math.sin(k * Math.PI) * cl * (s.kind === 'melon' ? 1.5 : 1.2);
        if (!lay.portrait) y -= h; else x += h * 0.5, y -= 0;
        if (s.kind === 'melon') {
          const r = cl * 0.17;
          g.fillStyle = rg(x, y, r * 1.1, '#a8f07a', '#2f8a2a'); g.strokeStyle = '#124a12'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.stroke();
          g.strokeStyle = 'rgba(18,74,18,0.6)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x - r * 0.4, y - r * 0.9); g.quadraticCurveTo(x - r * 0.7, y, x - r * 0.4, y + r * 0.9); g.moveTo(x + r * 0.4, y - r * 0.9); g.quadraticCurveTo(x + r * 0.7, y, x + r * 0.4, y + r * 0.9); g.stroke();
          continue;
        }
        g.fillStyle = rg(x, y, cl * 0.13, '#ff9a7a', '#d62a1a'); g.strokeStyle = '#6e0f08'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, cl * 0.12, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = '#4fbf3a'; g.beginPath(); g.arc(x, y - cl * 0.1, cl * 0.04, 0, TAU); g.fill();
        continue;
      }
      if (s.kind === 'needle') {
        y -= cl * 0.12; g.strokeStyle = '#2f7a1f'; g.lineWidth = Math.max(2, cl * 0.03); g.lineCap = 'round';
        g.beginPath(); if (!lay.portrait) { g.moveTo(x - cl * 0.16, y); g.lineTo(x + cl * 0.1, y); } else { g.moveTo(x, y + cl * 0.16); g.lineTo(x, y - cl * 0.1); } g.stroke();
        continue;
      }
      if (s.kind === 'star') {
        y -= cl * 0.12; g.save(); g.translate(x, y); g.rotate(t * 8); g.fillStyle = '#ffe14a'; g.strokeStyle = '#8a6208'; g.lineWidth = 1.5; star(cl * 0.1); g.stroke(); g.restore();
        continue;
      }
      y -= cl * 0.12;
      const col = s.kind === 'mint' ? ['#e6fffb', '#4fd6c0'] : s.kind === 'kernel' ? ['#fffbd0', '#f2b51a'] : ['#ffe0a0', '#e07a1a'];
      g.fillStyle = rg(x, y, cl * 0.1, col[0], col[1]); g.strokeStyle = 'rgba(60,40,10,0.6)'; g.lineWidth = 1.5;
      g.beginPath(); if (!lay.portrait) g.ellipse(x, y, cl * 0.1, cl * 0.075, 0, 0, TAU); else g.ellipse(x, y, cl * 0.075, cl * 0.1, 0, 0, TAU); g.fill(); g.stroke();
      if (s.kind === 'mint') { g.fillStyle = 'rgba(200,255,250,0.35)'; g.beginPath(); g.arc(x, y, cl * 0.16, 0, TAU); g.fill(); }
    }
    // particles
    for (const p of parts) {
      const [x, y] = scr(p.row, p.x); const px = x + p.ox * cl * 0.25, py = y + p.oy * cl * 0.25 - cl * 0.15;
      g.globalAlpha = clamp(p.life / p.max * 1.5, 0, 1); g.fillStyle = p.col;
      const s = p.size * cl;
      if (p.star) { g.save(); g.translate(px, py); g.rotate(p.life * 6); star(s * 1.3); g.restore(); }
      else { g.beginPath(); g.arc(px, py, s, 0, TAU); g.fill(); }
    }
    g.globalAlpha = 1;
    // dew drops
    for (const dr of drops) {
      let x, y;
      if (dr.fly >= 0) { const k = dr.fly * dr.fly; x = lerp(dr.sx, dewIcon.x, k); y = lerp(dr.sy, dewIcon.y, k); }
      else[x, y] = dropPos(dr);
      const s = cl * (dr.val >= 50 ? 0.31 : 0.24) * (dr.fly >= 0 ? 1 - dr.fly * 0.4 : 1);
      drawDrop(x, y, s, dr.life < 2 && dr.fly < 0 ? 0.5 + 0.5 * Math.sin(t * 16) : 1);
    }
    // floats
    for (const f of floats) { const [x, y] = scr(f.row, f.x); g.globalAlpha = clamp(f.life * 2, 0, 1); txt(f.s, x, y - cl * 0.5 - (1.1 - f.life) * cl * 0.6, cl * 0.24, f.col); }
    g.globalAlpha = 1;
    g.restore();
    if (COVER) { const fs = Math.min(W / 7, H / 6.5); g.fillStyle = 'rgba(20,50,20,0.18)'; g.fillRect(0, 0, W, H); txt('VEGGIBROOK', W / 2, lay.portrait ? H * 0.1 : H * 0.12, fs * (lay.portrait ? 0.95 : 1), '#9dff6a', 'center', 'rgba(20,70,10,0.95)'); return; }
    renderHud();
  }
  function star(r) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.closePath(); g.fill(); }
  function drawDrop(x, y, s, alpha = 1) {
    g.save(); g.globalAlpha = alpha; g.translate(x, y);
    g.fillStyle = 'rgba(140,230,255,0.35)'; g.beginPath(); g.arc(0, s * 0.2, s * 1.35, 0, TAU); g.fill();
    g.fillStyle = rg(0, s * 0.2, s, '#ffffff', '#2fb6f0'); g.strokeStyle = '#0d5f8f'; g.lineWidth = Math.max(1.5, s * 0.12);
    g.beginPath(); g.moveTo(0, -s * 1.1); g.bezierCurveTo(s * 0.9, -s * 0.1, s * 0.9, s * 0.9, 0, s * 0.9); g.bezierCurveTo(-s * 0.9, s * 0.9, -s * 0.9, -s * 0.1, 0, -s * 1.1); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.ellipse(-s * 0.28, s * 0.05, s * 0.14, s * 0.26, 0.3, 0, TAU); g.fill();
    g.restore();
  }
  function hpBar(x, y, w, k) { g.fillStyle = 'rgba(0,0,0,0.45)'; rr(x - w / 2, y, w, 7, 3.5); g.fill(); g.fillStyle = k > 0.5 ? '#7ddc5a' : k > 0.25 ? '#ffd23a' : '#ff5a5a'; rr(x - w / 2 + 1, y + 1, Math.max(0, (w - 2) * k), 5, 2.5); g.fill(); }

  const dewIcon = { x: 0, y: 0 };
  function button(id, x, y, w, h, label, o = {}) {
    buttons.push({ id, x, y, w, h, ...o });
    const hov = hover && hover.x > x && hover.x < x + w && hover.y > y && hover.y < y + h;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.25)'; rr(x, y + 4, w, h, h * 0.3); g.fill();
    const gr = g.createLinearGradient(0, y, 0, y + h);
    const c = o.color || ['#ffe36a', '#ffb020'];
    gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]);
    g.fillStyle = gr; rr(x, y - (hov ? 2 : 0), w, h, h * 0.3); g.fill();
    g.strokeStyle = o.stroke || '#8a5208'; g.lineWidth = 3; g.stroke();
    if (o.icon) o.icon(x + w / 2, y + h / 2 - (hov ? 2 : 0));
    else txt(label, x + w / 2, y + h / 2 - (hov ? 2 : 0), o.fs || h * 0.42, o.tc || '#fff', 'center', o.ts || 'rgba(120,60,0,0.9)');
    g.restore();
  }
  function iconBtn(id, x, y, r, draw) {
    buttons.push({ id, x: x - r, y: y - r, w: r * 2, h: r * 2 });
    g.fillStyle = 'rgba(20,60,20,0.45)'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2; g.stroke();
    g.save(); g.translate(x, y); draw(r); g.restore();
  }
  // Rewarded-ad button: violet with ▶, gray "ready in m:ss" during cooldown, hidden when ads are off
  function adButton(id, placement, x, y, w, h, label) {
    if (Ads.canShow(placement)) { button(id, x, y, w, h, label, { color: ['#c9a8ff', '#7a4ee0'], stroke: '#2e1470', ts: 'rgba(40,10,90,0.9)', fs: Math.min(h * 0.42, 22) }); return; }
    const cd = Ads.cooldownLeft ? Ads.cooldownLeft(placement) : 0;
    if (cd > 0) { g.fillStyle = 'rgba(0,0,0,0.25)'; rr(x, y, w, h, h * 0.3); g.fill(); txt('▶ ready in ' + Math.floor(cd / 60) + ':' + String(cd % 60).padStart(2, '0'), x + w / 2, y + h / 2, Math.min(h * 0.36, 18), '#fff', 'center', null, 800); }
  }
  function drawMuteIcon(r) {
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-r * 0.45, -r * 0.18); g.lineTo(-r * 0.2, -r * 0.18); g.lineTo(r * 0.12, -r * 0.45); g.lineTo(r * 0.12, r * 0.45); g.lineTo(-r * 0.2, r * 0.18); g.lineTo(-r * 0.45, r * 0.18); g.closePath(); g.fill();
    if (Sound.muted) { g.strokeStyle = '#ff6a6a'; g.lineWidth = 3; g.beginPath(); g.moveTo(-r * 0.5, -r * 0.5); g.lineTo(r * 0.5, r * 0.5); g.stroke(); }
    else { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(r * 0.15, 0, r * 0.35, -0.8, 0.8); g.stroke(); }
  }

  function renderHud() {
    buttons = []; cards = [];
    const L = lay;
    // top bar
    g.fillStyle = 'rgba(40,80,30,0.55)'; g.fillRect(0, 0, W, L.top);
    g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(0, L.top - 3, W, 3);
    // dew counter
    const dh = Math.min(L.top * 0.62, 60), dw = dh * 2.1;
    const dx = L.pad, dy = L.portrait ? (L.top - dh) / 2 : (L.top - dh) / 2;
    g.fillStyle = 'rgba(10,40,60,0.55)'; rr(dx, dy, dw, dh, dh / 2); g.fill();
    dewIcon.x = dx + dh * 0.5; dewIcon.y = dy + dh / 2;
    drawDrop(dewIcon.x, dewIcon.y + 2, dh * 0.28);
    txt(String(G.dew), dx + dh * 0.95, dy + dh / 2 + 1, dh * 0.42, '#fff', 'left');
    // cards
    const list = G.avail.concat(['shovel']);
    const cw = L.cardW, ch = L.cardH;
    const rightW = Math.min(L.top * 0.3, 24) * 4.6 + 130;
    const availW = W - (dx + dw + L.pad * 1.2) - rightW;
    const cwL = Math.min(cw, availW / list.length - 5), chL = Math.min(ch, cwL * 1.3);
    list.forEach((k, i) => {
      let x, y;
      if (!L.portrait) { x = dx + dw + L.pad * 1.2 + i * (cwL + 5); y = L.cardsY + (ch - chL) / 2; }
      else { const col = i % L.cardCols, row = Math.floor(i / L.cardCols); x = L.cardsX + col * (cw + 6); y = L.cardsY + row * (ch + 6); }
      const w_ = L.portrait ? cw : cwL, h_ = L.portrait ? ch : chL;
      drawCard(k, x, y, w_, h_);
      cards.push({ k, x, y, w: w_, h: h_ });
    });
    if (L.portrait) { g.fillStyle = 'rgba(40,80,30,0.0)'; }
    // icon buttons (top right)
    const r = Math.min(L.top * 0.3, 24);
    const by = L.top / 2;
    iconBtn('pause', W - L.pad - r, by, r, (rr_) => { g.fillStyle = '#fff'; g.fillRect(-rr_ * 0.32, -rr_ * 0.38, rr_ * 0.22, rr_ * 0.76); g.fillRect(rr_ * 0.1, -rr_ * 0.38, rr_ * 0.22, rr_ * 0.76); });
    iconBtn('speed', W - L.pad - r * 3.3, by, r, (rr_) => { txt(speed === 2 ? 'x2' : 'x1', 0, 1, rr_ * 0.75, speed === 2 ? '#ffe14a' : '#fff', 'center', null); });
    // hearts + progress
    const hx = L.portrait ? W / 2 - 10 : W - L.pad - r * 4.6 - 62, hy = L.portrait ? L.top * 0.32 : by - 10;
    for (let i = 0; i < 3; i++) heart(hx - 22 + i * 22 - (L.portrait ? 10 : 0), hy, 9, i < G.hearts);
    // level progress bar
    const prog = G.total ? G.spawnIdx / G.schedule.length : 0;
    const pw = L.portrait ? Math.min(W * 0.42, 200) : 112, px = L.portrait ? W / 2 - pw / 2 - 8 : W - L.pad - r * 4.6 - 8 - 112, py = L.portrait ? L.top * 0.66 : by + 6;
    if (!L.portrait || true) {
      g.fillStyle = 'rgba(0,0,0,0.35)'; rr(px, py, pw, 12, 6); g.fill();
      g.fillStyle = '#ffd23a'; rr(px + 1.5, py + 1.5, Math.max(8, (pw - 3) * prog), 9, 4.5); g.fill();
      if (L.portrait) txt('Lv ' + level, px - 6, py + 6, 13, '#fff', 'right'); else txt('LEVEL ' + level, px + pw / 2, py + 6, 10, '#fff', 'center', 'rgba(0,0,0,0.6)');
    }
    // banner
    if (G.bannerT > 0) {
      const a = clamp(G.bannerT, 0, 1) * clamp((2.6 - G.bannerT) * 4, 0, 1);
      g.globalAlpha = a; const fs = Math.min(W * 0.07, 44);
      txt(G.banner, W / 2, lay.by + lay.bh * 0.45, fs, '#fff6c0', 'center', 'rgba(80,40,0,0.85)');
      g.globalAlpha = 1;
    }
    // help
    if (G.help >= 0 && !G.won) {
      const msg = G.help === 0 ? (G.dew >= 50 ? 'Tap the Dewcap card, then tap the grass to plant it!' : 'Tap the falling drops to collect dew!') : G.help === 1 ? 'Now plant a Carrot Blaster to stop the slimes!' : 'Great! Keep collecting dew and plant more veggies!';
      const fs = Math.min(18, W * 0.035);
      g.font = `800 ${fs}px "Trebuchet MS", system-ui, sans-serif`; const tw = g.measureText(msg).width + 30;
      const yy = L.portrait ? L.by + L.bh + lay.cell * 0.55 - (L.portrait ? lay.cell * 0.2 : 0) : L.by + L.bh - fs * 2.2;
      const yy2 = L.portrait ? L.top + 26 : yy;
      g.fillStyle = 'rgba(255,255,240,0.92)'; rr(W / 2 - tw / 2, yy2 - fs, tw, fs * 2, fs); g.fill(); g.strokeStyle = '#8a5208'; g.lineWidth = 2; g.stroke();
      txt(msg, W / 2, yy2, fs, '#4a3008', 'center', null, 800);
      // pointer arrow at relevant card
      const target = G.help === 0 ? (G.dew >= 50 ? cards.find(c => c.k === 'dewcap') : null) : G.help === 1 ? cards.find(c => c.k === 'carrot') : null;
      if (target) { const bob = Math.sin(t * 6) * 6; g.fillStyle = '#fff'; g.strokeStyle = '#8a5208'; g.lineWidth = 2; const ax = target.x + target.w / 2, ay = L.portrait ? target.y - 8 + bob : target.y + target.h + 8 + bob; g.beginPath(); if (!L.portrait) { g.moveTo(ax, ay); g.lineTo(ax - 10, ay + 14); g.lineTo(ax + 10, ay + 14); } else { g.moveTo(ax, ay); g.lineTo(ax - 10, ay - 14); g.lineTo(ax + 10, ay - 14); } g.closePath(); g.fill(); g.stroke(); }
    }
    if (toast) { g.globalAlpha = clamp(toast.t, 0, 1); txt(toast.txt, W / 2, L.top + 30, 18, '#fff'); g.globalAlpha = 1; }
    if (G.intro) renderIntro();
  }
  function renderIntro() {
    const it = G.intro; overlay(0.45);
    const pw = Math.min(W * 0.9, 440), ph = Math.min(H * 0.62, 360), px = (W - pw) / 2, py = (H - ph) / 2;
    g.fillStyle = 'rgba(255,250,230,0.97)'; rr(px, py, pw, ph, 24); g.fill(); g.strokeStyle = '#8a5208'; g.lineWidth = 4; g.stroke();
    const boss = it.type === 'king';
    txt(boss ? 'A BOSS!' : 'New slime!', W / 2, py + ph * 0.1, Math.min(28, pw * 0.07), boss ? '#d64a8a' : '#4caf3a', 'center', 'rgba(255,255,255,0.9)');
    const bal = it.type === 'balloon';
    withCell(W / 2, py + ph * (bal ? 0.47 : 0.38), Math.min(ph * (boss ? 0.24 : bal ? 0.24 : 0.32), bal ? 90 : 120), () => drawEnemy({ type: it.type, seed: 1, eating: null, slowT: 0, flash: 0, jump: 0, armor: 100, shield: 1, shieldMax: 1, boss: it.boss, x: 1, icon: true }));
    txt(boss ? BOSS_NAMES[it.boss] : ENEMY_NAMES[it.type], W / 2, py + ph * 0.64, Math.min(24, pw * 0.06), '#4a3008', 'center', null);
    const tip = boss ? BOSS_TIPS[it.boss] : ENEMY_TIPS[it.type];
    const fs = Math.min(16, pw * 0.04); g.font = `700 ${fs}px "Trebuchet MS", system-ui, sans-serif`;
    const words = tip.split(' '); const lines = ['']; for (const w of words) { const tl = (lines[lines.length - 1] + ' ' + w).trim(); if (g.measureText(tl).width > pw - 40) lines.push(w); else lines[lines.length - 1] = tl; }
    lines.forEach((l, i) => txt(l, W / 2, py + ph * 0.73 + i * fs * 1.3, fs, '#7a5a28', 'center', null, 700));
    button('intro_ok', W / 2 - 80, py + ph - 64, 160, 50, 'Got it!', { color: ['#9de07a', '#4caf3a'], stroke: '#1f5f18', ts: 'rgba(20,70,10,0.9)', fs: 22 });
  }
  function heart(x, y, r, full) {
    g.save(); g.translate(x, y);
    g.fillStyle = full ? '#ff4a6a' : 'rgba(0,0,0,0.3)'; g.strokeStyle = full ? '#8a0a24' : 'rgba(255,255,255,0.4)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, r * 0.9); g.bezierCurveTo(-r * 1.6, -r * 0.2, -r * 0.6, -r * 1.4, 0, -r * 0.45); g.bezierCurveTo(r * 0.6, -r * 1.4, r * 1.6, -r * 0.2, 0, r * 0.9); g.fill(); g.stroke();
    g.restore();
  }
  function drawCard(k, x, y, w, h) {
    const isSel = sel === k;
    const d = PLANTS[k];
    const cd = d ? G.cds[k] / (d.cd * (1 - meta.upg.cd * 0.1)) : 0;
    const afford = !d || G.dew >= d.cost;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.25)'; rr(x, y + 3, w, h, 10); g.fill();
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, k === 'shovel' ? '#d8e2f0' : '#fff6d6'); gr.addColorStop(1, k === 'shovel' ? '#9aa8c0' : '#f2d08a');
    g.fillStyle = gr; rr(x, y - (isSel ? 4 : 0), w, h, 10); g.fill();
    g.strokeStyle = isSel ? '#ffffff' : '#8a5a18'; g.lineWidth = isSel ? 4 : 2.5; g.stroke();
    const yy = y - (isSel ? 4 : 0);
    g.save(); rr(x, yy, w, h, 10); g.clip();
    withCell(x + w / 2, yy + h * 0.42, Math.min(w, h * 0.8) * 0.82, () => drawPlant(k, null, true));
    if (d) {
      g.fillStyle = 'rgba(80,50,10,0.75)'; g.fillRect(x, yy + h * 0.76, w, h * 0.24);
      txt(String(d.cost), x + w / 2 + h * 0.06, yy + h * 0.88, h * 0.17, afford ? '#fff' : '#ff9a9a', 'center', null);
      drawDrop(x + w / 2 - h * 0.2 - String(d.cost).length * h * 0.03, yy + h * 0.885, h * 0.06);
    }
    if (!afford || cd > 0) { g.fillStyle = 'rgba(40,30,20,0.5)'; g.fillRect(x, yy, w, h); }
    if (cd > 0) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, yy, w, h * cd); }
    g.restore();
    if (isSel) { g.strokeStyle = `rgba(255,255,255,${0.5 + 0.5 * Math.sin(t * 8)})`; g.lineWidth = 3; rr(x - 3, yy - 3, w + 6, h + 6, 12); g.stroke(); }
    g.restore();
  }

  // ---------- Menus ----------
  function overlay(a = 0.5) { g.fillStyle = `rgba(20,50,20,${a})`; g.fillRect(0, 0, W, H); }
  let demo3 = null;
  function renderMenuBg() {
    if (ensureG3()) {
      if (!demo3) { demo3 = { p: [], e: [] }; const types = ['carrot', 'cabbage', 'dewcap', 'frost', 'tomato']; const et = ['gloop', 'zippy', 'beetle', 'hopper', 'splitter'];
        for (let r = 0; r < 5; r++) { demo3.p.push({ type: types[r], row: r, x: 0.5 + (r % 2), seed: r * 0.17, kick: 0, hurtT: 0, timer: 9, hp: 1, maxHp: 1, fuse: -1, pop: 0 }); demo3.e.push({ type: et[r], row: r, x: 7, seed: r, eating: null, slowT: 0, flash: 0, jump: 0, armor: 100, spawnT: 0 }); } }
      demo3.e.forEach((e, r) => { e.x = 6 + ((menuT * 0.3 + r * 1.7) % 4); });
      g.clearRect(0, 0, W, H); frame3d(demo3.p, demo3.e, 0, menuT);
      if (A3) return;
    }
    if (!bgCache) buildBg();
    g.drawImage(bgCache, 0, 0, W, H);
    // demo parade: veggies vs slimes
    const cl = lay.cell;
    const types = ['carrot', 'cabbage', 'dewcap', 'frost', 'tomato', 'corn'];
    for (let r = 0; r < 5; r++) {
      const [x, y] = scr(r, 0.5 + (r % 2)); withCell(x, y, cl, () => drawPlant(types[r], { seed: r * 0.17, kick: 0, hurtT: 0, timer: 9, hp: 1, maxHp: 1, fuse: -1 }));
      const ex = 6 + ((menuT * 0.3 + r * 1.7) % 4);
      const [x2, y2] = scr(r, ex); withCell(x2, y2, cl, () => drawEnemy({ type: ['gloop', 'zippy', 'beetle', 'hopper', 'splitter'][r], seed: r, eating: null, slowT: 0, flash: 0, jump: 0, armor: 100 }));
    }
  }
  function renderMenu() {
    renderMenuBg(); overlay(0.35);
    const s = Math.min(W / 7.5, H / 6.5);
    txt('VEGGI', W / 2, H * 0.2, s, '#ffb347', 'center', 'rgba(90,40,0,0.9)');
    txt('BROOK', W / 2, H * 0.2 + s * 0.95, s, '#9dff6a', 'center', 'rgba(20,70,10,0.9)');
    txt('Grow brave veggies. Stop the silly slimes!', W / 2, H * 0.2 + s * 1.75, Math.max(14, s * 0.2), '#fff');
    buttons = [];
    const bw = Math.min(W * 0.62, 300), bh = Math.min(H * 0.1, 66), bx = (W - bw) / 2;
    let by = H * 0.52;
    const nextL = Math.min(meta.unlocked, NLEVELS);
    button('play', bx, by, bw, bh, meta.unlocked > 1 ? 'PLAY  •  LEVEL ' + nextL : 'PLAY');
    by += bh * 1.25;
    button('levels', bx, by, bw * 0.48, bh * 0.8, 'LEVELS', { color: ['#9de07a', '#4caf3a'], stroke: '#1f5f18', ts: 'rgba(20,70,10,0.9)', fs: bh * 0.3 });
    button('shop', bx + bw * 0.52, by, bw * 0.48, bh * 0.8, 'UPGRADES', { color: ['#9fd8ff', '#3a8ad6'], stroke: '#123a6a', ts: 'rgba(10,30,70,0.9)', fs: bh * 0.3 });
    by += bh * 0.8 + bh * 0.3;
    button('book', bx, by, bw, bh * 0.8, '🥕  MY VEGGIES  ' + unlockedPlants().length + '/' + Object.keys(PLANTS).length, { color: ['#ffd08a', '#e8862a'], stroke: '#7a3a08', ts: 'rgba(100,40,0,0.9)', fs: bh * 0.3 });
    by += bh * 0.8 + bh * 0.3;
    if (!daily.claimed) button('daily', bx, by, bw, bh * 0.75, '🎁  Daily gift +' + dailyAmount(), { color: ['#ffd0f0', '#e060b0'], stroke: '#6a1050', ts: 'rgba(90,10,60,0.9)', fs: bh * 0.28 });
    else if (!daily.doubled) adButton('ad_daily', 'daily_x2', bx, by, bw, bh * 0.75, '▶  Daily gift x2  +' + dailyAmount());
    if (G3 && window.Garden3D) { const gl = { auto: 'AUTO', low: 'LOW', med: 'MID', high: 'HIGH' }[window.Garden3D.gfx] || 'AUTO'; button('gfx', W - 16 - 44 - 10 - 118, 18, 118, 40, 'Graphics: ' + gl, { color: ['#c8e8ff', '#5a8ad0'], stroke: '#1a3a6a', ts: 'rgba(10,30,70,0.9)', fs: 15 }); }
    const r = 22; iconBtn('mute', W - 16 - r, 16 + r, r, drawMuteIcon);
    coinsLabel(16, 16);
  }
  function coinsLabel(x, y) {
    g.fillStyle = 'rgba(60,40,0,0.5)'; rr(x, y, 120, 40, 20); g.fill();
    g.fillStyle = rg(x + 20, y + 20, 12, '#fff6a0', '#f2a81a'); g.strokeStyle = '#8a5208'; g.lineWidth = 2; g.beginPath(); g.arc(x + 20, y + 20, 12, 0, TAU); g.fill(); g.stroke();
    txt(String(meta.coins), x + 40, y + 21, 20, '#fff', 'left');
  }
  function renderLevels() {
    renderMenuBg(); overlay(0.55);
    buttons = [];
    const Wd = WORLDS[levelPage];
    const wStars = (() => { let s = 0; for (let i = Wd.from; i <= Wd.to; i++) s += meta.stars[i - 1] || 0; return s; })();
    txt('World ' + (levelPage + 1) + ': ' + Wd.name, W / 2, Math.max(36, H * 0.07), Math.min(34, W * 0.065), '#fff6c0');
    txt('★ ' + wStars + ' / ' + (Wd.to - Wd.from + 1) * 3, W / 2, Math.max(36, H * 0.07) + Math.min(34, W * 0.065) * 0.95, Math.min(20, W * 0.045), '#ffe14a', 'center', 'rgba(60,40,0,0.8)');
    const cnt = Wd.to - Wd.from + 1;
    const cols = W > H ? 7 : 4, rows = Math.ceil(cnt / cols);
    const size = Math.min((W - 150) / cols, (H * 0.62) / rows) - 10;
    const ox = (W - cols * (size + 10)) / 2 + 5, oy = H * 0.17;
    if (levelPage > 0) button('wprev', 12, H / 2 - 30, 48, 60, '‹', { color: ['#d8e2f0', '#8a98b0'], stroke: '#3a4458', ts: 'rgba(30,40,60,0.9)', fs: 34 });
    if (levelPage < WORLDS.length - 1) button('wnext', W - 60, H / 2 - 30, 48, 60, '›', { color: ['#d8e2f0', '#8a98b0'], stroke: '#3a4458', ts: 'rgba(30,40,60,0.9)', fs: 34 });
    for (let j = 0; j < cnt; j++) {
      const i = Wd.from - 1 + j;
      const c = j % cols, r = Math.floor(j / cols), x = ox + c * (size + 10), y = oy + r * (size + 10);
      const locked = i + 1 > meta.unlocked;
      const boss = BOSS_LEVELS.includes(i + 1);
      if (locked) { g.fillStyle = 'rgba(0,0,0,0.35)'; rr(x, y, size, size, 14); g.fill(); txt('🔒', x + size / 2, y + size / 2, size * 0.3, '#fff', 'center', null); continue; }
      button('lv' + (i + 1), x, y, size, size, String(i + 1), { color: boss ? ['#ffb3d6', '#d64a8a'] : ['#ffe36a', '#ffb020'], stroke: boss ? '#6a0a3a' : '#8a5208', fs: size * 0.38 });
      const st = meta.stars[i] || 0;
      g.fillStyle = '#ffe14a'; for (let k = 0; k < 3; k++) { g.save(); g.translate(x + size / 2 + (k - 1) * size * 0.22, y + size * 0.82); g.fillStyle = k < st ? '#ffe14a' : 'rgba(0,0,0,0.3)'; star(size * 0.09); g.restore(); }
      if (boss) txt('BOSS', x + size / 2, y + size * 0.16, size * 0.14, '#fff', 'center', 'rgba(100,0,40,0.9)');
    }
    button('back', W / 2 - 80, H - 76, 160, 54, 'BACK', { color: ['#d8e2f0', '#8a98b0'], stroke: '#3a4458', ts: 'rgba(30,40,60,0.9)', fs: 22 });
  }
  function squadToggle(k) {
    squadInfo = k;
    if (k === squadTry) return;
    const i = squadSel.indexOf(k), n = slotsFor(squadL);
    if (i >= 0) { squadSel.splice(i, 1); Sound.click(); return; }
    if (squadSel.length >= n) { Sound.deny(); showToast('Team is full — tap a veggie to take it out'); return; }
    squadSel.push(k); squadSel.sort((a, b) => squadPool.indexOf(a) - squadPool.indexOf(b)); Sound.plant();
  }
  function miniCard(k, x, y, s, o = {}) {
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.25)'; rr(x, y + 3, s, s * 1.15, 10); g.fill();
    const gr = g.createLinearGradient(0, y, 0, y + s); gr.addColorStop(0, o.tryIt ? '#f0e0ff' : '#fff6d6'); gr.addColorStop(1, o.tryIt ? '#c8a8ff' : '#f2d08a');
    g.fillStyle = gr; rr(x, y, s, s * 1.15, 10); g.fill();
    g.strokeStyle = o.hi ? '#ffffff' : o.tryIt ? '#5a2ea0' : '#8a5a18'; g.lineWidth = o.hi ? 4 : 2.5; g.stroke();
    g.save(); rr(x, y, s, s * 1.15, 10); g.clip();
    withCell(x + s / 2, y + s * 0.5, s * 0.8, () => drawPlant(k, null, true));
    g.fillStyle = 'rgba(80,50,10,0.75)'; g.fillRect(x, y + s * 0.9, s, s * 0.25);
    txt(String(PLANTS[k].cost), x + s / 2 + s * 0.06, y + s * 1.03, s * 0.17, '#fff', 'center', null);
    drawDrop(x + s / 2 - s * 0.2 - String(PLANTS[k].cost).length * s * 0.03, y + s * 1.03, s * 0.06);
    if (o.dim) { g.fillStyle = 'rgba(40,30,20,0.55)'; g.fillRect(x, y, s, s * 1.15); }
    g.restore();
    if (o.check) { g.fillStyle = '#4caf3a'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x + s - 8, y + 8, 10, 0, TAU); g.fill(); g.stroke(); txt('✓', x + s - 8, y + 9, 13, '#fff', 'center', null); }
    g.restore();
  }
  function renderSquad() {
    renderMenuBg(); overlay(0.6);
    buttons = [];
    const L = squadL, Wd = WORLDS[worldOf(L)], n = slotsFor(L);
    const ts = Math.min(30, W * 0.06);
    txt('Level ' + L + ' • ' + Wd.name, W / 2, Math.max(28, H * 0.05), ts, '#fff6c0');
    // enemies of the level
    const en = enemiesOfLevel(L);
    const erows = (W - 30) / en.length - 8 < 34 ? 2 : 1, perRow = Math.ceil(en.length / erows);
    const es = Math.min(52, H * 0.06, (W - 30) / perRow - 8);
    let y = Math.max(28, H * 0.05) + ts * 0.9;
    txt('Slimes coming:', W / 2, y + 4, Math.min(16, W * 0.035), '#fff', 'center', null, 800);
    y += 14;
    for (let r = 0; r < erows; r++) {
      const row = en.slice(r * perRow, (r + 1) * perRow);
      row.forEach((k, i) => { const x = W / 2 + (i - (row.length - 1) / 2) * (es + 8); withCell(x, y + es * 0.55, es * 0.85, () => drawEnemy({ type: k, seed: i, eating: null, slowT: 0, flash: 0, jump: 0, armor: 100, shield: 1, shieldMax: 1, boss: worldOf(L), icon: true })); });
      y += es + 4;
    }
    y += 8;
    // team slots
    const total = n + (squadTry ? 1 : 0);
    const ss = Math.min(58, H * 0.072, (W - 30) / total - 6);
    txt('Your team  ' + squadSel.length + ' / ' + n, W / 2, y + 6, Math.min(18, W * 0.04), '#ffe14a', 'center', 'rgba(60,40,0,0.8)');
    y += 18;
    const sx0 = W / 2 - (total * (ss + 6) - 6) / 2;
    for (let i = 0; i < total; i++) {
      const x = sx0 + i * (ss + 6);
      const k = i < n ? squadSel[i] : squadTry;
      if (!k) { g.fillStyle = 'rgba(255,255,255,0.15)'; rr(x, y, ss, ss * 1.15, 10); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 2; g.setLineDash([5, 4]); g.stroke(); g.setLineDash([]); continue; }
      miniCard(k, x, y, ss, { tryIt: i >= n });
      if (i < n) buttons.push({ id: 'sq_' + k, x, y, w: ss, h: ss * 1.15 });
    }
    y += ss * 1.15 + 16;
    // pool grid
    const nt = nextLocked(L);
    const items = squadPool.slice(); if (nt && !squadTry) items.push('#try');
    const bottomH = 76 + 58 + 40;
    const cols = W > H ? Math.min(11, Math.max(6, Math.floor((W - 40) / 84))) : 5;
    const rows = Math.ceil(items.length / cols);
    const cs = Math.min(76, (W - 30) / cols - 8, (H - y - bottomH) / rows / 1.15 - 8);
    const gx0 = W / 2 - (cols * (cs + 8) - 8) / 2;
    items.forEach((k, i) => {
      const x = gx0 + (i % cols) * (cs + 8), yy = y + Math.floor(i / cols) * (cs * 1.15 + 8);
      if (k === '#try') {
        miniCard(nt, x, yy, cs, { tryIt: true, dim: true });
        txt('🔒 Lv ' + LATE_UNLOCK.find(e => e[0] === nt)[1], x + cs / 2, yy + cs * 0.22, cs * 0.17, '#fff', 'center', 'rgba(40,10,90,0.9)');
        buttons.push({ id: 'sq_info_' + nt, x, y: yy, w: cs, h: cs * 1.15 });
        return;
      }
      const on = squadSel.includes(k);
      miniCard(k, x, yy, cs, { dim: on, check: on, hi: squadInfo === k });
      buttons.push({ id: 'sq_' + k, x, y: yy, w: cs, h: cs * 1.15 });
    });
    y += rows * (cs * 1.15 + 8) + 4;
    // info line
    const info = squadInfo && PLANTS[squadInfo] ? squadInfo : null;
    if (info) txt(PLANTS[info].name + ' — ' + PLANTS[info].desc, W / 2, Math.min(y + 12, H - bottomH + 18), Math.min(16, W * 0.036), '#fff', 'center', 'rgba(20,40,10,0.9)', 800);
    else txt('Tap veggies to add or remove them', W / 2, Math.min(y + 12, H - bottomH + 18), Math.min(15, W * 0.034), 'rgba(255,255,255,0.85)', 'center', null, 700);
    // try-for-free (rewarded)
    const by = H - 76;
    if (nt && !squadTry) adButton('ad_try', 'try_plant', W / 2 - Math.min(170, W * 0.45), by - 54, Math.min(340, W * 0.9), 44, '▶  Try ' + PLANTS[nt].name + ' now');
    const bw = Math.min(150, (W - 40) / 3 - 8);
    button('squad_back', W / 2 - bw * 1.5 - 10, by, bw, 54, 'BACK', { color: ['#d8e2f0', '#8a98b0'], stroke: '#3a4458', ts: 'rgba(30,40,60,0.9)', fs: Math.min(20, bw * 0.17) });
    button('squad_rec', W / 2 - bw / 2, by, bw, 54, 'BEST TEAM', { color: ['#9fd8ff', '#3a8ad6'], stroke: '#123a6a', ts: 'rgba(10,30,70,0.9)', fs: Math.min(18, bw * 0.13) });
    button('squad_go', W / 2 + bw / 2 + 10, by, bw, 54, 'START!', { color: squadSel.length ? ['#9de07a', '#4caf3a'] : ['#ccc', '#999'], stroke: '#1f5f18', ts: 'rgba(20,70,10,0.9)', fs: Math.min(22, bw * 0.17) });
  }
  let bookSel = null, bookPop = 0;
  const unlockedPlants = () => plantsForLevel(Math.min(meta.unlocked, NLEVELS));
  const unlockAt = (k) => { const i = UNLOCK_ORDER.indexOf(k); if (i >= 0) return Math.max(1, i); const e = LATE_UNLOCK.find(e => e[0] === k); return e ? e[1] : 1; };
  function renderBook() {
    renderMenuBg(); overlay(0.62); buttons = [];
    bookPop = Math.max(0, bookPop - 1 / 60);
    const all = Object.keys(PLANTS), have = unlockedPlants();
    const portrait = H > W;
    const ty = portrait && W < 560 ? 84 : Math.max(34, H * 0.06);
    txt('My Veggies', W / 2, ty, Math.min(36, W * 0.075), '#fff6c0');
    coinsLabel(16, 16);
    // grid
    const cols = portrait ? 6 : 7, rows = Math.ceil(all.length / cols);
    const gw = portrait ? W - 24 : W * 0.5, gx = portrait ? 12 : 20, gy = Math.max(64, H * 0.12, ty + 26);
    const gh = portrait ? H * (H < 760 ? 0.31 : 0.4) : H - gy - 90;
    const cs = Math.min(70, gw / cols - 6, gh / rows / 1.15 - 6);
    const gx0 = gx + (gw - cols * (cs + 6) + 6) / 2;
    all.forEach((k, i) => {
      const x = gx0 + (i % cols) * (cs + 6), y = gy + Math.floor(i / cols) * (cs * 1.15 + 6);
      const ok = have.includes(k);
      if (!ok) {
        g.fillStyle = 'rgba(0,0,0,0.35)'; rr(x, y, cs, cs * 1.15, 10); g.fill();
        g.save(); g.globalAlpha = 0.35; withCell(x + cs / 2, y + cs * 0.5, cs * 0.75, () => { g.filter = 'brightness(0)'; drawPlant(k, null, true); }); g.restore(); g.filter = 'none';
        txt('Lv ' + unlockAt(k), x + cs / 2, y + cs * 0.95, cs * 0.2, '#fff', 'center', null, 800);
        buttons.push({ id: 'bk_' + k, x, y, w: cs, h: cs * 1.15 });
        return;
      }
      miniCard(k, x, y, cs, { hi: bookSel === k });
      for (let j = 0; j < plv(k); j++) { g.fillStyle = '#ffe14a'; g.save(); g.translate(x + 7 + j * (cs - 14) / 7, y + 7); star(4); g.restore(); }
      buttons.push({ id: 'bk_' + k, x, y, w: cs, h: cs * 1.15 });
    });
    // detail panel
    const k = bookSel || 'dewcap', d = PLANTS[k], ok = have.includes(k);
    const px = portrait ? 12 : W * 0.53, py = portrait ? gy + rows * (cs * 1.15 + 6) + 8 : gy, pw = portrait ? W - 24 : W * 0.45, ph = portrait ? H - py - 84 : H - gy - 90;
    g.fillStyle = 'rgba(255,250,230,0.95)'; rr(px, py, pw, ph, 20); g.fill(); g.strokeStyle = '#8a5208'; g.lineWidth = 3; g.stroke();
    const isz = Math.min(ph * 0.42, pw * 0.34, 130) * (1 + bookPop * 0.3);
    withCell(px + pw * 0.22, py + ph * 0.26, isz, () => drawPlant(k, null, true));
    const fs = Math.min(24, pw * 0.06);
    txt(d.name, px + pw * 0.45, py + ph * 0.13, fs, '#4a3008', 'left', null);
    txt(d.desc, px + pw * 0.45, py + ph * 0.13 + fs * 1.2, fs * 0.62, '#7a5a28', 'left', null, 700);
    txt('Cost ' + d.cost + ' dew', px + pw * 0.45, py + ph * 0.13 + fs * 2.2, fs * 0.6, '#2f7ab0', 'left', null, 800);
    if (!ok) { txt('🔒 Opens at level ' + unlockAt(k), px + pw / 2, py + ph * 0.62, fs * 0.8, '#7a5a28', 'center', null, 800); }
    else {
      const lv = plv(k);
      txt('Level ' + (lv + 1) + ' / ' + PMAX, px + pw * 0.45, py + ph * 0.13 + fs * 3.4, fs * 0.8, '#4caf3a', 'left', null);
      const sy = Math.max(py + ph * 0.55, py + ph * 0.13 + fs * 4.4);
      for (let j = 0; j < PMAX; j++) { g.save(); g.translate(px + pw / 2 + (j - (PMAX - 1) / 2) * Math.min(30, pw / 10), sy); g.fillStyle = j <= lv ? '#ffe14a' : 'rgba(0,0,0,0.15)'; g.strokeStyle = '#8a5208'; g.lineWidth = 1.5; star(Math.min(12, pw / 28)); g.stroke(); g.restore(); }
      const pow = Math.round((pMul(k) - 1) * 100);
      const what = (k === 'dewcap' || k === 'sunbloom') ? 'faster drops' : (d.dmg || ['bomb', 'chili', 'potato', 'bramble', 'kiwi', 'onion'].includes(k)) ? 'power & health' : k === 'lettuce' ? 'healing & health' : 'health';
      txt('+' + pow + '% ' + what, px + pw / 2, sy + 24, fs * 0.65, '#7a5a28', 'center', null, 800);
      const bw = Math.min(pw * 0.44, 200), bh = Math.min(50, ph * 0.16), by = Math.max(sy + 40, py + ph - bh - 14);
      if (lv >= PMAX - 1) txt('MAX LEVEL!', px + pw / 2, by + bh / 2, fs * 0.9, '#4caf3a', 'center', null);
      else {
        const c = pCost(k);
        button('pup', px + pw / 2 - bw - 6, by, bw, bh, 'Level up ● ' + c, { color: meta.coins >= c ? ['#ffe36a', '#ffb020'] : ['#cccccc', '#999999'], fs: Math.min(bh * 0.36, bw * 0.1) });
        adButton('ad_pup', 'free_upgrade', px + pw / 2 + 6, by, bw, bh, '▶  Free level');
      }
    }
    button('back', W / 2 - 80, H - 70, 160, 54, 'BACK', { color: ['#d8e2f0', '#8a98b0'], stroke: '#3a4458', ts: 'rgba(30,40,60,0.9)', fs: 22 });
  }
  function renderShop() {
    renderMenuBg(); overlay(0.6);
    buttons = [];
    txt('Upgrades', W / 2, Math.max(40, H * 0.09), Math.min(40, W * 0.08), '#fff6c0');
    coinsLabel(16, 16);
    const w = Math.min(W * 0.9, 520), h = Math.min(H * 0.112, 80, (H * 0.83 - 140) / 5 - 12), x = (W - w) / 2;
    UPGRADES.forEach((u, i) => {
      const y = H * 0.17 + i * (h + 12);
      g.fillStyle = 'rgba(255,250,230,0.92)'; rr(x, y, w, h, 16); g.fill(); g.strokeStyle = '#8a5208'; g.lineWidth = 3; g.stroke();
      const lv = meta.upg[u.id];
      txt(u.name, x + 18, y + h * 0.32, h * 0.26, '#4a3008', 'left', null);
      txt(u.desc, x + 18, y + h * 0.62, h * 0.19, '#7a5a28', 'left', null, 700);
      for (let k = 0; k < MAXUP; k++) { g.fillStyle = k < lv ? '#7ddc5a' : 'rgba(0,0,0,0.15)'; rr(x + 18 + k * 22, y + h * 0.78, 18, 8, 4); g.fill(); }
      const bw = Math.min(140, w * 0.3);
      if (lv >= MAXUP) txt('MAX', x + w - bw / 2 - 14, y + h / 2, h * 0.28, '#4caf3a', 'center', null);
      else { const c = upCost(lv); button('up_' + u.id, x + w - bw - 14, y + h * 0.2, bw, h * 0.6, '● ' + c, { color: meta.coins >= c ? ['#ffe36a', '#ffb020'] : ['#cccccc', '#999999'], fs: h * 0.24 }); }
    });
    { // Seed Pouch: extra team slots
      const y = H * 0.17 + 4 * (h + 12), n = meta.slotBuy || 0;
      g.fillStyle = 'rgba(240,250,255,0.92)'; rr(x, y, w, h, 16); g.fill(); g.strokeStyle = '#123a6a'; g.lineWidth = 3; g.stroke();
      txt('Seed Pouch', x + 18, y + h * 0.32, h * 0.26, '#123a6a', 'left', null);
      txt('+1 team slot', x + 18, y + h * 0.62, h * 0.19, '#3a5a7a', 'left', null, 700);
      txt('free at Lv 40 & 70', x + 18 + 52, y + h * 0.82, h * 0.14, '#3a5a7a', 'left', null, 700);
      for (let k = 0; k < 2; k++) { g.fillStyle = k < n ? '#5aa8ff' : 'rgba(0,0,0,0.15)'; rr(x + 18 + k * 22, y + h * 0.78, 18, 8, 4); g.fill(); }
      const bw = Math.min(140, w * 0.3);
      if (n >= 2) txt('MAX', x + w - bw / 2 - 14, y + h / 2, h * 0.28, '#3a8ad6', 'center', null);
      else { const c = SLOT_COST[n]; button('buy_slot', x + w - bw - 14, y + h * 0.2, bw, h * 0.6, '● ' + c, { color: meta.coins >= c ? ['#ffe36a', '#ffb020'] : ['#cccccc', '#999999'], fs: h * 0.24 }); }
    }
    adButton('ad_shop', 'shop_coins', W / 2 - Math.min(150, W * 0.4), H * 0.17 + 5 * (h + 12) + 4, Math.min(300, W * 0.8), 50, '▶  Free coins +' + shopAdAmount());
    button('back', W / 2 - 80, H - 76, 160, 54, 'BACK', { color: ['#d8e2f0', '#8a98b0'], stroke: '#3a4458', ts: 'rgba(30,40,60,0.9)', fs: 22 });
  }
  function renderEnd() {
    renderGame(); overlay(0.55);
    buttons = [];
    const won = state === 'win';
    const pw = Math.min(W * 0.88, 460), ph = Math.min(H * 0.88, 500), px = (W - pw) / 2, py = (H - ph) / 2;
    g.fillStyle = 'rgba(255,250,230,0.96)'; rr(px, py, pw, ph, 24); g.fill(); g.strokeStyle = '#8a5208'; g.lineWidth = 4; g.stroke();
    txt(won ? 'Garden saved!' : 'The slimes got in!', W / 2, py + ph * 0.12, Math.min(34, pw * 0.08), won ? '#4caf3a' : '#d64a4a', 'center', 'rgba(255,255,255,0.9)');
    if (won) {
      for (let k = 0; k < 3; k++) { g.save(); g.translate(W / 2 + (k - 1) * 56, py + ph * 0.28 + (k === 1 ? -8 : 0)); g.fillStyle = k < G.stars ? '#ffe14a' : 'rgba(0,0,0,0.15)'; g.strokeStyle = '#8a5208'; g.lineWidth = 3; star(24); g.stroke(); g.restore(); }
      txt('+' + (G.doubled ? G.reward * 2 : G.reward) + ' coins' + (G.doubled ? '  (x2!)' : ''), W / 2, py + ph * 0.38, 22, '#a86a08', 'center', null);
      if (!G.doubled) adButton('ad_win', 'win_x2', W / 2 - pw * 0.32, py + ph * 0.44, pw * 0.64, 44, '▶  x2  +' + G.reward);
      if (G.newPlant) {
        txt('New veggie unlocked!', W / 2, py + ph * 0.59, 18, '#4a3008', 'center', null, 800);
        withCell(W / 2, py + ph * 0.69, Math.min(70, ph * 0.15), () => drawPlant(G.newPlant, null, true));
        txt(PLANTS[G.newPlant].name + ' — ' + PLANTS[G.newPlant].desc, W / 2, py + ph * 0.79, 15, '#7a5a28', 'center', null, 700);
      } else if (level >= NLEVELS) txt('You beat every level! Amazing!', W / 2, py + ph * 0.66, 18, '#4a3008', 'center', null, 800);
    } else {
      withCell(W / 2, py + ph * 0.38, Math.min(110, ph * 0.26), () => drawEnemy({ type: 'gloop', seed: 1, eating: { }, slowT: 0, flash: 0, jump: 0, armor: 0 }));
      txt('Try planting more Carrot Blasters early!', W / 2, py + ph * 0.6, 16, '#7a5a28', 'center', null, 700);
      if (!G.continued) adButton('ad_continue', 'continue', W / 2 - pw * 0.36, py + ph * 0.68, pw * 0.72, 48, '▶  Keep going! +1 ♥');
    }
    const bw = pw * 0.42, bh = 56;
    if (won && level < NLEVELS) button('next', W / 2 - bw - 6, py + ph - bh - 22, bw, bh, 'NEXT');
    else button('retry', W / 2 - bw - 6, py + ph - bh - 22, bw, bh, won ? 'REPLAY' : 'RETRY');
    button('menu', W / 2 + 6, py + ph - bh - 22, bw, bh, 'MENU', { color: ['#9de07a', '#4caf3a'], stroke: '#1f5f18', ts: 'rgba(20,70,10,0.9)' });
  }
  function renderPause() {
    renderGame(); overlay(0.5); buttons = [];
    txt('Paused', W / 2, H * 0.3, Math.min(54, W * 0.1), '#fff6c0');
    const bw = Math.min(260, W * 0.6), bx = (W - bw) / 2;
    button('resume', bx, H * 0.42, bw, 60, 'RESUME');
    button('restart', bx, H * 0.42 + 74, bw, 54, 'RESTART', { color: ['#9fd8ff', '#3a8ad6'], stroke: '#123a6a', ts: 'rgba(10,30,70,0.9)' });
    button('menu', bx, H * 0.42 + 140, bw, 54, 'MENU', { color: ['#9de07a', '#4caf3a'], stroke: '#1f5f18', ts: 'rgba(20,70,10,0.9)' });
    if (G3 && window.Garden3D) { const gl = { auto: 'AUTO', low: 'LOW', med: 'MID', high: 'HIGH' }[window.Garden3D.gfx] || 'AUTO'; button('gfx', W - 16 - 44 - 10 - 118, 18, 118, 40, 'Graphics: ' + gl, { color: ['#c8e8ff', '#5a8ad0'], stroke: '#1a3a6a', ts: 'rgba(10,30,70,0.9)', fs: 15 }); }
    iconBtn('mute', W - 16 - 22, 16 + 22, 22, drawMuteIcon);
  }

  // ---------- Input ----------
  let hover = null;
  function ptr(e) { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  cv.addEventListener('pointermove', (e) => { hover = ptr(e); });
  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault(); Sound.ensure();
    const p = ptr(e); hover = p;
    const b = buttons.find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
    if (b) { onButton(b.id); return; }
    if (state !== 'play' || paused) return;
    const c = cards.find(c => p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h);
    if (c) { pickCard(c.k); return; }
    // dew drops (generous hit radius for small fingers)
    let best = null, bd = lay.cell * 0.6;
    for (const dr of drops) { if (dr.fly >= 0) continue; const [x, y] = dropPos(dr); const d = Math.hypot(x - p.x, y - p.y); if (d < bd) { bd = d; best = dr; } }
    if (best) { collectDrop(best); return; }
    const cell = cellAt(p.x, p.y);
    if (cell && sel) placeAt(cell.row, cell.col);
    else if (!cell) sel = null;
  });
  function pickCard(k) {
    if (k === 'shovel') { sel = sel === 'shovel' ? null : 'shovel'; Sound.click(); return; }
    const d = PLANTS[k];
    if (G.cds[k] > 0) { Sound.deny(); showToast('Still growing…'); return; }
    if (G.dew < d.cost) { Sound.deny(); showToast('Need more dew!'); return; }
    sel = sel === k ? null : k; Sound.click();
  }
  function placeAt(row, col) {
    const ex = plantAt(row, col);
    if (sel === 'shovel') { if (ex) { plants.splice(plants.indexOf(ex), 1); Sound.squish(); for (let i = 0; i < 8; i++) part(row, col + 0.5, { col: '#7a5a2a', sp: 2, size: 0.06 }); sel = null; } return; }
    const d = PLANTS[sel];
    if (ex && !(sel === 'pumpkin' && SHELLABLE(ex))) { Sound.deny(); if (sel === 'pumpkin') showToast('Pumpkin fits over a veggie or on grass'); return; }
    if (G.dew < d.cost || G.cds[sel] > 0) { Sound.deny(); sel = null; return; }
    G.dew -= d.cost; G.cds[sel] = d.cd * (1 - meta.upg.cd * 0.1);
    if (ex) { putShell(ex); } else addPlant(sel, row, col);
    Sound.plant();
    sel = null;
  }
  function onButton(id) {
    Sound.click();
    if (id === 'mute') { Sound.toggle(); return; }
    if (id === 'gfx') { const L = ['auto', 'low', 'med', 'high']; const v = L[(L.indexOf(window.Garden3D.gfx) + 1) % 4]; window.Garden3D.setQ(v); return; }
    if (id === 'play') { startLevel(Math.min(meta.unlocked, NLEVELS)); return; }
    if (id === 'levels') { levelPage = Math.max(0, worldOf(Math.min(meta.unlocked, NLEVELS))); setState('levels'); return; }
    if (id === 'wprev') { levelPage = Math.max(0, levelPage - 1); return; }
    if (id === 'wnext') { levelPage = Math.min(WORLDS.length - 1, levelPage + 1); return; }
    if (id === 'shop') { setState('shop'); return; }
    if (id === 'book') { bookSel = bookSel || 'dewcap'; setState('book'); return; }
    if (id.startsWith('bk_')) { bookSel = id.slice(3); Sound.click(); return; }
    if (id === 'pup') { const k = bookSel, c = pCost(k); if (plv(k) < PMAX - 1 && meta.coins >= c) { meta.coins -= c; meta.plv[k] = plv(k) + 1; meta.save(); Sound.win(); bookPop = 0.5; } else Sound.deny(); return; }
    if (id === 'ad_pup') { const k = bookSel; if (plv(k) < PMAX - 1) Ads.rewarded('free_upgrade').then(ok => { if (ok && plv(k) < PMAX - 1) { meta.plv[k] = plv(k) + 1; meta.save(); Sound.win(); bookPop = 0.5; showToast(PLANTS[k].name + ' leveled up!'); } }); return; }
    if (id === 'back' || id === 'menu') { setState('menu'); paused = false; return; }
    if (id.startsWith('lv')) { startLevel(+id.slice(2)); return; }
    if (id.startsWith('sq_info_')) { squadInfo = id.slice(8); return; }
    if (id.startsWith('sq_')) { squadToggle(id.slice(3)); return; }
    if (id === 'squad_rec') { squadSel = recommend(squadL, squadPool, slotsFor(squadL)); squadSel.sort((a, b) => squadPool.indexOf(a) - squadPool.indexOf(b)); showToast('Recommended team!'); return; }
    if (id === 'squad_go') { if (!squadSel.length) { Sound.deny(); return; } meta.squad = squadSel.slice(); meta.save(); newLevel(squadL, squadSel, squadTry); return; }
    if (id === 'squad_back') { setState('menu'); return; }
    if (id === 'ad_try') { const k = nextLocked(squadL); if (k) Ads.rewarded('try_plant').then(ok => { if (ok) { squadTry = k; squadInfo = k; Sound.win(); showToast(PLANTS[k].name + ' joins for this level!'); } }); return; }
    if (id === 'buy_slot') { const n = meta.slotBuy || 0, c = SLOT_COST[n]; if (n < 2 && meta.coins >= c) { meta.coins -= c; meta.slotBuy = n + 1; meta.save(); Sound.win(); showToast('+1 team slot!'); } else Sound.deny(); return; }
    if (id.startsWith('up_')) { const u = id.slice(3), lv = meta.upg[u], c = upCost(lv); if (lv < MAXUP && meta.coins >= c) { meta.coins -= c; meta.upg[u]++; meta.save(); Sound.win(); } else Sound.deny(); return; }
    if (id === 'intro_ok') { if (G && G.intro) { meta.seen[G.intro.key] = 1; meta.save(); G.intro = null; paused = false; } return; }
    if (id === 'pause') { if (G && G.intro) return; setState('pause'); return; }
    if (id === 'resume') { setState('play'); return; }
    if (id === 'restart') { newLevel(level, lastSquad && lastSquad.squad, lastSquad && lastSquad.tryK); return; }
    if (id === 'retry') { Ads.interstitial('between_levels').then(() => startLevel(level)); return; }
    if (id === 'next') { Ads.interstitial('between_levels').then(() => startLevel(Math.min(level + 1, NLEVELS))); return; }
    if (id === 'daily') { if (!daily.claimed) { daily.claimed = true; meta.coins += dailyAmount(); meta.save(); store.set('daily', daily); Sound.win(); showToast('+' + dailyAmount() + ' coins!'); } return; }
    if (id === 'ad_daily') { Ads.rewarded('daily_x2').then(ok => { if (ok) { daily.doubled = true; meta.coins += dailyAmount(); meta.save(); store.set('daily', daily); Sound.win(); showToast('+' + dailyAmount() + ' bonus coins!'); } }); return; }
    if (id === 'ad_shop') { Ads.rewarded('shop_coins').then(ok => { if (ok) { const a = shopAdAmount(); meta.coins += a; meta.save(); Sound.win(); showToast('+' + a + ' coins!'); } }); return; }
    if (id === 'ad_win') { if (G && !G.doubled) Ads.rewarded('win_x2').then(ok => { if (ok && !G.doubled) { G.doubled = true; meta.coins += G.reward; meta.save(); Sound.win(); } }); return; }
    if (id === 'ad_continue') { if (G && G.lost && !G.continued) Ads.rewarded('continue').then(ok => { if (ok) continueLevel(); }); return; }
    if (id === 'speed') { speed = speed === 1 ? 2 : 1; return; }
  }
  window.addEventListener('keydown', (e) => {
    Sound.ensure();
    if (e.key === 'm' || e.key === 'M') { Sound.toggle(); return; }
    if (state === 'play') {
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { if (sel && e.key === 'Escape') sel = null; else setState('pause'); return; }
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= G.avail.length) pickCard(G.avail[n - 1]);
      if (e.key === '0' || e.key === 's' || e.key === 'S') pickCard('shovel');
    } else if (state === 'pause' && (e.key === 'p' || e.key === 'P' || e.key === 'Escape')) setState('play');
  });
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') setState('pause'); });

  // ---------- Loop ----------
  let lastT = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    menuT += dt;
    if (toast) { toast.t -= dt; if (toast.t <= 0) toast = null; }
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (state === 'play') {
      if (!paused && !Platform.adPlaying && G && !G.lost) { for (let i = 0; i < speed; i++) update(dt); }
      else if (G && G.lost) { t += dt; }
      renderGame();
    } else if (state === 'menu') renderMenu();
    else if (state === 'levels') renderLevels();
    else if (state === 'shop') renderShop();
    else if (state === 'squad') renderSquad();
    else if (state === 'book') renderBook();
    else if (state === 'win' || state === 'lose') renderEnd();
    else if (state === 'pause') renderPause();
    if (toast && state !== 'play') { g.globalAlpha = clamp(toast.t, 0, 1); g.fillStyle = 'rgba(20,40,20,0.7)'; rr(W / 2 - 170, H * 0.5 - 22, 340, 44, 22); g.fill(); txt(toast.txt, W / 2, H * 0.5, 18, '#fff'); g.globalAlpha = 1; }
    requestAnimationFrame(frame);
  }
  resize();
  Platform.loadingStop();
  requestAnimationFrame(frame);

  // test hooks (harmless)
  window.__vb = {
    get state() { return state; }, WORLDS, NLEVELS, BOSS_LEVELS, setUpg: (n) => { for (const k in meta.upg) meta.upg[k] = n; }, daily, Ads, press: (id) => onButton(id), get buttons() { return buttons.map(b => b.id); }, get G() { return G; }, plants, enemies, meta, start: newLevel,
    place: (type, r, c) => { if (!plantAt(r, c)) return addPlant(type, r, c); }, spawn: (type, r, x) => addEnemy(type, r, x),
    setState, collectAll: () => drops.forEach(collectDrop), step: (n) => { for (let i = 0; i < n && state === 'play' && G && !G.lost && !G.won; i++) update(0.05); }, buy: (type, r, c) => { const d = PLANTS[type]; const ex = plantAt(r, c); if (G.dew >= d.cost && (!ex || (type === 'pumpkin' && SHELLABLE(ex)))) { G.dew -= d.cost; if (ex) putShell(ex); else addPlant(type, r, c); return true; } return false; },
    startLevel, pMul, ENEMIES, setBoss: (e, b) => { e.boss = b; }, get bookSel() { return bookSel; }, get squad() { return { sel: squadSel, pool: squadPool, tryK: squadTry, L: squadL }; }, slotsFor, recommend, PLANTS, LATE_UNLOCK, plantsForLevel
  };
})();
