/* ==========================================================================
   HélioPilot — pdf.js
   Génère directement un fichier PDF (A4) téléchargeable, sans passer par la
   boîte d'impression :
     1. la carte (satellite ou cadastre) est recomposée dans un <canvas> à
        partir des tuiles (serveurs Esri et IGN compatibles CORS) ;
     2. la trajectoire solaire (SVG) est dessinée par-dessus ;
     3. jsPDF (chargé à la demande) assemble la fiche.
   ========================================================================== */
(function (HP) {
  'use strict';

  const JSPDF_URL = 'https://unpkg.com/jspdf@2.5.1/dist/jspdf.umd.min.js';
  const C = {
    accent: [237, 22, 81], bordeaux: [111, 5, 33], blush: [253, 232, 231], yellow: [243, 202, 30],
    ink: [23, 23, 23], ink2: [90, 90, 90], line: [236, 228, 228], white: [255, 255, 255]
  };
  const DISCLAIMER = 'Simulation astronomique théorique hors relief, végétation et masques bâtis.';

  /* ------------------------------------------------------------ Outils */
  let jsPdfLoading = null;
  function loadJsPDF() {
    if (window.jspdf) return Promise.resolve(window.jspdf.jsPDF);
    if (!jsPdfLoading) {
      jsPdfLoading = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = JSPDF_URL;
        s.onload = () => resolve(window.jspdf.jsPDF);
        s.onerror = () => { jsPdfLoading = null; reject(new Error('Chargement de jsPDF impossible')); };
        document.head.appendChild(s);
      });
    }
    return jsPdfLoading;
  }

  function loadImage(src, cors) {
    return new Promise((resolve) => {
      const img = new Image();
      if (cors) img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  const svgToImage = (svg) => loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));

  /** Nom de fichier lisible : HelioPilot_38-boulevard-docteurs-aribat.pdf */
  function fileName(label) {
    const slug = String(label || 'fiche').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
    return 'HelioPilot_' + (slug || 'fiche') + '.pdf';
  }

  /* ---------------------------------------------- Carte → canvas */
  /**
   * Recompose la carte centrée sur (lat, lng) au zoom donné.
   * @param {object} o {lat, lng, zoom, base, width, height (px logiques), scale, svg, half}
   * @returns {Promise<{canvas, tiles}>}
   */
  async function renderMap(o) {
    const s = o.scale;
    const W = Math.round(o.width * s), H = Math.round(o.height * s);
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#E8E3E3';
    ctx.fillRect(0, 0, W, H);

    // Projection Web Mercator au zoom de rendu (zoom écran + suréchantillonnage)
    const zr = o.zoom + Math.log2(s);
    const tz = Math.min(Math.floor(zr), 19);           // zoom des tuiles disponibles
    const ts = 256 * Math.pow(2, zr - tz);             // taille d'une tuile à l'écran
    const world = 256 * Math.pow(2, zr);
    const sinLat = Math.sin(o.lat * Math.PI / 180);
    const cx = (o.lng + 180) / 360 * world;
    const cy = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * world;
    const x0 = cx - W / 2, y0 = cy - H / 2, n = Math.pow(2, tz);

    const sources = HP.map.sourcesOf(o.base);
    // Tous les téléchargements démarrent en parallèle, le dessin respecte l'ordre des couches
    const layers = sources.map((src) => {
      const jobs = [];
      for (let i = Math.floor(x0 / ts); i <= Math.floor((x0 + W) / ts); i++) {
        for (let j = Math.floor(y0 / ts); j <= Math.floor((y0 + H) / ts); j++) {
          if (j < 0 || j >= n) continue;
          const url = L.Util.template(src.url, { z: tz, x: ((i % n) + n) % n, y: j });
          jobs.push(loadImage(url, true).then((img) => ({ img: img, dx: i * ts - x0, dy: j * ts - y0 })));
        }
      }
      return Promise.all(jobs);
    });

    let tiles = 0;
    for (const layer of layers) {
      (await layer).forEach((t) => {
        if (t.img) { ctx.drawImage(t.img, t.dx, t.dy, ts + 0.5, ts + 0.5); tiles++; }
      });
    }

    // Trajectoire solaire
    const svgImg = await svgToImage(o.svg);
    if (svgImg) ctx.drawImage(svgImg, W / 2 - o.half * s, H / 2 - o.half * s, 2 * o.half * s, 2 * o.half * s);

    // Point d'étude
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 9 * s, 0, Math.PI * 2);
    ctx.fillStyle = '#ED1651'; ctx.fill();
    ctx.lineWidth = 3.5 * s; ctx.strokeStyle = '#FFFFFF'; ctx.stroke();

    // Attribution des fonds (obligatoire)
    const attr = sources.map((src) => src.text).join(' · ');
    ctx.font = (10 * s) + 'px Arial, sans-serif';
    const tw = ctx.measureText(attr).width;
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    ctx.fillRect(W - tw - 12 * s, H - 18 * s, tw + 12 * s, 18 * s);
    ctx.fillStyle = '#171717';
    ctx.textBaseline = 'middle';
    ctx.fillText(attr, W - tw - 6 * s, H - 9 * s);

    return { canvas: canvas, tiles: tiles };
  }

  /** Logo de l'application → PNG */
  async function logoPNG() {
    const el = document.querySelector('.brand svg');
    const img = await svgToImage(new XMLSerializer().serializeToString(el));
    if (!img) return null;
    const c = document.createElement('canvas');
    c.width = c.height = 192;
    c.getContext('2d').drawImage(img, 0, 0, 192, 192);
    return c.toDataURL('image/png');
  }

  /* ------------------------------------------------------- Fiche PDF */
  /**
   * @param {object} r rapport préparé par app.js (mêmes données que la fiche imprimable)
   */
  async function exportPDF(r) {
    const JsPDF = await loadJsPDF();

    const M = 14, PW = 210, CW = PW - 2 * M;           // marges et largeur utile (mm)
    const mapH = 118;
    const pxW = 900, pxH = Math.round(pxW * mapH / CW);
    const d = r.buildDiagram(Math.round(Math.min(pxW, pxH) * 0.42));
    const map = await renderMap({ lat: r.lat, lng: r.lng, zoom: r.zoom, base: r.base, width: pxW, height: pxH, scale: 2, svg: d.svg, half: d.half });
    if (!map.tiles) throw new Error('Aucune tuile de carte n\'a pu être chargée');

    const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    doc.setProperties({ title: 'HélioPilot – ' + r.label, subject: 'Course du soleil', creator: 'HélioPilot' });
    const fill = (c) => doc.setFillColor(c[0], c[1], c[2]);
    const color = (c) => doc.setTextColor(c[0], c[1], c[2]);
    const draw = (c) => doc.setDrawColor(c[0], c[1], c[2]);

    /* En-tête */
    const logo = await logoPNG();
    if (logo) doc.addImage(logo, 'PNG', M, 12, 14, 14);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(19);
    let x = M + 18;
    color(C.ink); doc.text('Hélio', x, 21); x += doc.getTextWidth('Hélio');
    color(C.accent); doc.text('Pilot', x, 21); x += doc.getTextWidth('Pilot');
    color(C.ink); doc.text(' · Course du soleil', x, 21);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); color(C.ink2);
    doc.text('Fiche éditée le ' + r.generated, M + 18, 26.5);
    fill(C.accent); doc.rect(M, 30, CW, 1.2, 'F');

    /* Lieu */
    fill(C.blush); doc.rect(M, 35, CW, 15, 'F');
    fill(C.accent); doc.rect(M, 35, 1.6, 15, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); color(C.ink);
    doc.text(doc.splitTextToSize(r.label, CW - 10)[0], M + 5, 41.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); color(C.ink2);
    doc.text(r.coords, M + 5, 46.5);

    /* Carte */
    let y = 54;
    doc.addImage(map.canvas.toDataURL('image/jpeg', 0.9), 'JPEG', M, y, CW, mapH);
    draw(C.line); doc.setLineWidth(0.3); doc.rect(M, y, CW, mapH, 'S');
    y += mapH + 6;

    /* Légende */
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
    x = M;
    const dots = { 'dot-summer': C.accent, 'dot-winter': C.bordeaux };
    r.legend.forEach((l) => {
      fill(dots[l[0]] || C.ink); doc.circle(x + 1.8, y - 1.1, 1.8, 'F');
      color(C.ink); doc.text(l[1], x + 5, y);
      x += 5 + doc.getTextWidth(l[1]) + 8;
    });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); color(C.ink2);
    doc.text('Chiffres = heures (heure locale) · Nord en haut', PW - M, y, { align: 'right' });

    /* Tableau été / hiver */
    y += 9;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); color(C.bordeaux);
    doc.text('ENSOLEILLEMENT ÉTÉ / HIVER', M, y);
    y += 3;
    const col0 = 62, colW = (CW - col0) / r.table.head.length;
    fill(C.bordeaux); doc.rect(M, y, CW, 8, 'F');
    doc.setFontSize(10); color(C.white);
    r.table.head.forEach((h, i) => doc.text(h, M + col0 + colW * (i + 1) - 3, y + 5.4, { align: 'right' }));
    y += 8;
    r.table.rows.forEach((row) => {
      doc.setFont('helvetica', 'normal'); color(C.ink2);
      doc.text(row[0], M + 2, y + 5);
      doc.setFont('helvetica', 'bold'); color(C.ink);
      row.slice(1).forEach((v, i) => doc.text(v, M + col0 + colW * (i + 1) - 3, y + 5, { align: 'right' }));
      y += 7.5;
      draw(C.line); doc.line(M, y, M + CW, y);
    });

    /* Mention légale */
    y += 6;
    fill(C.yellow); doc.rect(M, y, CW, 11, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); color(C.ink);
    doc.text(DISCLAIMER, M + 4, y + 7);

    /* Pied de page */
    y += 18;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); color(C.accent);
    doc.textWithLink('Ouvrir la simulation interactive en ligne', M, y, { url: r.url });
    color(C.ink2); doc.setFontSize(8);
    doc.text('Calculs : SunCalc · Carte : ' + HP.map.sourcesOf(r.base).map((s) => s.text).join(', '), PW - M, y, { align: 'right' });

    doc.save(fileName(r.label));
  }

  HP.pdf = { exportPDF, renderMap };
})(window.HP = window.HP || {});
