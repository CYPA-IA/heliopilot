/* ==========================================================================
   HélioPilot — app.js
   Orchestration : état central, rendu (carte + panneau), évènements UI.
   ========================================================================== */
(function (HP) {
  'use strict';
  const U = HP.utils, S = HP.solar;
  const $ = (id) => document.getElementById(id);

  /* ------------------------------------------------------------------ État */
  const now = new Date();
  const state = Object.assign({
    lat: 43.6047, lng: 2.2447, zoom: 18,               // Castres par défaut
    date: U.dateToISO(now),
    minutes: U.roundTo5(now.getHours() * 60 + now.getMinutes()),
    base: 'satellite',
    show: { summer: true, winter: true, day: true, now: true }
  }, HP.state.readURL());

  const ui = {
    label: state.label || (state.fromURL ? 'Point sélectionné' : 'Castres (Tarn)'),
    heading: null,                                     // cap boussole corrigé
    compassOffset: HP.state.prefs.get('compassOffset', 0),
    compassOpen: false,
    playTimer: null
  };
  delete state.fromURL; delete state.label;

  /* ----------------------------------------------------------- Caches */
  let dayCache = { key: null }, solCache = { key: null };
  const posKey = () => state.lat.toFixed(5) + '|' + state.lng.toFixed(5);

  /** Journée choisie (recalculée seulement si le lieu ou la date changent) */
  function getDay() {
    const key = posKey() + '|' + state.date;
    if (dayCache.key !== key) {
      dayCache = S.daySummary(U.isoToDate(state.date), state.lat, state.lng);
      dayCache.key = key;
    }
    return dayCache;
  }

  /** Solstices de l'année de la date choisie */
  function getSolstices() {
    const y = U.isoToDate(state.date).getFullYear();
    const key = posKey() + '|' + y;
    if (solCache.key !== key) {
      solCache = {
        key: key,
        summer: S.daySummary(new Date(y, 5, 21, 12), state.lat, state.lng),
        winter: S.daySummary(new Date(y, 11, 21, 12), state.lat, state.lng)
      };
    }
    return solCache;
  }

  const currentDate = () => U.isoToDate(state.date, state.minutes);
  const isToday = () => state.date === U.dateToISO(new Date());

  /** Libellé de la série « jour choisi » */
  function dayLabel() {
    return isToday() ? 'Aujourd\'hui' : U.frDate(U.isoToDate(state.date), { day: 'numeric', month: 'short' });
  }

  /** Rayon de la trajectoire selon la taille de l'écran */
  function diagramRadius() {
    return Math.round(U.clamp(Math.min(window.innerWidth, window.innerHeight) * 0.36, 110, 280));
  }

  /** Paramètres du diagramme pour un rayon donné (carte ou fiche) */
  function diagramOptions(R) {
    const sol = getSolstices();
    const series = [];
    if (state.show.summer) series.push({ key: 'summer', data: sol.summer });
    if (state.show.winter) series.push({ key: 'winter', data: sol.winter });
    if (state.show.day) series.push({ key: 'day', data: getDay() });
    return {
      R: R,
      series: series,
      now: state.show.now ? S.position(currentDate(), state.lat, state.lng) : null,
      heading: ui.compassOpen ? ui.heading : null
    };
  }

  /* ------------------------------------------------------------- Rendu */
  let raf = 0;
  function requestRender() {
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); });
  }

  function render() {
    const d = HP.diagram.build(diagramOptions(diagramRadius()));
    HP.map.diagram.setContent([state.lat, state.lng], d.svg, d.half);
    updatePanel();
    updateTimeTrack(getDay());
    HP.state.writeURL(state, ui.label);
  }

  /* ---------------------------------------------------------- Panneau */
  function setText(id, v) { const el = $(id); if (el.textContent !== v) el.textContent = v; }

  function updatePanel() {
    const day = getDay();
    const t = day.times;
    const sun = S.position(currentDate(), state.lat, state.lng);

    setText('place-label', ui.label);
    setText('place-coords', state.lat.toFixed(5) + ', ' + state.lng.toFixed(5));
    setText('lbl-time', U.minutesToHHMM(state.minutes));
    setText('lbl-date', U.frDate(day.day, { day: 'numeric', month: 'long', year: 'numeric' }));
    setText('legend-day', dayLabel());

    $('v-azimuth').innerHTML = Math.round(sun.azimuth) + '°<small>' + U.cardinal(sun.azimuth) + '</small>';
    setText('v-elevation', sun.elevation > 0 ? U.fmt(sun.elevation, 1) + '°' : '—');

    const st = $('sun-state');
    st.className = 'badge';
    if (sun.elevation <= 0) { st.textContent = 'Le soleil est couché à cette heure-ci'; st.classList.add('is-night'); }
    else if (sun.elevation < 10) { st.textContent = 'Soleil bas sur l\'horizon'; st.classList.add('is-warn'); }
    else st.textContent = '';
    st.hidden = !st.textContent;

    setText('v-sunrise', U.formatTime(t.sunrise) + (day.riseAz != null ? ' · ' + U.cardinal(day.riseAz) : ''));
    setText('v-noon', U.formatTime(t.solarNoon) + ' · ' + U.fmt(day.noon.elevation, 0) + '°');
    setText('v-sunset', U.formatTime(t.sunset) + (day.setAz != null ? ' · ' + U.cardinal(day.setAz) : ''));
    setText('v-golden-pm', U.isValidDate(t.sunset) ? U.formatTime(t.goldenHour) + ' – ' + U.formatTime(t.sunset) : '—');
    setText('v-daylength', U.formatDuration(day.dayLength));

    const sol = getSolstices();
    $('solstice-body').innerHTML = compareRows([sol.summer, sol.winter]).map((r) =>
      '<tr><td>' + r[0] + '</td><td>' + r.slice(1).join('</td><td>') + '</td></tr>').join('');

    setText('panel-summary', 'Lever ' + U.formatTime(t.sunrise) + ' · coucher ' + U.formatTime(t.sunset) +
      ' · ' + U.formatDuration(day.dayLength));
  }

  /** Lignes de comparaison pour une liste de journées */
  function compareRows(days) {
    const pick = (fn) => days.map(fn);
    return [
      ['Lever'].concat(pick((d) => U.formatTime(d.times.sunrise) + (d.riseAz != null ? ' · ' + U.cardinal(d.riseAz) : ''))),
      ['Coucher'].concat(pick((d) => U.formatTime(d.times.sunset) + (d.setAz != null ? ' · ' + U.cardinal(d.setAz) : ''))),
      ['Soleil au plus haut'].concat(pick((d) => U.fmt(d.noon.elevation, 0) + '° à ' + U.formatTime(d.times.solarNoon))),
      ['Durée du jour'].concat(pick((d) => U.formatDuration(d.dayLength)))
    ];
  }

  /** Dégradé jour/nuit du curseur horaire */
  function updateTimeTrack(day) {
    const t = day.times;
    const pct = (d) => (U.isValidDate(d) ? ((d.getHours() * 60 + d.getMinutes()) / 1435 * 100).toFixed(1) + '%' : null);
    const rise = pct(t.sunrise), set = pct(t.sunset), noon = pct(t.solarNoon);
    let g;
    if (rise && set) {
      g = 'linear-gradient(90deg,#6F0521 0%,#6F0521 ' + rise + ',#F6B2B6 ' + rise + ',#F3CA1E ' + noon +
          ',#F6B2B6 ' + set + ',#6F0521 ' + set + ',#6F0521 100%)';
    } else {
      g = day.noon.elevation > 0 ? 'linear-gradient(90deg,#F6B2B6,#F3CA1E,#F6B2B6)' : '#6F0521';
    }
    $('in-time').style.setProperty('--track', g);
  }

  /* ------------------------------------------------- Synchronisation UI */
  function syncTime() {
    $('in-time').value = state.minutes;
    $('out-time').textContent = U.minutesToHHMM(state.minutes);
  }

  function syncDate() {
    $('in-date').value = state.date;
    const md = state.date.slice(5);
    document.querySelectorAll('#date-presets button').forEach((b) => {
      const p = b.dataset.preset;
      const on = (p === 'today' && isToday()) || (p === 'summer' && md === '06-21') ||
                 (p === 'winter' && md === '12-21') || (p === 'equinox' && md === '03-20');
      b.classList.toggle('is-active', on);
    });
  }

  function syncBase() {
    document.querySelectorAll('#base-switch button').forEach((b) => {
      const on = b.dataset.base === state.base;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-checked', String(on));
    });
  }

  function syncLegend() {
    document.querySelectorAll('#map-legend button').forEach((b) => {
      b.setAttribute('aria-pressed', String(!!state.show[b.dataset.series]));
    });
  }

  /* -------------------------------------------------------- Toast */
  let toastTimer;
  function toast(msg, warn) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.toggle('is-warn', !!warn);
    t.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('is-visible'), 3200);
  }

  /* ---------------------------------------------- Déplacement du point */
  const reverseLabel = U.debounce(async function () {
    const lat = state.lat, lng = state.lng;
    const label = await HP.search.reverse(lat, lng);
    if (lat === state.lat && lng === state.lng) {
      ui.label = label || 'Point sélectionné';
      requestRender();
    }
  }, 500);

  function setPosition(lat, lng, opts) {
    opts = opts || {};
    if (!opts.geo) { stopLocate(true); HP.map.clearAccuracy(); }
    state.lat = lat; state.lng = lng;
    if (opts.move) HP.map.moveTo(lat, lng, opts.zoom);
    if (opts.label) ui.label = opts.label;
    else { ui.label = 'Recherche de l\'adresse…'; reverseLabel(); }
    requestRender();
  }

  /* ---------------------------------------------------- Géolocalisation */
  /*
   * Le premier point renvoyé par un téléphone est souvent approximatif
   * (Wi-Fi / antenne, parfois à plusieurs centaines de mètres). On suit donc
   * la position pendant 20 s au maximum et on ne garde que les mesures plus
   * précises, jusqu'à atteindre ± 15 m (fix GPS).
   */
  const GEO_TARGET = 15;          // précision visée (m)
  const GEO_MAX_MS = 20000;       // durée maximale du suivi
  let geo = null;                 // suivi en cours {watchId, timer, best}

  function zoomForAccuracy(acc) {
    return acc <= 30 ? 19 : acc <= 100 ? 18 : acc <= 500 ? 16 : 14;
  }

  function stopLocate(silent) {
    if (!geo) return;
    navigator.geolocation.clearWatch(geo.watchId);
    clearTimeout(geo.timer);
    const best = geo.best;
    geo = null;
    $('btn-locate').classList.remove('is-busy');
    if (silent || !best) return;
    const acc = Math.round(best.coords.accuracy);
    if (acc > 100) toast('Position approximative (± ' + acc + ' m). Activez le GPS / « position exacte » et réessayez à l\'extérieur.', true);
    else toast('Position trouvée (précision ± ' + acc + ' m)');
  }

  function geoError(err) {
    switch (err.code) {
      case 1: return 'Localisation refusée. Autorisez-la pour ce site (icône à gauche de l\'adresse) et vérifiez que la localisation du téléphone est activée.';
      case 2: return 'Position indisponible : activez la localisation (GPS) de l\'appareil.';
      case 3: return 'Le GPS ne répond pas assez vite. Réessayez à l\'extérieur, à découvert.';
      default: return 'Géolocalisation impossible (' + err.message + ').';
    }
  }

  function locate() {
    if (geo) { stopLocate(); return; }                 // 2e appui : arrêt du suivi
    if (!navigator.geolocation) { toast('Géolocalisation non disponible sur cet appareil.', true); return; }
    if (!window.isSecureContext) {
      toast('La géolocalisation exige une adresse sécurisée (https://). Activez le certificat SSL de l\'hébergement.', true);
      return;
    }
    $('btn-locate').classList.add('is-busy');
    toast('Recherche de votre position…');
    geo = { best: null };
    geo.timer = setTimeout(() => stopLocate(), GEO_MAX_MS);
    geo.watchId = navigator.geolocation.watchPosition((pos) => {
      if (!geo) return;
      const acc = pos.coords.accuracy;
      if (geo.best && acc >= geo.best.coords.accuracy) return;   // on ne garde que les progrès
      const first = !geo.best;
      geo.best = pos;
      const lat = pos.coords.latitude, lng = pos.coords.longitude;
      setPosition(lat, lng, { geo: true, move: true, zoom: first ? zoomForAccuracy(acc) : Math.max(HP.map.map.getZoom(), zoomForAccuracy(acc)) });
      HP.map.showAccuracy(lat, lng, acc);
      if (acc <= GEO_TARGET) stopLocate();
    }, (err) => {
      if (!geo) return;
      if (geo.best && err.code === 3) { stopLocate(); return; }   // on garde la meilleure mesure obtenue
      stopLocate(true);
      toast(geoError(err), true);
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: GEO_MAX_MS });
  }

  /* ---------------------------------------------------- Lecture / pause */
  function setPlaying(on) {
    clearInterval(ui.playTimer);
    ui.playTimer = null;
    const btn = $('btn-play');
    btn.classList.toggle('is-playing', on);
    btn.setAttribute('aria-label', on ? 'Pause' : 'Lecture');
    if (on) {
      state.show.now = true; syncLegend();
      ui.playTimer = setInterval(() => {
        state.minutes = (state.minutes + 5) % 1440;
        syncTime();
        requestRender();
      }, 70);
    }
  }

  /* ------------------------------------------------------- Favoris */
  function renderFavorites() {
    const list = HP.state.favorites.list();
    $('fav-list').innerHTML = list.length
      ? list.map((f) => '<li><button type="button" class="fav-go" data-id="' + U.escapeHTML(f.id) + '"><strong>' +
          U.escapeHTML(f.name) + '</strong><small>' + (+f.lat).toFixed(4) + ', ' + (+f.lng).toFixed(4) + '</small></button>' +
          '<button type="button" class="fav-del" data-id="' + U.escapeHTML(f.id) + '" aria-label="Supprimer ' +
          U.escapeHTML(f.name) + '">×</button></li>').join('')
      : '<li class="is-empty">Aucun lieu enregistré. Utilisez « ☆ Enregistrer ».</li>';
  }

  /* -------------------------------------------------------- Boussole */
  function buildRose() {
    let g = '<circle cx="80" cy="80" r="68" fill="#fff" stroke="#171717" stroke-opacity=".15" stroke-width="2"/>';
    for (let a = 0; a < 360; a += 10) {
      const major = a % 90 === 0, mid = a % 30 === 0;
      const r1 = 68, r2 = major ? 54 : mid ? 58 : 62;
      const s = Math.sin(a * U.RAD), c = Math.cos(a * U.RAD);
      g += '<line x1="' + (80 + r1 * s).toFixed(1) + '" y1="' + (80 - r1 * c).toFixed(1) + '" x2="' + (80 + r2 * s).toFixed(1) +
        '" y2="' + (80 - r2 * c).toFixed(1) + '" stroke="' + (a === 0 ? '#ED1651' : '#171717') + '" stroke-width="' + (major ? 3 : 1.5) + '"/>';
    }
    [['N', 0, '#ED1651'], ['E', 90, '#171717'], ['S', 180, '#171717'], ['O', 270, '#171717']].forEach((k) => {
      const s = Math.sin(k[1] * U.RAD), c = Math.cos(k[1] * U.RAD);
      g += '<text x="' + (80 + 42 * s).toFixed(1) + '" y="' + (80 - 42 * c).toFixed(1) + '" text-anchor="middle" dominant-baseline="central" font-size="16" font-weight="800" fill="' + k[2] + '">' + k[0] + '</text>';
    });
    $('rose-dial').innerHTML = g;
  }

  let rawHeading = null, compassRaf = 0, watchdog = null;
  function onHeading(h) {
    rawHeading = h;
    if (compassRaf) return;
    compassRaf = requestAnimationFrame(() => {
      compassRaf = 0;
      ui.heading = U.norm360(rawHeading + ui.compassOffset);
      $('cc-deg').textContent = (Math.round(ui.heading) % 360) + '°';
      $('cc-card').textContent = U.cardinal(ui.heading);
      $('rose-dial').style.transform = 'rotate(' + (-ui.heading).toFixed(1) + 'deg)';
      const st = $('cc-status');
      if (st.dataset.state !== 'ok') { st.textContent = 'Capteur actif'; st.className = 'cc-status'; st.dataset.state = 'ok'; }
      requestRender();
    });
  }

  function openCompass() {
    ui.compassOpen = true;
    $('compass-card').hidden = false;
    $('btn-compass').setAttribute('aria-pressed', 'true');
    const st = $('cc-status');
    st.textContent = 'Initialisation du capteur…'; st.className = 'cc-status'; st.dataset.state = '';
    // Appel direct dans le geste utilisateur (requis par iOS)
    HP.compass.start(onHeading).then((res) => {
      if (!res.ok) { st.textContent = res.reason; st.className = 'cc-status is-warn'; st.dataset.state = 'err'; return; }
      clearTimeout(watchdog);
      watchdog = setTimeout(() => {
        if (!HP.compass.isReceiving()) {
          st.textContent = 'Aucune donnée de cap reçue : appareil sans magnétomètre ou navigateur non compatible.';
          st.className = 'cc-status is-warn'; st.dataset.state = 'err';
        }
      }, 3000);
    });
  }

  function closeCompass() {
    ui.compassOpen = false;
    ui.heading = null;
    HP.compass.stop();
    clearTimeout(watchdog);
    $('compass-card').hidden = true;
    $('btn-compass').setAttribute('aria-pressed', 'false');
    requestRender();
  }

  /* ---------------------------------------------------------- Export */
  function buildReport() {
    // La fiche client ne montre que les deux solstices (été / hiver)
    const sol = getSolstices();
    return {
      generated: U.frDate(new Date(), { day: 'numeric', month: 'long', year: 'numeric' }),
      label: ui.label,
      coords: state.lat.toFixed(5) + ', ' + state.lng.toFixed(5),
      lat: state.lat, lng: state.lng, zoom: state.zoom, base: state.base,
      legend: [['dot-summer', 'Été (21 juin)'], ['dot-winter', 'Hiver (21 décembre)']],
      table: {
        head: ['21 juin (été)', '21 déc. (hiver)'],
        rows: compareRows([sol.summer, sol.winter])
      },
      buildDiagram: (R) => HP.diagram.build({
        R: R,
        series: [{ key: 'summer', data: sol.summer }, { key: 'winter', data: sol.winter }]
      }),
      url: HP.state.shareURL(state, ui.label)
    };
  }

  /* ------------------------------------------------- Branchement UI */
  function bindUI() {
    // Fonds de carte
    $('base-switch').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-base]');
      if (!b) return;
      state.base = HP.map.setBase(b.dataset.base);
      syncBase();
      HP.state.writeURL(state, ui.label);
    });

    // Légende = filtres
    $('map-legend').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-series]');
      if (!b) return;
      state.show[b.dataset.series] = !state.show[b.dataset.series];
      syncLegend();
      requestRender();
    });

    // Géolocalisation
    $('btn-locate').addEventListener('click', locate);

    // Date
    $('in-date').addEventListener('change', (e) => {
      if (U.isoToDate(e.target.value)) { state.date = e.target.value; syncDate(); requestRender(); }
    });
    $('date-presets').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-preset]');
      if (!b) return;
      const y = U.isoToDate(state.date).getFullYear();
      switch (b.dataset.preset) {
        case 'today': {
          const n = new Date();
          state.date = U.dateToISO(n);
          state.minutes = U.roundTo5(n.getHours() * 60 + n.getMinutes());
          syncTime();
          break;
        }
        case 'summer': state.date = y + '-06-21'; break;
        case 'winter': state.date = y + '-12-21'; break;
        case 'equinox': state.date = y + '-03-20'; break;
      }
      syncDate();
      requestRender();
    });

    // Heure
    $('in-time').addEventListener('input', (e) => {
      setPlaying(false);
      state.minutes = +e.target.value;
      if (!state.show.now) { state.show.now = true; syncLegend(); }
      syncTime();
      requestRender();
    });
    $('btn-play').addEventListener('click', () => setPlaying(!ui.playTimer));

    // Panneau rétractable
    $('panel-toggle').addEventListener('click', () => {
      const collapsed = $('panel').classList.toggle('is-collapsed');
      $('panel-toggle').setAttribute('aria-expanded', String(!collapsed));
    });

    // Favoris
    $('btn-fav-save').addEventListener('click', () => {
      const name = window.prompt('Nom du favori :', ui.label);
      if (name === null) return;
      HP.state.favorites.add({ name: name.trim() || ui.label, lat: state.lat, lng: state.lng, zoom: state.zoom });
      renderFavorites();
      toast('Lieu ajouté aux favoris');
    });
    $('fav-list').addEventListener('click', (e) => {
      const del = e.target.closest('.fav-del');
      const go = e.target.closest('.fav-go');
      if (del) { HP.state.favorites.remove(del.dataset.id); renderFavorites(); return; }
      if (go) {
        const f = HP.state.favorites.list().find((x) => x.id === go.dataset.id);
        if (!f) return;
        setPosition(f.lat, f.lng, { move: true, zoom: f.zoom || 18, label: f.name });
        if (window.matchMedia('(max-width: 760px)').matches) $('panel').classList.add('is-collapsed');
      }
    });

    // Copier le lien
    $('btn-copy-link').addEventListener('click', () => {
      const url = HP.state.shareURL(state, ui.label);
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(url).then(() => toast('Lien copié dans le presse-papiers'),
          () => window.prompt('Copiez ce lien :', url));
      } else window.prompt('Copiez ce lien :', url);
    });

    // Export
    $('btn-export').addEventListener('click', () => {
      const btn = $('btn-export');
      btn.disabled = true;
      toast('Génération du PDF…');
      HP.pdf.exportPDF(buildReport())
        .then(() => toast('PDF téléchargé'))
        .catch((err) => {
          // Repli : fiche imprimable (« Enregistrer au format PDF » dans la boîte d'impression)
          console.warn('Export PDF direct impossible :', err);
          toast('PDF direct indisponible : ouverture de l\'impression…', true);
          return HP.exporter.print(buildReport());
        })
        .finally(() => { btn.disabled = false; });
    });

    // Boussole
    buildRose();
    $('cc-offset').value = ui.compassOffset;
    $('cc-offset-out').textContent = (ui.compassOffset > 0 ? '+' : '') + ui.compassOffset + '°';
    $('btn-compass').addEventListener('click', () => (ui.compassOpen ? closeCompass() : openCompass()));
    $('cc-close').addEventListener('click', closeCompass);
    $('cc-offset').addEventListener('input', (e) => {
      ui.compassOffset = +e.target.value;
      $('cc-offset-out').textContent = (ui.compassOffset > 0 ? '+' : '') + ui.compassOffset + '°';
      HP.state.prefs.set('compassOffset', ui.compassOffset);
      if (rawHeading != null) onHeading(rawHeading);
    });

    // Hauteur réelle du bandeau temporel → variable CSS (positionnement du tiroir)
    const tb = $('timebar');
    const setTB = () => document.documentElement.style.setProperty('--timebar-h', tb.offsetHeight + 'px');
    if ('ResizeObserver' in window) new ResizeObserver(setTB).observe(tb);
    setTB();
    window.addEventListener('resize', requestRender);
  }

  /* ------------------------------------------------------- Démarrage */
  function start() {
    if (typeof L === 'undefined' || typeof SunCalc === 'undefined') {
      document.body.insertAdjacentHTML('afterbegin',
        '<p style="position:fixed;z-index:9999;top:40%;left:5%;right:5%;padding:16px;background:#F3CA1E;color:#171717;border-radius:12px;font-weight:600;text-align:center">' +
        'Impossible de charger les bibliothèques (Leaflet / SunCalc). Vérifiez votre connexion Internet.</p>');
      return;
    }
    if (!U.isoToDate(state.date)) state.date = U.dateToISO(new Date());

    HP.map.init({
      lat: state.lat, lng: state.lng, zoom: state.zoom, base: state.base,
      onMove: (ll, phase) => {
        if (phase === 'end') { stopLocate(true); HP.map.clearAccuracy(); }
        state.lat = ll.lat; state.lng = ll.lng;
        if (phase === 'end') { ui.label = 'Recherche de l\'adresse…'; reverseLabel(); }
        requestRender();
      },
      onZoom: (z) => { state.zoom = z; HP.state.writeURL(state, ui.label); }
    });

    HP.search.init({
      input: $('search-input'),
      list: $('search-results'),
      getCenter: () => HP.map.map.getCenter(),
      onSelect: (it) => setPosition(it.lat, it.lng, { move: true, zoom: it.type === 'municipality' ? 15 : 19, label: it.label })
    });

    bindUI();
    syncTime(); syncDate(); syncBase(); syncLegend();
    renderFavorites();
    if (window.matchMedia('(max-width: 760px)').matches) {
      $('panel').classList.add('is-collapsed');
      $('panel-toggle').setAttribute('aria-expanded', 'false');
    }
    if (ui.label === 'Point sélectionné') reverseLabel();
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(window.HP = window.HP || {});
