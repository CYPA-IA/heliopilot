/* ==========================================================================
   HélioPilot — solar.js
   Calculs astronomiques (s'appuie sur la bibliothèque SunCalc).
   Convention de l'application : azimut en degrés depuis le NORD, sens horaire
   (0° = N, 90° = E, 180° = S, 270° = O) ; élévation en degrés au-dessus de
   l'horizon. SunCalc mesure l'azimut depuis le SUD vers l'ouest : on convertit.
   ========================================================================== */
(function (HP) {
  'use strict';
  const U = HP.utils;

  /** Position du soleil à un instant donné */
  function position(date, lat, lng) {
    const p = SunCalc.getPosition(date, lat, lng);
    return {
      azimuth: U.norm360(p.azimuth / U.RAD + 180),
      elevation: p.altitude / U.RAD
    };
  }

  /** Éphémérides de la journée (aube, lever, midi solaire, heure dorée…) */
  function times(day, lat, lng) {
    const noon = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12, 0, 0);
    return SunCalc.getTimes(noon, lat, lng);
  }

  /**
   * Trajectoire du soleil sur la journée, découpée en segments au-dessus de
   * l'horizon. Les extrémités sont interpolées à l'élévation 0 pour que l'arc
   * rejoigne exactement les points de lever et de coucher.
   */
  function dayPath(day, lat, lng, step) {
    step = step || 5;
    const y = day.getFullYear(), mo = day.getMonth(), d = day.getDate();
    const segments = [];
    let current = null, prev = null;

    for (let m = 0; m <= 1440; m += step) {
      const p = position(new Date(y, mo, d, 0, m), lat, lng);
      p.minutes = m;
      const above = p.elevation >= 0;

      if (prev && (prev.elevation >= 0) !== above) {
        const t = prev.elevation / (prev.elevation - p.elevation);
        const h = { azimuth: U.lerpAngle(prev.azimuth, p.azimuth, t), elevation: 0, minutes: prev.minutes + t * step };
        if (above) { current = [h]; segments.push(current); }
        else if (current) { current.push(h); current = null; }
      }
      if (above) {
        if (!current) { current = []; segments.push(current); }
        current.push(p);
      }
      prev = p;
    }
    return segments;
  }

  /** Positions aux heures pleines (heure légale locale) où le soleil est levé */
  function hourMarks(day, lat, lng) {
    const out = [];
    for (let h = 0; h < 24; h++) {
      const p = position(new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, 0), lat, lng);
      if (p.elevation > 0.5) { p.hour = h; out.push(p); }
    }
    return out;
  }

  /** Synthèse complète d'une journée (jour choisi et solstices) */
  function daySummary(day, lat, lng) {
    const t = times(day, lat, lng);
    const valid = U.isValidDate;
    const noonPos = position(t.solarNoon, lat, lng);
    let dayLength;
    if (valid(t.sunrise) && valid(t.sunset)) dayLength = (t.sunset - t.sunrise) / 60000;
    else dayLength = noonPos.elevation > 0 ? 1440 : 0; // jour ou nuit polaire
    return {
      day: day,
      times: t,
      path: dayPath(day, lat, lng),
      hours: hourMarks(day, lat, lng),
      riseAz: valid(t.sunrise) ? position(t.sunrise, lat, lng).azimuth : null,
      setAz: valid(t.sunset) ? position(t.sunset, lat, lng).azimuth : null,
      noon: noonPos,
      dayLength: dayLength
    };
  }

  HP.solar = { position, times, dayPath, hourMarks, daySummary };
})(window.HP = window.HP || {});
