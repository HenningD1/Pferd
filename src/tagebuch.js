// ============================================================
// TAGEBUCH – tägliche Beobachtungen per Auswahlfeldern
// Erste Option je Feld = unauffällig und vorausgewählt.
// neutral: Optionen, die weder auffällig noch unauffällig sind („nicht beobachtet“).
// info: Felder ohne Bewertung (Arbeit, Haltung).
// ============================================================
const TB_GRUPPEN = [
  { titel: 'Befinden & Fütterung', felder: [
    { id: 'befinden', name: 'Allgemeinbefinden', optionen: ['munter, aufmerksam', 'ruhig', 'matt, teilnahmslos', 'unruhig, nervös'], neutral: [1] },
    { id: 'fressen', name: 'Fressen', optionen: ['normal', 'langsamer / weniger', 'frisst nicht', 'mehr als sonst'] },
    { id: 'trinken', name: 'Trinken', optionen: ['normal', 'weniger', 'mehr', 'nicht beobachtet'], neutral: [3] },
    { id: 'kot', name: 'Kot (Äppel)', optionen: ['normal geformt', 'weich', 'Durchfall / Kotwasser', 'trocken, fest', 'wenig', 'kein Kot gesehen'] },
    { id: 'urin', name: 'Urin', optionen: ['normal', 'nicht beobachtet', 'auffällig (Farbe, Menge)'], neutral: [1] }
  ] },
  { titel: 'Bewegung', felder: [
    { id: 'gang', name: 'Gangbild', optionen: ['taktrein', 'leicht unregelmäßig', 'deutlich lahm', 'nicht beurteilt'], neutral: [3], beine: true, grad: true },
    { id: 'liegen', name: 'Liegen / Wälzen', optionen: ['unauffällig', 'auffällig viel liegen', 'häufiges Wälzen', 'nicht beobachtet'], neutral: [3] },
    { id: 'verhalten', name: 'Verhalten bei der Arbeit', optionen: ['wie immer', 'unwillig', 'guckig / schreckhaft', 'schnell müde', 'nicht gearbeitet'], neutral: [4] }
  ] },
  { titel: 'Körper', felder: [
    { id: 'hufe', name: 'Hufe', optionen: ['unauffällig', 'warm', 'Pulsation fühlbar', 'Eisen locker', 'Eisen verloren', 'Strahlfäule / Geruch'], beine: true },
    { id: 'beine', name: 'Beine', optionen: ['unauffällig', 'Schwellung / Galle', 'vermehrte Wärme', 'Wunde', 'Mauke'], beine: true },
    { id: 'haut', name: 'Haut & Fell', optionen: ['unauffällig', 'Wunde / Kratzer', 'Scheuerstelle', 'Schwellung / Beule', 'Ekzem / Juckreiz', 'Druckstelle Sattel / Geschirr'] },
    { id: 'kopf', name: 'Augen, Nase, Atmung', optionen: ['klar, frei', 'Auge tränt', 'Nasenausfluss', 'Husten', 'Atmung angestrengt'] }
  ] },
  { titel: 'Arbeit & Haltung', info: true, felder: [
    { id: 'arbeit', name: 'Arbeit', optionen: ['Pause', 'Koppel / Paddock', 'Führen / Spaziergang', 'Longe', 'Reiten', 'Fahren', 'Führanlage'] },
    { id: 'dauer', name: 'Dauer', optionen: ['–', '15 min', '30 min', '45 min', '60 min', '90 min', 'über 90 min'] },
    { id: 'intensitaet', name: 'Intensität', optionen: ['–', 'leicht', 'mittel', 'anstrengend'] },
    { id: 'haltung', name: 'Haltung heute', optionen: ['Box', 'Box + Paddock', 'Weide', 'Offenstall'] }
  ] }
];
const TB_VITAL = [
  { id: 'temp', name: 'Temperatur', einheit: '°C', step: 0.1, regel: 'T1' },
  { id: 'puls', name: 'Puls in Ruhe', einheit: '/min', step: 1, regel: 'T2' },
  { id: 'atmung', name: 'Atmung in Ruhe', einheit: '/min', step: 1, regel: 'T3' }
];
const TB_EREIGNISSE = ['Hufschmied', 'Tierarzt', 'Entwurmung', 'Impfung', 'Zahnarzt', 'Physio / Osteopath', 'Sattler', 'Medikament', 'Futterumstellung', 'Transport / Turnier'];
const TB_BEINE = [['VL', 'vorn links'], ['VR', 'vorn rechts'], ['HL', 'hinten links'], ['HR', 'hinten rechts']];
const TB_FELDER = TB_GRUPPEN.flatMap(g => g.felder.map(f => ({ ...f, info: !!g.info })));

const Tagebuch = {
  leer(datum, pferd) { const w = {}; for (const f of TB_FELDER) w[f.id] = 0; return { id: 't' + Date.now(), datum, pferd, werte: w, beine: {}, grad: {}, vital: {}, ereignisse: [], notiz: '' }; },
  // Auffälligkeiten eines Eintrags (Auswahlfelder + Vitalwerte nach Regelwerk)
  befunde(e, RW) {
    const out = [];
    for (const f of TB_FELDER) {
      const i = e.werte?.[f.id] ?? 0; if (f.info || !i || (f.neutral || []).includes(i)) continue;
      const beine = (e.beine?.[f.id] || []).join(', '), grad = e.grad?.[f.id];
      out.push(`${f.name}: ${f.optionen[i]}${beine ? ' (' + beine + ')' : ''}${grad ? ', Grad ' + grad : ''}`);
    }
    const R = Object.fromEntries(RW.regeln.map(r => [r.id, r.parameter]));
    for (const v of TB_VITAL) {
      const x = e.vital?.[v.id]; if (!Number.isFinite(x)) continue; const p = R[v.regel]; if (!p) continue;
      if (x < p.min || x > p.max) out.push(`${v.name} ${String(x).replace('.', ',')} ${v.einheit} (Normal ${String(p.min).replace('.', ',')}–${String(p.max).replace('.', ',')})`);
    }
    return out;
  }
};
