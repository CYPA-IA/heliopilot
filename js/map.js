/* ==========================================================================
   HélioPilot — map.js
   Carte Leaflet : fonds Satellite (Esri) et Cadastre (IGN), marqueur
   déplaçable, calque SVG de la trajectoire solaire centré sur le marqueur.
   Fournit aussi une carte statique pour la fiche imprimable.
   ========================================================================== */
(function (HP) {
  'use strict';
  const U = HP.utils;

  /** URL d'une couche WMTS de la Géoplateforme IGN (projection Web Mercator « PM ») */
  function ignWMTS(layer, style, format) {
    return 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0' +
      '&LAYER=' + layer + '&STYLE=' + encodeURIComponent(style) + '&TILEMATRIXSET=PM' +
      '&FORMAT=' + format + '&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}';
  }

  /** Couches de chaque fond : modèle d'URL de tuile + attribution (dans l'ordre d'affichage) */
  const SOURCES = {
    satellite: [
      { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attribution: 'Imagerie © Esri, Maxar, Earthstar Geographics', text: 'Imagerie © Esri, Maxar, Earthstar Geographics' }
    ],
    cadastre: [
      { url: ignWMTS('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'normal', 'image/png'),
        attribution: '© <a href="https://www.ign.fr" target="_blank" rel="noopener">IGN</a> – Géoplateforme', text: '© IGN – Géoplateforme' },
      { url: ignWMTS('CADASTRALPARCELS.PARCELLAIRE_EXPRESS', 'PCI vecteur', 'image/png'),
        attribution: 'Parcellaire Express (PCI) © IGN / DGFiP', text: 'Parcellaire Express © IGN / DGFiP' }
    ]
  };
  const sourcesOf = (name) => SOURCES[name === 'cadastre' ? 'cadastre' : 'satellite'];

  /** Crée les couches d'un fond (une instance par carte) */
  function makeBase(name) {
    return sourcesOf(name).map((s) =>
      L.tileLayer(s.url, { maxNativeZoom: 19, maxZoom: 21, attribution: s.attribution }));
  }

  /**
   * Calque Leaflet qui positionne un bloc SVG centré sur une coordonnée.
   * Classe « leaflet-zoom-hide » : masqué pendant l'animation de zoom.
   */
  const DiagramLayer = L.Layer.extend({
    onAdd: function (map) {
      this._el = L.DomUtil.create('div', 'hp-diagram leaflet-zoom-hide');
      map.getPanes().overlayPane.appendChild(this._el);
      map.on('zoomend viewreset', this._reposition, this);
      if (this._svg) this._el.innerHTML = this._svg;
      this._reposition();
    },
    onRemove: function (map) {
      L.DomUtil.remove(this._el);
      map.off('zoomend viewreset', this._reposition, this);
    },
    setContent: function (latlng, svg, half) {
      this._latlng = L.latLng(latlng);
      this._half = half;
      this._svg = svg;
      if (this._el) { this._el.innerHTML = svg; this._reposition(); }
    },
    _reposition: function () {
      if (!this._map || !this._latlng) return;
      const p = this._map.latLngToLayerPoint(this._latlng);
      L.DomUtil.setPosition(this._el, p.subtract([this._half, this._half]));
    }
  });

  let map, marker, diagram, baseLayers = [];

  /**
   * @param {object} opts {lat, lng, zoom, base, onMove(latlng, phase), onZoom()}
   */
  function init(opts) {
    map = L.map('map', { zoomControl: false, maxZoom: 21, minZoom: 3, worldCopyJump: true })
      .setView([opts.lat, opts.lng], opts.zoom);

    map.attributionControl.setPosition('bottomleft');
    map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
    L.control.zoom({ position: 'bottomleft', zoomInTitle: 'Zoom avant', zoomOutTitle: 'Zoom arrière' }).addTo(map);

    setBase(opts.base);
    diagram = new DiagramLayer().addTo(map);

    marker = L.marker([opts.lat, opts.lng], {
      draggable: true, autoPan: true, keyboard: true,
      title: "Point d'étude — glisser pour déplacer",
      icon: L.divIcon({ className: 'hp-marker', html: '<span></span>', iconSize: [22, 22], iconAnchor: [11, 11] })
    }).addTo(map);

    marker.on('drag', () => opts.onMove(marker.getLatLng(), 'drag'));
    marker.on('dragend', () => opts.onMove(marker.getLatLng(), 'end'));
    map.on('click', (e) => { marker.setLatLng(e.latlng); opts.onMove(e.latlng, 'end'); });
    map.on('zoomend', () => opts.onZoom(map.getZoom()));

    HP.map.map = map;
    HP.map.diagram = diagram;
    return map;
  }

  function setBase(name) {
    name = name === 'cadastre' ? 'cadastre' : 'satellite';
    baseLayers.forEach((l) => map.removeLayer(l));
    baseLayers = makeBase(name);
    baseLayers.forEach((l) => l.addTo(map));
    return name;
  }

  /** Cercle de précision GPS autour de la position trouvée */
  let accuracyCircle = null;
  function showAccuracy(lat, lng, meters) {
    if (!accuracyCircle) {
      accuracyCircle = L.circle([lat, lng], {
        radius: meters, interactive: false,
        color: '#FFFFFF', weight: 2, opacity: 0.9, fillColor: '#ED1651', fillOpacity: 0.15
      }).addTo(map);
    } else accuracyCircle.setLatLng([lat, lng]).setRadius(meters);
  }
  function clearAccuracy() {
    if (accuracyCircle) { map.removeLayer(accuracyCircle); accuracyCircle = null; }
  }

  function moveTo(lat, lng, zoom) {
    marker.setLatLng([lat, lng]);
    map.flyTo([lat, lng], zoom || map.getZoom(), { duration: 0.8 });
  }

  /**
   * Carte statique (non interactive) pour la fiche imprimée.
   * @returns {{ready: Promise, setDiagram: Function, remove: Function}}
   */
  function createStatic(el, o) {
    const m = L.map(el, {
      zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false,
      boxZoom: false, keyboard: false, touchZoom: false, zoomAnimation: false, fadeAnimation: false,
      maxZoom: 21
    }).setView([o.lat, o.lng], o.zoom);
    m.attributionControl.setPrefix(false);
    const layers = makeBase(o.base);
    const loads = layers.map((l) => new Promise((res) => { l.once('load', res); }));
    layers.forEach((l) => l.addTo(m));
    const d = new DiagramLayer().addTo(m);
    L.marker([o.lat, o.lng], { interactive: false, icon: L.divIcon({ className: 'hp-marker', html: '<span></span>', iconSize: [22, 22], iconAnchor: [11, 11] }) }).addTo(m);
    const timeout = new Promise((res) => setTimeout(res, 6000));
    return {
      size: m.getSize(),
      ready: Promise.race([Promise.all(loads), timeout]),
      setDiagram: (svg, half) => d.setContent([o.lat, o.lng], svg, half),
      remove: () => m.remove()
    };
  }

  HP.map = { init, setBase, moveTo, createStatic, showAccuracy, clearAccuracy, sourcesOf };
})(window.HP = window.HP || {});
