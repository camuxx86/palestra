// Illustrazioni interne (2 fotogrammi: posizione iniziale e finale) per gli esercizi senza foto.
// Vista di lato. Arti in primo piano chiari, arti dietro più scuri, zona da tenere ferma/attiva in lime.
(function (root) {
  'use strict';
  const C = { near: '#d9dce1', far: '#7d838c', hi: '#d4ff3a', mat: '#2f5d8a', bg: '#1b1d21', txt: '#e6e8eb' };

  // Segmento "carnoso" tra due punti.
  const seg = (pts, w, col) => `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${col || C.near}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const head = (x, y, col) => `<circle cx="${x}" cy="${y}" r="9.5" fill="${col || C.near}"/>`;
  const arrow = (x1, y1, x2, y2) => {
    const a = Math.atan2(y2 - y1, x2 - x1), h = 6;
    const p = (ang) => [x2 - h * Math.cos(a - ang), y2 - h * Math.sin(a - ang)].map(n => n.toFixed(1)).join(',');
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${C.hi}" stroke-width="2.2" stroke-dasharray="4 3"/>` +
      `<polygon points="${x2},${y2} ${p(0.45)} ${p(-0.45)}" fill="${C.hi}"/>`;
  };
  const label = (x, y, t, anchor) => `<text x="${x}" y="${y}" fill="${C.txt}" font-size="10.5" font-family="-apple-system,Segoe UI,sans-serif" text-anchor="${anchor || 'start'}">${t}</text>`;
  // vbTop = bordo alto dell'inquadratura (l'altezza resta 140 per stare nel riquadro 10:7).
  const frame = (inner, aria, caption, vbTop) =>
    `<svg viewBox="0 ${vbTop} 200 140" role="img" aria-label="${aria}" style="background:${C.bg}">` +
    `<rect x="14" y="103" width="172" height="5" rx="2.5" fill="${C.mat}"/>` + inner +
    `<text x="10" y="${vbTop + 13}" fill="${C.hi}" font-size="10" font-weight="700" font-family="-apple-system,Segoe UI,sans-serif">${caption.toUpperCase()}</text></svg>`;

  const D = {
    // Curl-up McGill: supino, gamba piegata (dietro) e gamba distesa (davanti), mani sotto la zona lombare.
    // Si staccano appena testa e spalle, la zona lombare resta neutra e appoggiata.
    'curl-up': [
      frame(
        seg([[110, 95], [134, 68], [156, 99], [166, 99]], 9, C.far) +       // gamba piegata (dietro)
        seg([[56, 94], [74, 99], [90, 100]], 6, C.far) +                    // braccio, mani sotto la schiena
        seg([[52, 93], [111, 96]], 15) +                                    // busto appoggiato
        seg([[111, 97], [146, 98], [176, 99], [182, 94]], 10) +             // gamba distesa
        head(40, 91) +
        `<circle cx="91" cy="100" r="4" fill="${C.hi}"/>` +
        label(91, 121, 'mani sotto la zona lombare', 'middle'),
        'Curl-up: posizione iniziale, supino con le mani sotto la zona lombare', 'inizio', 10),
      frame(
        seg([[110, 95], [134, 68], [156, 99], [166, 99]], 9, C.far) +
        seg([[60, 86], [76, 98], [90, 100]], 6, C.far) +
        seg([[56, 84], [80, 94], [111, 96]], 15) +                          // solo testa e spalle si staccano
        seg([[66, 89], [96, 95]], 6, C.hi) +                                // addome attivo
        seg([[111, 97], [146, 98], [176, 99], [182, 94]], 10) +
        head(45, 77) +
        arrow(40, 64, 46, 50) +
        label(56, 44, 'stacca solo testa e spalle') + label(56, 57, 'tieni 8–10 s'),
        'Curl-up: testa e spalle sollevate di pochi centimetri, schiena ferma', 'fine', 10)
    ],
    // Bird dog: quadrupedia con la schiena piatta, poi braccio e gamba opposti estesi in linea col busto.
    'bird-dog': [
      frame(
        seg([[76, 52], [80, 102]], 7, C.far) +                              // braccio dietro
        seg([[126, 54], [134, 100], [168, 102]], 9, C.far) +                // gamba dietro
        seg([[70, 50], [132, 50]], 16) +                                    // busto
        seg([[70, 52], [70, 102]], 7) +                                     // braccio davanti
        seg([[130, 54], [126, 100], [160, 102]], 10) +                      // gamba davanti
        head(56, 44) +
        `<line x1="64" y1="36" x2="140" y2="36" stroke="${C.hi}" stroke-width="2" stroke-dasharray="5 3"/>` +
        label(102, 30, 'schiena piatta', 'middle'),
        'Bird dog: a quattro zampe, schiena piatta', 'inizio', -9),
      frame(
        seg([[72, 48], [26, 42]], 7, C.far) +                               // braccio dietro esteso in avanti
        seg([[128, 48], [188, 44]], 9, C.far) +                             // gamba dietro estesa indietro
        seg([[70, 50], [132, 50]], 16) +
        seg([[70, 50], [132, 50]], 5, C.hi) +                               // schiena ferma
        seg([[70, 52], [70, 102]], 7) +                                     // braccio d'appoggio
        seg([[130, 54], [126, 100], [160, 102]], 10) +                      // ginocchio d'appoggio
        head(56, 44) +
        arrow(40, 30, 22, 30) + arrow(160, 30, 182, 30) +
        label(100, 22, 'braccio e gamba opposti · bacino fermo', 'middle'),
        'Bird dog: braccio e gamba opposti estesi in linea con il busto', 'fine · tieni 8–10 s', -9)
    ]
  };
  const byExercise = { 'curl-up-mcgill': 'curl-up', 'bird-dog': 'bird-dog' };
  const X = { forExercise: id => D[byExercise[id]] || null };
  if (typeof module !== 'undefined' && module.exports) module.exports = X; else root.Drawings = X;
})(this);
