/* ==========================================================================
   HélioPilot — utils.js
   Fonctions utilitaires : angles, formats français, dates locales.
   Toutes les briques de l'application sont rangées dans l'espace de noms HP.
   ========================================================================== */
(function (HP) {
  'use strict';

  const RAD = Math.PI / 180;
  const CARDINAUX = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
                     'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];

  /** Ramène un angle dans [0, 360[ */
  function norm360(d) { return ((d % 360) + 360) % 360; }

  /** Écart angulaire absolu le plus court entre deux caps (0–180°) */
  function angleDiff(a, b) {
    const d = Math.abs(norm360(a) - norm360(b));
    return d > 180 ? 360 - d : d;
  }

  /** Interpolation angulaire (gère le passage 359° → 0°) */
  function lerpAngle(a, b, t) {
    const d = ((b - a + 540) % 360) - 180;
    return norm360(a + d * t);
  }

  /** Point cardinal français sur 16 secteurs (ex. 195° → « SSO ») */
  function cardinal(d) { return CARDINAUX[Math.round(norm360(d) / 22.5) % 16]; }

  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function isValidDate(d) { return d instanceof Date && !isNaN(d.getTime()); }

  /** Date → « HH:MM » (heure locale du navigateur) ou « — » si invalide */
  function formatTime(d) {
    return isValidDate(d) ? pad2(d.getHours()) + ':' + pad2(d.getMinutes()) : '—';
  }

  /** Minutes → « 13 h 42 min » */
  function formatDuration(min) {
    if (!isFinite(min)) return '—';
    let h = Math.floor(min / 60);
    let m = Math.round(min - h * 60);
    if (m === 60) { h += 1; m = 0; }
    if (h === 0) return m + ' min';
    return h + ' h ' + pad2(m) + ' min';
  }

  function minutesToHHMM(m) {
    m = ((Math.round(m) % 1440) + 1440) % 1440;
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }

  function hhmmToMinutes(s) {
    const r = /^(\d{1,2}):(\d{2})$/.exec(s || '');
    if (!r) return null;
    const v = +r[1] * 60 + +r[2];
    return v >= 0 && v < 1440 ? v : null;
  }

  /** Arrondi au pas de 5 minutes (borné à 23:55) */
  function roundTo5(m) { return Math.min(1435, Math.round(m / 5) * 5); }

  /** Date locale → « AAAA-MM-JJ » */
  function dateToISO(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  /** « AAAA-MM-JJ » + minutes → Date locale (null si invalide) */
  function isoToDate(iso, minutes) {
    const r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!r) return null;
    const m = minutes == null ? 720 : minutes;
    const d = new Date(+r[1], +r[2] - 1, +r[3], Math.floor(m / 60), m % 60, 0, 0);
    return isValidDate(d) ? d : null;
  }

  /** Nombre au format français (virgule décimale) */
  function fmt(n, dec) {
    if (!isFinite(n)) return '—';
    return n.toLocaleString('fr-FR', { minimumFractionDigits: dec || 0, maximumFractionDigits: dec || 0 });
  }

  /** Date → « samedi 21 juin 2025 » */
  function frDate(d, opts) {
    return d.toLocaleDateString('fr-FR', opts || { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  function debounce(fn, ms) {
    let t;
    return function () {
      const args = arguments, ctx = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(ctx, args); }, ms);
    };
  }

  function escapeHTML(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  HP.utils = {
    RAD, norm360, angleDiff, lerpAngle, cardinal, clamp, pad2, isValidDate,
    formatTime, formatDuration, minutesToHHMM, hhmmToMinutes, roundTo5,
    dateToISO, isoToDate, fmt, frDate, debounce, escapeHTML
  };
})(window.HP = window.HP || {});
