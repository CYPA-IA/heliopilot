/* ==========================================================================
   HélioPilot — compass.js
   Boussole terrain via DeviceOrientationEvent.
   - iOS (Safari ≥ 13) : autorisation explicite + webkitCompassHeading.
   - Android (Chrome) : évènement « deviceorientationabsolute » (alpha absolu).
   Nécessite un contexte sécurisé (HTTPS) sur mobile.
   ========================================================================== */
(function (HP) {
  'use strict';
  const U = HP.utils;

  let eventName = null;
  let smoothed = null;
  let lastTs = 0;
  let onHeading = null;

  /** Rotation de l'écran (portrait = 0, paysage = 90 / 270) */
  function screenAngle() {
    if (screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
    return typeof window.orientation === 'number' ? window.orientation : 0;
  }

  function handle(e) {
    let h = null;
    if (typeof e.webkitCompassHeading === 'number' && !isNaN(e.webkitCompassHeading)) {
      h = e.webkitCompassHeading;                         // iOS : déjà un cap (sens horaire)
    } else if (e.alpha != null && (e.absolute === true || eventName === 'deviceorientationabsolute')) {
      h = 360 - e.alpha;                                  // alpha : sens anti-horaire depuis le nord
    }
    if (h == null) return;
    h = U.norm360(h + screenAngle());

    // Lissage circulaire (évite le saut 359° → 0°)
    if (smoothed == null) smoothed = h;
    else smoothed = U.norm360(smoothed + (((h - smoothed + 540) % 360) - 180) * 0.25);

    lastTs = Date.now();
    if (onHeading) onHeading(smoothed);
  }

  /**
   * Démarre l'écoute. DOIT être appelée directement depuis un geste
   * utilisateur (clic) pour que la demande d'autorisation iOS soit acceptée.
   * @returns {Promise<{ok: boolean, reason?: string}>}
   */
  function start(cb) {
    if (typeof window.DeviceOrientationEvent === 'undefined') {
      return Promise.resolve({ ok: false, reason: "Ce navigateur ne fournit pas l'orientation de l'appareil." });
    }
    if (!window.isSecureContext) {
      return Promise.resolve({ ok: false, reason: 'La boussole exige une connexion sécurisée (HTTPS).' });
    }
    const ask = typeof DeviceOrientationEvent.requestPermission === 'function'
      ? DeviceOrientationEvent.requestPermission()   // appel synchrone dans le geste utilisateur
      : Promise.resolve('granted');

    return ask.then((res) => {
      if (res !== 'granted') return { ok: false, reason: "Autorisation d'accès aux capteurs refusée." };
      stop();
      onHeading = cb;
      smoothed = null;
      lastTs = 0;
      eventName = ('ondeviceorientationabsolute' in window) ? 'deviceorientationabsolute' : 'deviceorientation';
      window.addEventListener(eventName, handle, true);
      return { ok: true };
    }).catch((err) => ({ ok: false, reason: 'Autorisation impossible : ' + (err && err.message ? err.message : err) }));
  }

  function stop() {
    if (eventName) window.removeEventListener(eventName, handle, true);
    eventName = null;
    onHeading = null;
  }

  /** Le capteur a-t-il envoyé un cap récemment ? */
  function isReceiving() { return Date.now() - lastTs < 2500; }

  HP.compass = { start, stop, isReceiving };
})(window.HP = window.HP || {});
