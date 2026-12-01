/* ==========================================================================
   HélioPilot — search.js
   Recherche d'adresse via l'API Adresse officielle (BAN) avec autocomplétion.
   L'API historique api-adresse.data.gouv.fr est migrée vers la Géoplateforme
   IGN (même format GeoJSON) : bascule automatique si la première ne répond pas.
   ========================================================================== */
(function (HP) {
  'use strict';
  const U = HP.utils;

  const ENDPOINTS = ['https://api-adresse.data.gouv.fr', 'https://data.geopf.fr/geocodage'];
  let endpoint = 0;

  /** Appel GET avec repli automatique sur le point d'accès suivant */
  async function call(path, params, signal) {
    let lastErr;
    for (let i = endpoint; i < ENDPOINTS.length; i++) {
      try {
        const r = await fetch(ENDPOINTS[i] + path + '?' + new URLSearchParams(params), { signal: signal });
        if (r.status >= 500 || r.status === 404 || r.status === 410) throw new Error('HTTP ' + r.status);
        if (!r.ok) return { features: [] }; // requête invalide : pas de bascule
        endpoint = i;
        return await r.json();
      } catch (err) {
        if (err.name === 'AbortError') throw err;
        lastErr = err;
      }
    }
    throw lastErr;
  }

  /** Géocodage inverse : coordonnées → libellé d'adresse (ou null) */
  async function reverse(lat, lng) {
    try {
      const data = await call('/reverse/', { lat: lat.toFixed(6), lon: lng.toFixed(6), limit: 1 });
      const f = data.features && data.features[0];
      return f ? f.properties.label : null;
    } catch (e) { return null; }
  }

  /** Coordonnées saisies directement (« 43.6047, 2.2447 ») */
  function parseCoords(q) {
    const r = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(q);
    if (!r) return null;
    const lat = +r[1], lng = +r[2];
    return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat: lat, lng: lng } : null;
  }

  /**
   * @param {object} o {input, list, getCenter(): {lat,lng}, onSelect({lat,lng,label})}
   */
  function init(o) {
    const input = o.input, list = o.list;
    let items = [], active = -1, ctrl = null;

    function close() {
      list.hidden = true; list.innerHTML = ''; items = []; active = -1;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    }

    function render() {
      if (!items.length) {
        list.innerHTML = '<li class="is-empty">Aucun résultat</li>';
      } else {
        list.innerHTML = items.map((it, i) =>
          '<li role="option" id="sr-' + i + '" data-i="' + i + '" class="' + (i === active ? 'is-active' : '') +
          '" aria-selected="' + (i === active) + '"><strong>' + U.escapeHTML(it.label) + '</strong>' +
          (it.context ? '<small>' + U.escapeHTML(it.context) + '</small>' : '') + '</li>').join('');
      }
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      if (active >= 0) input.setAttribute('aria-activedescendant', 'sr-' + active);
    }

    function choose(i) {
      const it = items[i];
      if (!it) return;
      input.value = it.label;
      close();
      input.blur();
      o.onSelect(it);
    }

    const query = U.debounce(async function () {
      const q = input.value.trim();
      const coords = parseCoords(q);
      if (coords) {
        items = [{ lat: coords.lat, lng: coords.lng, label: 'Coordonnées ' + coords.lat + ', ' + coords.lng, context: 'Point GPS saisi' }];
        active = 0; render(); return;
      }
      if (q.length < 3) { close(); return; }
      if (ctrl) ctrl.abort();
      ctrl = new AbortController();
      const center = o.getCenter();
      try {
        const data = await call('/search/', {
          q: q, limit: 6, autocomplete: 1,
          lat: center.lat.toFixed(4), lon: center.lng.toFixed(4)
        }, ctrl.signal);
        items = (data.features || []).map((f) => ({
          lat: f.geometry.coordinates[1],
          lng: f.geometry.coordinates[0],
          label: f.properties.label,
          context: f.properties.context,
          type: f.properties.type
        }));
        active = items.length ? 0 : -1;
        render();
      } catch (err) {
        if (err.name !== 'AbortError') {
          list.innerHTML = '<li class="is-empty">Service d\'adresse indisponible</li>';
          list.hidden = false;
        }
      }
    }, 220);

    input.addEventListener('input', query);
    input.addEventListener('keydown', (e) => {
      if (list.hidden || !items.length) {
        if (e.key === 'Enter') query();
        return;
      }
      if (e.key === 'ArrowDown') { e.preventDefault(); active = (active + 1) % items.length; render(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); active = (active - 1 + items.length) % items.length; render(); }
      else if (e.key === 'Enter') { e.preventDefault(); choose(Math.max(active, 0)); }
      else if (e.key === 'Escape') { close(); }
    });
    // mousedown (et non click) pour devancer la perte de focus
    list.addEventListener('mousedown', (e) => {
      const li = e.target.closest('li[data-i]');
      if (li) { e.preventDefault(); choose(+li.dataset.i); }
    });
    input.addEventListener('blur', () => setTimeout(close, 150));
  }

  HP.search = { init, reverse };
})(window.HP = window.HP || {});
