/* ==========================================================================
   HélioPilot — diagram.js
   Trajectoire du soleil projetée au sol, centrée sur le point d'étude.
   Projection : distance au centre r = R × cos(élévation), direction = azimut
   (nord en haut). Lever / coucher touchent le cercle (élévation 0°), le soleil
   haut se rapproche du centre : lecture intuitive pour un client.
   Utilisé sur la carte interactive et sur la carte de la fiche imprimée.
   ========================================================================== */
(function (HP) {
  'use strict';
  const U = HP.utils;

  /** Séries affichées : couleurs de la charte */
  const SERIES = {
    summer: { color: '#ED1651', text: '#FFFFFF', halo: '#FFFFFF' },
    winter: { color: '#6F0521', text: '#FFFFFF', halo: '#FFFFFF' },
    day:    { color: '#FFFFFF', text: '#171717', halo: '#171717' }
  };
  const SUN = '#F3CA1E';
  HP.SERIES = SERIES;

  const f1 = (n) => n.toFixed(1);

  /**
   * @param {object} o
   *  R        rayon (px) correspondant à l'horizon
   *  series   [{key:'summer'|'winter'|'day', data: HP.solar.daySummary}]
   *  now      {azimuth, elevation} ou null
   *  heading  cap boussole (°) ou null
   * @returns {{svg: string, half: number}}
   */
  function build(o) {
    const R = o.R;
    const mr = Math.round(U.clamp(R / 15, 10, 14));   // rayon des pastilles horaires
    const half = R + mr + 18;
    const c = half;
    const size = half * 2;

    const polar = (az, r) => {
      const a = az * U.RAD;
      return [c + r * Math.sin(a), c - r * Math.cos(a)];
    };
    const ground = (az, el) => polar(az, R * Math.cos(U.clamp(el, 0, 90) * U.RAD));
    const pts = (arr) => arr.map((p) => f1(p[0]) + ',' + f1(p[1])).join(' ');

    /** Trait avec liseré de contraste (lisible sur satellite comme sur plan) */
    const line = (points, color, w, halo, extra) => {
      const p = pts(points);
      return '<polyline points="' + p + '" fill="none" stroke="' + halo + '" stroke-opacity=".55" stroke-width="' + (w + 2.5) +
        '" stroke-linecap="round" stroke-linejoin="round"' + (extra || '') + '/>' +
        '<polyline points="' + p + '" fill="none" stroke="' + color + '" stroke-width="' + w +
        '" stroke-linecap="round" stroke-linejoin="round"' + (extra || '') + '/>';
    };

    let s = '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size +
      '" viewBox="0 0 ' + size + ' ' + size + '" font-family="Inter, Segoe UI, Roboto, Arial, sans-serif">';

    /* --- Repère discret : horizon + points cardinaux --------------------- */
    s += '<circle cx="' + c + '" cy="' + c + '" r="' + R + '" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.2" stroke-dasharray="2 6"/>';
    [['N', 0], ['E', 90], ['S', 180], ['O', 270]].forEach((k) => {
      const p = polar(k[1], R + mr + 6);
      s += '<text x="' + f1(p[0]) + '" y="' + f1(p[1]) + '" text-anchor="middle" dominant-baseline="central" font-size="12" font-weight="800" fill="#fff" stroke="#171717" stroke-opacity=".55" stroke-width="3" paint-order="stroke">' + k[0] + '</text>';
    });

    const list = (o.series || []).filter((x) => x.data);

    /* --- Lignes : rayons lever/coucher + trajectoire --------------------- */
    list.forEach((x) => {
      const st = SERIES[x.key], d = x.data;
      [d.riseAz, d.setAz].forEach((az) => {
        if (az == null) return;
        const p = polar(az, R);
        s += line([[c, c], p], st.color, 1.6, st.halo);
        s += '<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="4.5" fill="' + st.color + '" stroke="' + st.halo + '" stroke-opacity=".8" stroke-width="1.5"/>';
      });
      d.path.forEach((seg) => {
        s += line(seg.map((p) => ground(p.azimuth, p.elevation)), st.color, 2.2, st.halo, ' stroke-opacity=".9"');
      });
    });

    /* --- Pastilles horaires (au-dessus de toutes les lignes) ------------- */
    list.forEach((x) => {
      const st = SERIES[x.key];
      x.data.hours.forEach((h) => {
        const p = ground(h.azimuth, h.elevation);
        s += '<g><circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="' + mr + '" fill="' + st.color +
          '" stroke="' + (x.key === 'day' ? '#171717' : '#fff') + '" stroke-width="1.8"/>' +
          '<text x="' + f1(p[0]) + '" y="' + f1(p[1] + 0.5) + '" text-anchor="middle" dominant-baseline="central" font-size="' +
          (mr + 1) + '" font-weight="700" fill="' + st.text + '">' + h.hour + '</text></g>';
      });
    });

    /* --- Cap visé (mode boussole) ---------------------------------------- */
    if (o.heading != null) {
      const p = polar(o.heading, R + 8);
      s += line([[c, c], p], '#171717', 2, '#fff', ' stroke-dasharray="6 5"');
      s += '<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="5" fill="#171717" stroke="#fff" stroke-width="2"/>';
    }

    /* --- Soleil « à présent » --------------------------------------------- */
    const now = o.now;
    if (now && now.elevation > 0) {
      const p = ground(now.azimuth, now.elevation);
      s += line([[c, c], p], SUN, 3, '#171717');
      let rays = '';
      for (let a = 0; a < 360; a += 45) {
        const q1 = [p[0] + 15 * Math.sin(a * U.RAD), p[1] - 15 * Math.cos(a * U.RAD)];
        const q2 = [p[0] + 21 * Math.sin(a * U.RAD), p[1] - 21 * Math.cos(a * U.RAD)];
        rays += '<line x1="' + f1(q1[0]) + '" y1="' + f1(q1[1]) + '" x2="' + f1(q2[0]) + '" y2="' + f1(q2[1]) + '"/>';
      }
      s += '<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="24" fill="' + SUN + '" fill-opacity=".28"/>';
      s += '<g stroke="#171717" stroke-opacity=".5" stroke-width="5" stroke-linecap="round">' + rays + '</g>';
      s += '<g stroke="' + SUN + '" stroke-width="3" stroke-linecap="round">' + rays + '</g>';
      s += '<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="11" fill="' + SUN + '" stroke="#fff" stroke-width="2.5"/>';
    }

    s += '</svg>';
    return { svg: s, half: half };
  }

  HP.diagram = { build };
})(window.HP = window.HP || {});
