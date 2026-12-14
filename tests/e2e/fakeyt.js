// Nachbau der YouTube IFrame API für E2E-Tests. Zeitraffer: 10 Video-Sekunden pro 100 ms.
window.__ytlog = [];
// Brief 23 (Issue 48): iOS-Regeln, nur mit window.__ytIos (setzt der Test im iPhone-Profil, sonst verhält sich der Nachbau wie bisher).
// WebKit auf dem iPhone erlaubt ohne Nutzergeste nur stumme Wiedergabe:
//   unMute ohne Geste hält ein stumm gestartetes, laufendes Video an (state 2, Zeile "ios pause on unmute").
//   Ein lauter Start ohne Geste läuft wie in Max' Diag (05.11. 19:58) erst an (state 1) und hält sich nach 1,5 s selbst an (state 2,
//   Zeile "ios play then pause"); jeder weitere laute Start ohne Geste bleibt ohne Wirkung ("ios play refused", kein Zustandswechsel).
// Eine Geste (pointerup, touchend, click, keydown, Loslassen der Maus) gilt nur synchron im Handler dieses Ereignisses (window.event), so wie
// WebKit sie über postMessage an das IFrame weiterreicht. Ein Zeitgeber oder ein Effekt danach trägt sie nicht. Hat das Element eines Players
// einmal in einer Geste gespielt oder wurde es in einer Geste laut geschaltet, ist es freigeschaltet und spielt danach auch ohne Geste laut
// (wie das <video> im echten IFrame, WebKit hebt die Sperre bei play und setMuted in einer Geste auf).
// window.__ytGestureLost (nur Tests, Variante c): die Geste kommt nicht im IFrame an, so als trüge postMessage sie auf dem Gerät nicht. Dann gilt auch
// keine frühere Freischaltung (sie wäre auf demselben Weg verloren gegangen).
window.__ytInGesture = () => { if (window.__ytGestureLost) return false; const e = window.event; return !!e && ['pointerup', 'touchend', 'click', 'keydown', 'mouseup'].includes(e.type); };
window.YT = { PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 }, Player: function (el, opts) {
  // Wie die echte API bei ungültiger ID: der Konstruktor wirft (IDs mit Anfang throwvid)
  if (/^throwvid/.test(opts.videoId || '')) throw new Error('Invalid video id. (nachgebaut)');
  const ev = opts.events; let vid = opts.videoId, t = 0, endAt = Infinity, st = -1, muted = true, timer = null;
  // iOS-Regeln (siehe oben): freigeschaltet nach dem ersten Spielen oder Lautschalten in einer Geste, gesperrt nach dem ersten abgelehnten lauten Start
  let unlocked = false, blocked = false;
  const ios = () => !!window.__ytIos;
  const gesture = () => window.__ytInGesture();
  const free = () => unlocked && !window.__ytGestureLost;
  const f = document.createElement('div');
  f.style.cssText = 'width:100%;height:100%;display:flex;align-items:center;justify-content:center;color:#fff;font:18px sans-serif;background:#123';
  el.replaceWith(f);
  f.__player = this;
  const paint = () => { f.textContent = `${vid} t=${t.toFixed(0)} state ${st}${muted ? ' stumm' : ' TON'}`; };
  const set = (s) => { st = s; paint(); ev.onStateChange && ev.onStateChange({ data: s }); };
  const arg = (a) => (typeof a === 'string' ? { videoId: a } : a);
  const run = () => { clearInterval(timer); timer = setInterval(() => { t += window.__ytStep ?? (window.__ytSlow ? 0.1 : 10); paint(); if (t >= endAt) { clearInterval(timer); t = endAt; set(0); } }, 100); set(1); };
  // Wie bei YouTube: Zustandswechsel kommt erst nach dem Start, ein pauseVideo im Callback stoppt den Lauf
  const play = () => {
    // Issue 54 (nur Tests, window.__ytStartHang): der Start kommt nie auf PLAYING, wie in Max' Diag 10.11. (state 3, dann -1, 35 s lang). Gilt für jeden
    // Start, mit und ohne Geste, bis der Test den Schalter löscht.
    if (window.__ytStartHang) {
      window.__ytlog.push('ios start hang ' + vid);
      clearInterval(timer);
      set(3);
      const v0 = vid;
      setTimeout(() => { if (window.__ytStartHang && vid === v0 && st === 3) set(-1); }, 300);
      return;
    }
    if (ios()) {
      if (gesture()) { unlocked = true; blocked = false; window.__ytlog.push('ios play in gesture ' + vid); }
      else if (!muted && !free()) {
        if (blocked) { window.__ytlog.push('ios play refused ' + vid); clearInterval(timer); return; }
        blocked = true;
        window.__ytlog.push('ios play then pause ' + vid);
        run();
        const v0 = vid;
        setTimeout(() => { if (blocked && vid === v0 && st === 1) { clearInterval(timer); set(2); } }, 1500);
        return;
      }
    }
    // Runde 84 (nur Tests, window.__ytDelay[videoId] in ms oder window.__ytStartDelay für alle): das erste Bild kommt verzögert (Zustand 3 bis dahin), ohne Fehler.
    // Ohne diese Schalter ändert sich nichts.
    const dl = (window.__ytDelay && window.__ytDelay[vid]) || window.__ytStartDelay || 0;
    if (dl) {
      clearInterval(timer);
      set(3);
      const v0 = vid;
      setTimeout(() => { if (vid === v0 && st === 3) run(); }, dl);
      return;
    }
    run();
  };
  this.loadVideoById = (a) => {
    a = arg(a); vid = a.videoId; t = a.startSeconds ?? 0; endAt = a.endSeconds ?? 600; window.__ytlog.push('load ' + vid + ' ' + t + '-' + endAt);
    // Wie YouTube bei gesperrten oder gelöschten Videos: Fehler 150 statt Wiedergabe (IDs mit Anfang errorvid)
    if (/^errorvid/.test(vid)) { st = -1; paint(); setTimeout(() => ev.onError && ev.onError({ data: 150 }), 20); return; }
    play();
  };
  this.cueVideoById = (a) => {
    a = arg(a); vid = a.videoId; t = a.startSeconds ?? 0; endAt = a.endSeconds ?? 600; clearInterval(timer); window.__ytlog.push('cue ' + vid);
    // Wie YouTube: auch ein nur vorbereitetes (cue) gesperrtes Video meldet Fehler 150, nicht erst beim Start (Brief 23: auf iOS wird nur per cue vorbereitet)
    if (/^errorvid/.test(vid)) { st = -1; paint(); setTimeout(() => ev.onError && ev.onError({ data: 150 }), 20); return; }
    set(5);
  };
  this.playVideo = () => play();
  this.pauseVideo = () => { clearInterval(timer); if (st === 1) set(2); };
  this.mute = () => { muted = true; paint(); };
  this.unMute = () => {
    if (ios() && gesture()) unlocked = true;
    if (muted && ios() && !free() && !gesture() && st === 1) { muted = false; window.__ytlog.push('ios pause on unmute ' + vid); clearInterval(timer); set(2); return; }
    muted = false; window.__ytlog.push('unmute'); paint();
  };
  this.isMuted = () => muted;
  this.getCurrentTime = () => t; this.getDuration = () => 600; this.getPlayerState = () => st; this.seekTo = (s) => { t = s; }; this.setPlaybackRate = (r) => { window.__ytlog.push('rate ' + r); };
  // Lautheit (Entscheidung 16): YouTube kann nur absenken, der Test liest die Lautstärke aus dem Protokoll
  this.setVolume = (v) => { window.__ytlog.push('volume ' + v); };
  this.destroy = () => clearInterval(timer);
  // Nur für Tests: Zustand erzwingen (Puffern, Cue, Pause, Ende), ohne Zeitraffer anzuhalten oder zu starten
  this.__force = (s) => { if (s !== 1) clearInterval(timer); set(s); };
  // Nur mit window.__netFaults (Offline-Test): wie der echte Player stockt er ohne Netz (Puffern) und läuft nach der Rückkehr von selbst weiter
  if (window.__netFaults) {
    window.addEventListener('offline', () => { if (st === 1) { clearInterval(timer); this.__stalled = true; set(3); } });
    window.addEventListener('online', () => { if (this.__stalled) { this.__stalled = false; play(); } });
  }
  setTimeout(() => ev.onReady && ev.onReady(), 30);
}};
window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady();
// Eigene Streams (hls) laufen im Runner nicht: das <video>-Element verhält sich wie die nachgebaute API (gleicher Zeitraffer, kein Netz).
(() => {
  const P = HTMLMediaElement.prototype;
  // Kann schon früh eingebaut sein (background.mjs): dann nicht ein zweites Mal, sonst laufen die alten Zeitgeber weiter
  if (P.__fake) return;
  P.__fake = true;
  const timers = new WeakMap();
  const emit = (el, n) => el.dispatchEvent(new Event(n));
  const def = (k, d) => Object.defineProperty(P, k, { configurable: true, ...d });
  // Nur mit window.__cont (Audio-Reiter-Test): die Zeit läuft stetig mit playbackRate wie in einem echten Browser, timeupdate kommt nur alle window.__tuMs (Standard 250 ms)
  def('currentTime', { get() { return window.__cont && this.__p === false ? (this.__t || 0) + ((performance.now() - (this.__at || 0)) / 1000) * (this.__pr ?? 1) : this.__t || 0; }, set(v) { this.__t = v; this.__at = performance.now(); } });
  def('paused', { get() { return this.__p !== false; } });
  def('ended', { get() { return !!this.__e; } });
  def('duration', { get() { return 600; } });
  // Tempo ebenfalls nachgebaut: ein echtes playbackRate auf einem Element ohne Medium bringt WebKit im Runner bei aktiver Media Session zum Absturz
  def('playbackRate', { get() { return this.__pr ?? 1; }, set(v) { if (window.__cont && this.__p === false) { this.__t = this.currentTime; this.__at = performance.now(); } this.__pr = v; } });
  def('defaultPlaybackRate', { get() { return this.__dpr ?? 1; }, set(v) { this.__dpr = v; } });
  def('src', { get() { return this.__src || ''; }, set(v) { this.__src = v; } });
  def('error', { get() { return this.__err || null; } });
  // Nur mit window.__netFaults (Offline-Test): Ein Element, dessen Quelle ohne Netz nicht nachlädt, meldet nach window.__netErrAfterMs
  // (Standard 4 s) einen Netzfehler (MEDIA_ERR_NETWORK, Code 2). Der Fehler ist wie im Browser endgültig, bis load() neu lädt.
  const live = new Set();
  if (window.__netFaults) {
    window.addEventListener('offline', () => {
      for (const el of live) {
        if (el.__p !== false) continue;
        clearInterval(timers.get(el)); emit(el, 'waiting');
        el.__stall = setTimeout(() => { el.__err = { code: 2 }; el.__p = true; emit(el, 'error'); }, window.__netErrAfterMs ?? 4000);
      }
    });
    window.addEventListener('online', () => {
      for (const el of live) if (el.__stall && !el.__err) { clearTimeout(el.__stall); el.__stall = 0; el.play(); }
    });
  }
  // Wie die Spezifikation: load() hält ein laufendes Element an (paused wird true, ohne pause-Ereignis) und löscht einen Fehler
  P.load = function () { this.__err = null; clearInterval(timers.get(this)); this.__p = true; setTimeout(() => emit(this, 'loadedmetadata'), 20); setTimeout(() => { if (!window.__noCpt) emit(this, 'canplaythrough'); }, 30); };
  P.play = function () {
    // Nur mit window.__mediaNoStart (Issue 57): das Element startet nie, wie ein Stream ohne Daten (kein playing, kein Zustand PLAYING, kein erstes Bild)
    if (window.__mediaNoStart) return new Promise(() => {});
    if (this.__err) return Promise.reject(new DOMException('The media resource is not supported', 'NotSupportedError'));
    live.add(this);
    clearInterval(timers.get(this));
    this.__p = false; this.__e = false;
    if (window.__cont) {
      this.__at = performance.now();
      timers.set(this, setInterval(() => emit(this, 'timeupdate'), window.__tuMs ?? 250));
    } else timers.set(this, setInterval(() => { this.__t = (this.__t || 0) + (window.__ytStep ?? (window.__ytSlow ? 0.1 : 10)); emit(this, 'timeupdate'); }, 100));
    emit(this, 'playing');
    return Promise.resolve();
  };
  P.pause = function () { clearInterval(timers.get(this)); if (this.__p === false) { if (window.__cont) this.__t = this.currentTime; this.__p = true; emit(this, 'pause'); } };
  // Nur mit window.__srcTrack (Reiterwechsel-Test, Issue 59): removeAttribute('src') leert die nachgebaute Quelle wie im Browser, und window.__fakeMedia()
  // liefert alle Elemente mit Quelle samt Besitzer (slotN am Attribut data-slot, deck am Audio-Deck). Das echte src-Attribut bleibt unberührt, sonst lüde der Runner den Stream.
  if (window.__srcTrack) {
    const ra = Element.prototype.removeAttribute;
    P.removeAttribute = function (n) { if (n === 'src') this.__src = ''; return ra.call(this, n); };
    window.__fakeMedia = () => [...document.querySelectorAll('audio,video')].filter((e) => e.__src).map((e) => {
      const sl = e.closest('[data-slot]');
      return { tag: e.tagName.toLowerCase(), owner: sl ? 'slot' + sl.getAttribute('data-slot') : e.dataset.core === 'audio-deck' ? 'deck' : 'unknown', src: String(e.__src).slice(0, 60) };
    });
  }
})();
