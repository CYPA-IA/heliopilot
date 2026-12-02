/* ==========================================================================
   HélioPilot — state.js
   Persistance : paramètres d'URL (partage), favoris et préférences
   (localStorage). Aucune donnée ne quitte le navigateur.
   ========================================================================== */
(function (HP) {
  'use strict';
  const U = HP.utils;
  const FAV_KEY = 'heliopilot:favoris:v1';
  const PREF_KEY = 'heliopilot:prefs:v1';

  /* Trajectoires affichées, codées sur une lettre dans l'URL (?vue=ehjp) */
  const SHOW_CODES = { summer: 'e', winter: 'h', day: 'j', now: 'p' };

  /** Lit et valide les paramètres de l'URL (?lat=…&lng=…&date=…&time=…) */
  function readURL() {
    const p = new URLSearchParams(location.search);
    const out = {};
    const num = (k) => (p.has(k) && p.get(k) !== '' ? parseFloat(p.get(k)) : NaN);

    const lat = num('lat'), lng = num('lng');
    if (isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      out.lat = lat; out.lng = lng; out.fromURL = true;
    }
    if (U.isoToDate(p.get('date'))) out.date = p.get('date');
    const t = U.hhmmToMinutes(p.get('time'));
    if (t !== null) out.minutes = U.roundTo5(t);
    const z = num('z');
    if (isFinite(z) && z >= 3 && z <= 21) out.zoom = Math.round(z);
    if (p.get('fond') === 'cadastre') out.base = 'cadastre';
    const adr = (p.get('adr') || '').trim();
    if (adr) out.label = adr.slice(0, 200);
    if (p.has('vue')) {
      const v = p.get('vue');
      out.show = {};
      Object.keys(SHOW_CODES).forEach((k) => { out.show[k] = v.indexOf(SHOW_CODES[k]) >= 0; });
    }
    return out;
  }

  function toParams(st) {
    const p = new URLSearchParams();
    p.set('lat', st.lat.toFixed(6));
    p.set('lng', st.lng.toFixed(6));
    p.set('date', st.date);
    p.set('time', U.minutesToHHMM(st.minutes));
    p.set('z', String(st.zoom));
    p.set('fond', st.base);
    p.set('vue', Object.keys(SHOW_CODES).filter((k) => st.show[k]).map((k) => SHOW_CODES[k]).join(''));
    return p;
  }

  /** Libellés provisoires qui ne doivent pas être enregistrés dans le lien */
  const TRANSIENT = /^(Point sélectionné|Recherche de l'adresse…|Castres \(Tarn\))$/;

  const qs = (st, label) => {
    const p = toParams(st);
    if (label && !TRANSIENT.test(label)) p.set('adr', label.slice(0, 200));
    return p.toString().replace(/%3A/g, ':');
  };

  /**
   * Adresse publique de l'appli : utilisée pour les liens partagés (PDF,
   * « Copier le lien ») quand la page est ouverte en local (file://,
   * localhost), sinon le lien pointerait vers le disque de l'utilisateur.
   * À modifier après la mise en ligne sur o2switch.
   */
  const PUBLIC_URL = 'https://heliopilot.vercel.app/';

  function baseURL() {
    const local = !/^https?:$/.test(location.protocol) ||
      /^(localhost|127\.|\[::1\]|.*\.localhost$|.*\.test$)/.test(location.hostname);
    return local ? PUBLIC_URL : location.origin + location.pathname;
  }

  /** Lien complet partageable (avec l'adresse affichée) */
  function shareURL(st, label) { return baseURL() + '?' + qs(st, label); }

  /** Mise à jour discrète de l'URL (sans recharger, sans polluer l'historique) */
  const writeURL = U.debounce(function (st, label) {
    try { history.replaceState(null, '', '?' + qs(st, label)); } catch (e) { /* file:// : ignoré */ }
  }, 300);

  /* ---------- localStorage sécurisé ---------- */
  function load(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  }

  const favorites = {
    list() { return load(FAV_KEY, []); },
    add(f) {
      const all = this.list();
      f.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      all.unshift(f);
      save(FAV_KEY, all.slice(0, 50));
      return f;
    },
    remove(id) { save(FAV_KEY, this.list().filter((f) => f.id !== id)); }
  };

  const prefs = {
    get(k, def) { const p = load(PREF_KEY, {}); return k in p ? p[k] : def; },
    set(k, v) { const p = load(PREF_KEY, {}); p[k] = v; save(PREF_KEY, p); }
  };

  HP.state = { readURL, writeURL, shareURL, favorites, prefs };
})(window.HP = window.HP || {});
