// ============================================================
// TAGEBUCH – tägliche Beobachtungen per Auswahlfeldern
// Datenmodell mit festen IDs, damit Werte und Kategorien umsortiert,
// ausgeblendet und um eigene Werte ergänzt werden können.
//   Gruppe (Kategorie) → Feld → Option (Wert)
//   Option.status: normal (Vorauswahl) | auffaellig | neutral (z. B. „nicht beobachtet“) | info (wird nicht bewertet)
// Einträge speichern die Options-ID (b0, b1 … eingebaut; c… eigene) plus Text und Status als Kopie.
// ============================================================
const TB_STANDARD = [
  { id: 'g_befinden', titel: 'Befinden & Fütterung', felder: [
    { id: 'befinden', name: 'Allgemeinbefinden', typ: 'auswahl', optionen: ['munter, aufmerksam', 'ruhig', 'matt, teilnahmslos', 'unruhig, nervös'], neutral: [1] },
    { id: 'fressen', name: 'Fressen', typ: 'auswahl', optionen: ['normal', 'langsamer / weniger', 'frisst nicht', 'mehr als sonst'] },
    { id: 'trinken', name: 'Trinken', typ: 'auswahl', optionen: ['normal', 'weniger', 'mehr', 'nicht beobachtet'], neutral: [3] },
    { id: 'kot', name: 'Kot (Äppel)', typ: 'auswahl', optionen: ['normal geformt', 'weich', 'Durchfall / Kotwasser', 'trocken, fest', 'wenig', 'kein Kot gesehen'] },
    { id: 'urin', name: 'Urin', typ: 'auswahl', optionen: ['normal', 'nicht beobachtet', 'auffällig (Farbe, Menge)'], neutral: [1] }
  ] },
  { id: 'g_bewegung', titel: 'Bewegung', felder: [
    { id: 'gang', name: 'Gangbild', typ: 'auswahl', optionen: ['taktrein', 'leicht unregelmäßig', 'deutlich lahm', 'nicht beurteilt'], neutral: [3], beine: true, grad: true },
    { id: 'liegen', name: 'Liegen / Wälzen', typ: 'auswahl', optionen: ['unauffällig', 'auffällig viel liegen', 'häufiges Wälzen', 'nicht beobachtet'], neutral: [3] },
    { id: 'verhalten', name: 'Verhalten bei der Arbeit', typ: 'auswahl', optionen: ['wie immer', 'unwillig', 'guckig / schreckhaft', 'schnell müde', 'nicht gearbeitet'], neutral: [4] }
  ] },
  { id: 'g_koerper', titel: 'Körper', felder: [
    { id: 'hufe', name: 'Hufe', typ: 'auswahl', optionen: ['unauffällig', 'warm', 'Pulsation fühlbar', 'Eisen locker', 'Eisen verloren', 'Strahlfäule / Geruch'], beine: true },
    { id: 'beine', name: 'Beine', typ: 'auswahl', optionen: ['unauffällig', 'Schwellung / Galle', 'vermehrte Wärme', 'Wunde', 'Mauke'], beine: true },
    { id: 'haut', name: 'Haut & Fell', typ: 'auswahl', optionen: ['unauffällig', 'Wunde / Kratzer', 'Scheuerstelle', 'Schwellung / Beule', 'Ekzem / Juckreiz', 'Druckstelle Sattel / Geschirr'] },
    { id: 'kopf', name: 'Augen, Nase, Atmung', typ: 'auswahl', optionen: ['klar, frei', 'Auge tränt', 'Nasenausfluss', 'Husten', 'Atmung angestrengt'] }
  ] },
  { id: 'g_arbeit', titel: 'Arbeit & Haltung', info: true, felder: [
    { id: 'arbeit', name: 'Arbeit', typ: 'auswahl', optionen: ['Pause', 'Koppel / Paddock', 'Führen / Spaziergang', 'Longe', 'Reiten', 'Fahren', 'Führanlage'] },
    { id: 'dauer', name: 'Dauer', typ: 'auswahl', optionen: ['–', '15 min', '30 min', '45 min', '60 min', '90 min', 'über 90 min'] },
    { id: 'intensitaet', name: 'Intensität', typ: 'auswahl', optionen: ['–', 'leicht', 'mittel', 'anstrengend'] },
    { id: 'haltung', name: 'Haltung heute', typ: 'auswahl', optionen: ['Box', 'Box + Paddock', 'Weide', 'Offenstall'] }
  ] },
  { id: 'g_vital', titel: 'Vitalwerte (optional)', felder: [
    { id: 'temp', name: 'Temperatur', typ: 'zahl', einheit: '°C', regel: 'T1' },
    { id: 'puls', name: 'Puls in Ruhe', typ: 'zahl', einheit: '/min', regel: 'T2' },
    { id: 'atmung', name: 'Atmung in Ruhe', typ: 'zahl', einheit: '/min', regel: 'T3' }
  ] },
  { id: 'g_ereignis', titel: 'Besonderes heute', felder: [
    { id: 'ereignisse', name: 'Ereignisse', typ: 'mehrfach', optionen: ['Hufschmied', 'Tierarzt', 'Entwurmung', 'Impfung', 'Zahnarzt', 'Physio / Osteopath', 'Sattler', 'Medikament', 'Futterumstellung', 'Transport / Turnier'] }
  ] }
];
const TB_BEINE = [['VL', 'vorn links'], ['VR', 'vorn rechts'], ['HL', 'hinten links'], ['HR', 'hinten rechts']];
const TB_STATUS_NAME = { normal: 'unauffällig (Vorauswahl)', auffaellig: 'auffällig', neutral: 'neutral', info: 'nur Info' };

const Tagebuch = {
  // Anpassung: { gruppen:[ids], gruppenAus:[ids], felder:{gid:[fids]}, felderAus:[fids], optionen:{fid:[oids]}, optionenAus:{fid:[oids]}, eigene:{fid:[{id,text,status}]} }
  leereAnpassung() { return { gruppen: [], gruppenAus: [], felder: {}, felderAus: [], optionen: {}, optionenAus: {}, eigene: {} }; },
  ordne(ids, reihenfolge) { const r = (reihenfolge || []).filter(id => ids.includes(id)); for (const id of ids) if (!r.includes(id)) r.push(id); return r; },

  // Vollständiges Modell (mit ausgeblendeten Teilen, markiert), in Anzeige-Reihenfolge
  modell(anp) {
    anp = { ...Tagebuch.leereAnpassung(), ...(anp || {}) };
    const gruppen = Tagebuch.ordne(TB_STANDARD.map(g => g.id), anp.gruppen).map(gid => {
      const g = TB_STANDARD.find(x => x.id === gid);
      const felder = Tagebuch.ordne(g.felder.map(f => f.id), anp.felder[gid]).map(fid => {
        const f = g.felder.find(x => x.id === fid), feld = { ...f, gruppe: gid, aus: anp.felderAus.includes(fid) };
        if (f.typ !== 'zahl') {
          const eingebaut = f.optionen.map((text, i) => ({ id: 'b' + i, text, eigen: false,
            status: g.info || f.typ === 'mehrfach' ? 'info' : i === 0 ? 'normal' : (f.neutral || []).includes(i) ? 'neutral' : 'auffaellig' }));
          const eigene = (anp.eigene[fid] || []).map(o => ({ ...o, eigen: true }));
          const alle = [...eingebaut, ...eigene], aus = anp.optionenAus[fid] || [];
          feld.optionen = Tagebuch.ordne(alle.map(o => o.id), anp.optionen[fid]).map(oid => { const o = alle.find(x => x.id === oid); return { ...o, aus: aus.includes(oid) && oid !== 'b0' }; });
          if (f.typ === 'mehrfach') feld.optionen.forEach(o => { if (o.id === 'b0') o.aus = aus.includes('b0'); });
        }
        return feld;
      });
      return { id: gid, titel: g.titel, info: !!g.info, aus: anp.gruppenAus.includes(gid), felder };
    });
    return gruppen;
  },
  alleFelder(modell) { return modell.flatMap(g => g.felder.map(f => ({ ...f, info: g.info }))); },

  leer(datum, pferd, modell) {
    const e = { id: 't' + Date.now(), datum, pferd, werte: {}, texte: {}, stati: {}, beine: {}, grad: {}, vital: {}, ereignisse: [], notiz: '' };
    for (const f of Tagebuch.alleFelder(modell)) if (f.typ === 'auswahl') e.werte[f.id] = 'b0';
    return e;
  },
  // Alte Einträge (Index statt ID) umstellen
  migriere(e) {
    e.werte = e.werte || {}; e.texte = e.texte || {}; e.stati = e.stati || {}; e.beine = e.beine || {}; e.grad = e.grad || {}; e.vital = e.vital || {}; e.ereignisse = e.ereignisse || [];
    for (const k of Object.keys(e.werte)) if (typeof e.werte[k] === 'number') e.werte[k] = 'b' + e.werte[k];
    return e;
  },
  option(feld, oid) { return feld.optionen?.find(o => o.id === oid); },
  // Text und Status der gewählten Option (auch wenn sie inzwischen ausgeblendet oder gelöscht ist)
  wahl(e, feld) {
    const oid = e.werte[feld.id] ?? 'b0', o = Tagebuch.option(feld, oid);
    return { id: oid, text: o?.text ?? e.texte?.[feld.id] ?? '?', status: o?.status ?? e.stati?.[feld.id] ?? 'auffaellig' };
  },
  befunde(e, RW, modell) {
    const out = [], R = Object.fromEntries(RW.regeln.map(r => [r.id, r.parameter]));
    for (const f of Tagebuch.alleFelder(modell)) {
      if (f.typ === 'auswahl') {
        const w = Tagebuch.wahl(e, f); if (w.status !== 'auffaellig') continue;
        const beine = (e.beine?.[f.id] || []).join(', '), grad = e.grad?.[f.id];
        out.push(`${f.name}: ${w.text}${beine ? ' (' + beine + ')' : ''}${grad ? ', Grad ' + grad : ''}`);
      } else if (f.typ === 'zahl') {
        const x = e.vital?.[f.id], p = R[f.regel]; if (!Number.isFinite(x) || !p) continue;
        if (x < p.min || x > p.max) out.push(`${f.name} ${String(x).replace('.', ',')} ${f.einheit} (Normal ${String(p.min).replace('.', ',')}–${String(p.max).replace('.', ',')})`);
      }
    }
    return out;
  }
};
