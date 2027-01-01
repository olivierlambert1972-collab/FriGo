// Règles du planning : fonctions pures, partagées par l'application et par l'envoi des rappels.
// Les dates sont des textes « AAAA-MM-JJ », les heures des textes « HH:MM ».

export const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
export const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const enJours = d => Date.parse(d + 'T00:00:00Z') / 864e5;
export const plus = (d, n) => new Date((enJours(d) + n) * 864e5).toISOString().slice(0, 10);
export const ecart = (a, b) => enJours(b) - enJours(a);
export const jourSemaine = d => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7 + 1; // 1 = lundi
export const lundiDe = d => plus(d, 1 - jourSemaine(d));
export const dateLocale = (t = new Date()) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
export const dateLongue = d => `${JOURS[jourSemaine(d) - 1]} ${+d.slice(8) === 1 ? '1er' : +d.slice(8)} ${MOIS[+d.slice(5, 7) - 1]}`;
const minutes = h => +h.slice(0, 2) * 60 + +h.slice(3, 5);

// L'état : { membres:[{id, nom, planificateur, infos}], items: Map(id -> {id, genre, data}) }
export const liste = (etat, genre) => [...etat.items.values()].filter(i => i.genre === genre && !i.supprime).map(i => ({ ...i.data, id: i.id }));
const element = (etat, id) => { const i = etat.items.get(id); return i && !i.supprime ? { ...i.data, id } : null; };

/* ---------- Planning ---------- */

// Un évènement hebdomadaire porte `jours` ; un évènement ponctuel porte `date` et parfois `dateFin`.
export function evenementLe(etat, e, d) {
  if (e.jours?.length) {
    if (!e.jours.includes(jourSemaine(d))) return null;
    if (e.depuis && d < e.depuis) return null;
    if (e.jusqua && d > e.jusqua) return null;
    const x = element(etat, `exception:${e.id}:${d}`);
    if (x?.annule) return null;
    return { ...e, ...(x ? { debut: x.debut ?? e.debut, fin: x.fin ?? e.fin, modifie: true } : {}), jour: d };
  }
  return d >= e.date && d <= (e.dateFin || e.date) ? { ...e, jour: d } : null;
}

export function evenementsDu(etat, d) {
  return liste(etat, 'evenement').map(e => evenementLe(etat, e, d)).filter(Boolean)
    .sort((a, b) => (a.debut || '').localeCompare(b.debut || '') || a.titre.localeCompare(b.titre));
}

export const concerne = (e, m) => (e.membres || []).includes(m) || e.conducteur === m;

// Absence fixe (chaque semaine) ou ponctuelle (vacances) : la personne n'est pas à la maison.
const absences = (etat, m, d) => evenementsDu(etat, d).filter(e => e.type === 'absence' && e.membres.includes(m));
export const absent = (etat, m, d) => absences(etat, m, d).length > 0;
const absenceFixe = (etat, m, d) => absences(etat, m, d).some(e => e.jours?.length);

// Plage occupée en minutes, trajet aller et retour compris. Null si l'heure n'est pas connue.
export function plage(e) {
  if (!e.debut) return null;
  const t = +e.trajet || 0, a = minutes(e.debut);
  const b = e.fin ? minutes(e.fin) : a + 60;
  return [a - t, b + t];
}

// Ce que les personnes d'un évènement ont déjà ce jour-là. `certain` = les heures se chevauchent.
export function conflits(etat, e, d) {
  const gens = [...new Set([...(e.membres || []), e.conducteur].filter(Boolean))], mien = plage(e);
  return evenementsDu(etat, d).filter(x => x.id !== e.id && x.type !== 'lieu').flatMap(x =>
    gens.filter(m => concerne(x, m)).map(m => {
      const autre = plage(x);
      if (mien && autre) return mien[0] < autre[1] && autre[0] < mien[1] ? { membre: m, evenement: x, certain: true } : null;
      return { membre: m, evenement: x, certain: false };
    }).filter(Boolean));
}

/* ---------- Tâches ---------- */

// Rythmes : { type:'intervalle', n, debut } | { type:'unique', date } | { type:'demande' }
export function tombeLe(etat, t, d) {
  const r = t.rythme;
  if (t.arret && d >= t.arret) return false;
  if (r.type === 'unique') return r.date === d;
  if (r.type === 'demande') return !!element(etat, `demande:${t.id}:${d}`);
  return d >= r.debut && ecart(r.debut, d) % r.n === 0;
}

export const faitsDe = (etat, tache, d) => liste(etat, 'fait').filter(f => f.tache === tache && f.date === d);
const membresDe = (etat, t) => (t.membres?.length ? t.membres : etat.membres.map(m => m.id)).filter(id => etat.membres.some(m => m.id === id));

// Répartition des tâches à tour de rôle, jour par jour. La charge est le nombre de tâches faites
// (puis prévues, pour les jours à venir) divisé par le nombre de jours de présence depuis le 1er janvier.
// Les jours passés et aujourd'hui ne dépendent que de ce qui a été fait avant : l'attribution ne bouge pas en journée.
export function repartir(etat, de, a, aujourdhui) {
  const taches = liste(etat, 'tache').sort((x, y) => (x.ordre ?? 0) - (y.ordre ?? 0) || x.id.localeCompare(y.id));
  const tour = taches.filter(t => t.mode !== 'chacun' && t.mode !== 'fixe');
  const idsTour = new Set(tour.map(t => t.id));
  const faits = liste(etat, 'fait').filter(f => idsTour.has(f.tache)).sort((x, y) => x.date.localeCompare(y.date));
  const sortie = [];
  const an = d => d.slice(0, 4) + '-01-01';
  const jours = new Map(); // présence cumulée, par membre
  const charge = new Map(), parTache = new Map();
  const ajoute = (m, t, n = 1) => { charge.set(m, (charge.get(m) || 0) + n); parTache.set(t + m, (parTache.get(t + m) || 0) + n); };
  let k = 0, annee = null;
  const entre = d => { // passe au jour d : remise à zéro au 1er janvier, puis ajout de ce qui a été fait avant d
    if (an(d) !== annee) { annee = an(d); charge.clear(); parTache.clear(); jours.clear(); while (k < faits.length && faits[k].date < annee) k++; }
    while (k < faits.length && faits[k].date < d) { ajoute(faits[k].membre, faits[k].tache); k++; }
  };
  for (let d = an(de); d <= a; d = plus(d, 1)) {
    entre(d);
    const fixe = new Map(etat.membres.map(m => [m.id, absenceFixe(etat, m.id, d)]));
    for (const m of etat.membres) if (!absent(etat, m.id, d)) jours.set(m.id, (jours.get(m.id) || 0) + 1);
    const visible = d >= de, avenir = d >= aujourdhui;
    if (!visible && !avenir) continue;
    const prevu = new Map(), aCompter = []; // charge déjà prévue ce jour-là
    const ratio = m => ((charge.get(m) || 0) + (prevu.get(m) || 0)) / Math.max(1, jours.get(m) || 0);
    const choisir = (t, ids) => [...ids].sort((x, y) => ratio(x) - ratio(y)
      || (parTache.get(t.id + x) || 0) - (parTache.get(t.id + y) || 0)
      || etat.membres.findIndex(m => m.id === x) - etat.membres.findIndex(m => m.id === y))[0] || null;
    for (const t of taches) {
      if (!tombeLe(etat, t, d)) continue;
      const faitsJour = faitsDe(etat, t.id, d), base = { tache: t, date: d };
      if (t.mode === 'chacun' || t.mode === 'fixe') {
        for (const m of membresDe(etat, t)) {
          if (visible) sortie.push({ ...base, membre: m, fait: faitsJour.find(f => f.membre === m) || null, absent: absent(etat, m, d) });
        }
        continue;
      }
      const choix = element(etat, `affectation:${t.id}:${d}`);
      const candidats = membresDe(etat, t).filter(m => !fixe.get(m));
      let membre = choix?.membre || choisir(t, candidats), remplacant = null, aRemplacer = false;
      if (!choix && membre && absent(etat, membre, d)) {
        aRemplacer = true;
        remplacant = choisir(t, candidats.filter(m => !absent(etat, m, d)));
      }
      const effectif = aRemplacer ? remplacant : membre;
      if (effectif) prevu.set(effectif, (prevu.get(effectif) || 0) + 1);
      if (avenir && effectif && !faitsJour.length) aCompter.push([effectif, t.id]);
      if (visible) sortie.push({ ...base, membre, fait: faitsJour[0] || null, aRemplacer, remplacant, choisi: !!choix });
    }
    for (const [m, t] of aCompter) ajoute(m, t); // les tâches prévues comptent dans la charge des jours suivants
  }
  return sortie;
}

// Tâches encore à faire des jours précédents, si la tâche se reporte.
export function enRetard(etat, aujourdhui, recul = 14) {
  const tout = repartir(etat, plus(aujourdhui, -recul), aujourdhui, aujourdhui);
  return tout.filter(o => o.date < aujourdhui && o.tache.report && !o.fait && o.date >= (etat.debut || o.date)
    && !tout.some(p => p !== o && p.tache.id === o.tache.id && p.date > o.date && (o.tache.mode !== 'chacun' || p.membre === o.membre)));
}

/* ---------- Statistiques ---------- */

export function bilan(etat, aujourdhui) {
  const an = aujourdhui.slice(0, 4) + '-01-01', debut = etat.debut && etat.debut > an ? etat.debut : an;
  const faits = liste(etat, 'fait').filter(f => f.date >= an && f.date <= aujourdhui);
  return liste(etat, 'tache').sort((x, y) => (x.ordre ?? 0) - (y.ordre ?? 0)).map(t => {
    const membres = membresDe(etat, t), perso = t.mode === 'chacun';
    let prevues = 0;
    for (let d = debut; d <= aujourdhui; d = plus(d, 1)) if (tombeLe(etat, t, d)) prevues++;
    return { tache: t, perso, prevues, lignes: membres.map(m => ({ membre: m, faites: faits.filter(f => f.tache === t.id && f.membre === m).length })) };
  });
}

/* ---------- Repas ---------- */

export const repasDu = (etat, d) => element(etat, `repas:${d}`);
export const aTable = (etat, d) => etat.membres.filter(m => !absent(etat, m.id, d)
  && !evenementsDu(etat, d).some(e => e.type === 'sortie' && e.membres.includes(m.id) && (!e.debut || minutes(e.fin || '23:59') > 18 * 60)));
// Membres qui se sont engagés à cuisiner et n'ont rien de prévu cette semaine-là.
export function cuisinentTropPeu(etat, lundi) {
  const sem = Array.from({ length: 7 }, (_, i) => repasDu(etat, plus(lundi, i))).filter(Boolean);
  return etat.membres.filter(m => +m.infos?.soupersParSemaine > sem.filter(r => r.cuisinier === m.id).length);
}

/* ---------- Rappels ---------- */

export const preferences = (etat, m) => ({ matin: '07:30', soir: '19:00', apresCours: 60, ...(element(etat, `prefs:${m}`) || {}) });

// L'heure du rappel d'une tâche. Un jour de cours, jamais avant le retour de l'école.
export function heureRappel(etat, t, membre, d) {
  const p = preferences(etat, membre), base = t.heure || p.matin;
  const fins = evenementsDu(etat, d).filter(e => e.cours && e.fin && e.membres.includes(membre)).map(e => minutes(e.fin));
  if (!fins.length) return base;
  const retour = Math.min(23 * 60, Math.max(...fins) + +p.apresCours);
  return minutes(base) >= retour ? base : `${String(Math.floor(retour / 60)).padStart(2, '0')}:${String(retour % 60).padStart(2, '0')}`;
}

// Les rappels à envoyer à `membre` quand il est `heure` le jour `d`. Chaque clé ne s'envoie qu'une fois.
export function rappels(etat, membre, d, heure, tolerance = 60) {
  const p = preferences(etat, membre), sortie = [], nom = id => etat.membres.find(m => m.id === id)?.nom || '';
  const cEst = h => { const e = minutes(heure) - minutes(h); return e >= 0 && e < tolerance; };
  for (const o of repartir(etat, d, d, d)) {
    const qui = o.aRemplacer ? o.remplacant : o.membre;
    if (o.fait || o.absent || qui !== membre || !cEst(heureRappel(etat, o.tache, membre, d))) continue;
    if (o.aRemplacer) continue; // tant qu'un planificateur n'a pas confirmé, on ne dérange pas le remplaçant
    sortie.push({ cle: `tache:${o.tache.id}:${d}:${membre}`, titre: o.tache.titre, corps: 'À faire aujourd’hui.' });
  }
  if (cEst(p.matin) && etat.membres.find(m => m.id === membre)?.planificateur) {
    for (const o of repartir(etat, d, d, d)) if (o.aRemplacer && !o.fait) sortie.push({
      cle: `remplacer:${o.tache.id}:${d}:${membre}`, titre: `${nom(o.membre)} est absent`,
      corps: o.remplacant ? `${o.tache.titre} : ${nom(o.remplacant)} peut prendre le relais, à confirmer.` : `${o.tache.titre} : personne n’est disponible.`,
    });
  }
  if (cEst(p.soir)) for (const [n, texte] of [[1, 'demain'], [7, 'la semaine prochaine']]) {
    for (const e of evenementsDu(etat, plus(d, n))) if (e.type === 'rdv' && concerne(e, membre)) {
      const qui = e.membres.map(nom).join(' et ');
      sortie.push({ cle: `rdv:${e.id}:${n}:${e.jour}:${membre}`, titre: `${e.titre}, ${texte}`,
        corps: `${dateLongue(e.jour)}${e.debut ? ' à ' + e.debut.replace(':', ' h ') : ''} : ${qui}${e.conducteur ? `, ${nom(e.conducteur)} conduit` : ''}.` });
    }
  }
  return sortie;
}
