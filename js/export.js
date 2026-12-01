/* ==========================================================================
   HélioPilot — export.js
   Fiche A4 pour le client : vue satellite (ou cadastre) avec les
   trajectoires, tableau Jour choisi / Été / Hiver, mention légale.
   Imprimable ou « Enregistrer au format PDF » depuis la boîte d'impression.
   ========================================================================== */
(function (HP) {
  'use strict';
  const e = HP.utils.escapeHTML;

  const DISCLAIMER = 'Simulation astronomique théorique hors relief, végétation et masques bâtis.';
  let staticMap = null;

  function cleanup() {
    if (staticMap) { staticMap.remove(); staticMap = null; }
    document.getElementById('print-sheet').innerHTML = '';
  }

  /**
   * @param {object} r rapport préparé par app.js
   *   (label, coords, legend[], table{head, rows}, lat, lng, zoom, base, buildDiagram(R), url, generated)
   * @returns {Promise} résolue quand la boîte d'impression est ouverte
   */
  function print(r) {
    cleanup();
    const sheet = document.getElementById('print-sheet');
    const logo = document.querySelector('.brand svg').outerHTML;

    let html = '';
    html += '<header class="ps-head">' + logo + '<div><h1>Hélio<span>Pilot</span> · Course du soleil</h1>' +
      '<p>Fiche éditée le ' + e(r.generated) + '</p></div></header>';
    html += '<div class="ps-place"><strong>' + e(r.label) + '</strong><span>' + e(r.coords) + '</span></div>';
    html += '<div class="ps-map" id="ps-map"></div>';
    html += '<div class="ps-legend">' + r.legend.map((l) =>
      '<span><i class="dot ' + l[0] + '"></i>' + e(l[1]) + '</span>').join('') + '</div>';

    html += '<h2 class="ps-h2">Ensoleillement été / hiver</h2><table class="ps-table"><thead><tr><th></th>' +
      r.table.head.map((h) => '<th>' + e(h) + '</th>').join('') + '</tr></thead><tbody>' +
      r.table.rows.map((row) => '<tr><th>' + e(row[0]) + '</th>' +
        row.slice(1).map((v) => '<td>' + e(v) + '</td>').join('') + '</tr>').join('') +
      '</tbody></table>';

    html += '<div class="ps-note">' + DISCLAIMER + '</div>';
    html += '<p class="ps-foot">Chiffres sur la carte = heures (heure locale). Nord en haut.<br>Simulation en ligne : ' + e(r.url) + '</p>';
    sheet.innerHTML = html;

    // Carte statique : on attend le chargement des tuiles avant d'imprimer
    staticMap = HP.map.createStatic(document.getElementById('ps-map'), { lat: r.lat, lng: r.lng, zoom: r.zoom, base: r.base });
    const s = staticMap.size;
    const d = r.buildDiagram(Math.round(Math.min(s.x, s.y) * 0.42));
    staticMap.setDiagram(d.svg, d.half);

    return staticMap.ready.then(() => new Promise((res) => {
      window.addEventListener('afterprint', cleanup, { once: true });
      setTimeout(() => { window.print(); res(); }, 150);
    }));
  }

  HP.exporter = { print, DISCLAIMER };
})(window.HP = window.HP || {});
