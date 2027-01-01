// Comprend une phrase dictée en français et en tire un brouillon à confirmer.
import { JOURS, MOIS, plus, jourSemaine } from './regles.js';

const plat = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’]/g, "'");
const NOMBRES = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, 'dix-sept': 17, 'dix-huit': 18, 'dix-neuf': 19, vingt: 20, midi: 12 };
const nb = s => /^\d+$/.test(s) ? +s : NOMBRES[s];
const N = `\\d{1,2}|${Object.keys(NOMBRES).filter(k => k !== 'midi').sort((a, b) => b.length - a.length).join('|')}`;
const MO = MOIS.map(plat), JO = JOURS.join('|');

// Cherche un motif dans le texte sans accents et retire les mêmes lettres du texte d'origine.
function lecteur(phrase) {
  let brut = phrase.normalize('NFC').replace(/[«»"]/g, ' ').replace(/’/g, "'").replace(/\s+/g, ' ').trim();
  return {
    prends(re) {
      const m = plat(brut).match(re);
      if (!m) return null;
      brut = (brut.slice(0, m.index) + ' ' + brut.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();
      return m;
    },
    voit: re => plat(brut).match(re),
    reste: () => brut,
  };
}

function lireDate(l, auj) {
  let m;
  if ((m = l.prends(new RegExp(`\\b(?:(?:pour |a partir du )?(?:le |du )?)(?:(?:${JO}) )?(\\d{1,2}|1er|premier) (${MO.join('|')})(?: (\\d{4}))?\\b`)))) {
    const j = /^(1er|premier)$/.test(m[1]) ? 1 : +m[1], mois = MO.indexOf(m[2]) + 1;
    const fait = a => `${a}-${String(mois).padStart(2, '0')}-${String(j).padStart(2, '0')}`;
    let d = fait(m[3] || auj.slice(0, 4));
    if (!m[3] && d < auj) d = fait(+auj.slice(0, 4) + 1);
    return new Date(d + 'T00:00:00Z').getUTCDate() === j ? d : null;
  }
  if (l.prends(/\bapres[- ]demain\b/)) return plus(auj, 2);
  if (l.prends(/\bdemain\b/)) return plus(auj, 1);
  if (l.prends(/\b(aujourd'hui|ce soir|ce midi|cet apres[- ]midi|ce matin)\b/)) return auj;
  if ((m = l.prends(new RegExp(`\\bdans (${N}) (jours?|semaines?)\\b`)))) return plus(auj, nb(m[1]) * (m[2][0] === 's' ? 7 : 1));
  if ((m = l.prends(new RegExp(`\\b(?:pour |ce |le )?(${JO})( prochain| de la semaine prochaine)?\\b`)))) {
    const ecart = (JOURS.indexOf(m[1]) + 1 - jourSemaine(auj) + 7) % 7;
    if (/semaine/.test(m[2] || '')) return plus(auj, 8 - jourSemaine(auj) + JOURS.indexOf(m[1]));
    return plus(auj, ecart || 7);
  }
  return null;
}

const hhmm = (h, mn = 0) => h < 24 && mn < 60 ? `${String(h).padStart(2, '0')}:${String(mn).padStart(2, '0')}` : null;
const HEURE = `(${N}) ?(?:h|heures?)(?: ?(\\d{2}|et demie|et quart))?|(midi)|(\\d{1,2}):(\\d{2})`;
const lireHeure = m => m[3] ? '12:00' : m[4] ? hhmm(+m[4], +m[5]) : hhmm(nb(m[1]), m[2] === 'et demie' ? 30 : m[2] === 'et quart' ? 15 : +(m[2] || 0));

export function comprendre(phrase, { membres, moi, aujourdhui }) {
  const l = lecteur(phrase), noms = membres.map(m => plat(m.nom)), alt = [...noms].sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') || '$^';
  const id = n => /^(moi|je|j'|me)$/.test(n) ? moi : membres[noms.indexOf(n)]?.id;
  const r = { genre: 'evenement', titre: '', membres: [], manque: [] };
  let m;

  // Qui conduit
  if ((m = l.prends(new RegExp(`,?\\s*(?:et )?(?:c'est )?\\b(${alt}|moi|je)\\b(?: qui)?(?: (?:le|la|les|l'))?\\s*(?:va|vais|ira|irai)?\\s*(?:(?:le|la|les|l'|y|l'y) ?)?(?:condui\\w*|ammen\\w*|amen\\w*|emmen\\w*|depos\\w*)\\b`)))) r.conducteur = id(m[1]);
  else if ((m = l.prends(new RegExp(`\\b(?:conduite? par|avec) (${alt}|moi) (?:au volant|comme chauffeur)\\b`)))) r.conducteur = id(m[1]);

  // Trajet et adresse
  if ((m = l.prends(new RegExp(`,?\\s*(?:et )?(\\d{1,3}|${N}) ?(?:min|minutes?) de (?:trajet|route)\\b`)))) r.trajet = nb(m[1]);
  if ((m = l.prends(/,?\s*(?:a l'adresse|adresse)\s*:?\s+(.+)$/))) {
    const debut = plat(phrase.replace(/[«»"]/g, ' ').replace(/\s+/g, ' ')).indexOf(m[1]);
    r.adresse = phrase.replace(/[«»"]/g, ' ').replace(/\s+/g, ' ').slice(debut, debut + m[1].length).trim();
  }

  // Rythme
  if (l.prends(/\b(?:tous les jours|chaque jour)\b/)) r.rythme = { type: 'intervalle', n: 1 };
  else if ((m = l.prends(new RegExp(`\\b(?:toutes les (?:(${N}) )?semaines|chaque semaine)\\b`)))) r.rythme = { type: 'intervalle', n: 7 * (m[1] ? nb(m[1]) : 1) };
  else if ((m = l.prends(new RegExp(`\\b(?:(?:tous les|chaque|les) )((?:${JO})s?(?:(?:,| et)(?: les| le)? (?:${JO})s?)*)\\b`)))) r.jours = JOURS.map((j, i) => m[1].includes(j) ? i + 1 : 0).filter(Boolean);

  // Heures, puis date
  if ((m = l.prends(new RegExp(`\\b(?:de |entre )(?:${HEURE}) (?:a|et) (?:${HEURE})(?![a-z])`)))) { r.debut = lireHeure(m); r.fin = lireHeure([0, ...m.slice(6)]); }
  else if ((m = l.prends(new RegExp(`(?:\\b(?:a|vers|pour) )?\\b(?:${HEURE})(?![a-z])`)))) r.debut = lireHeure(m);
  r.date = lireDate(l, aujourdhui);

  // Genre
  const repas = l.voit(/\b(souper|repas|on mange|menu)\b/), tache = l.voit(/\b(tache|doit|doivent|faut|n'oublie)\b/);
  const rdv = l.voit(/\b(rendez-vous|rendez vous|rdv|dentiste|medecin|docteur|kine|orthodontiste|ophtalmo\w*|vaccin\w*)\b/);
  if (rdv) r.type = 'rdv';
  else if (repas) r.genre = 'repas';
  else if (tache || (r.rythme && !r.debut)) r.genre = 'tache';
  else r.type = l.voit(/\b(teletravail|bureau|home ?working)\b/) ? 'lieu' : l.voit(/\b(vacances|absente?|pas la|parti|partie)\b/) ? 'absence' : r.jours ? 'activite' : 'sortie';

  if (r.type === 'sortie' && l.prends(/\b(?:je |il |elle )?travaille\b/)) { r.type = 'activite'; r.titre = 'Travail'; }

  // Personnes
  const gens = [];
  while ((m = l.prends(new RegExp(`(?:\\b(?:pour|avec|et|c'est) )?\\b(${alt})\\b(?: (?:qui|a|va|est|sera|cuisine|prepare|doit|fait))*(?![a-z])`)))) gens.push(id(m[1]));
  if (l.prends(/(?:\bc'est moi qui (?:cuisine|prepare)\b|\bpour moi\b|\bje (?:cuisine|prepare|vais|suis|dois|serai|fais)\b|\bj'ai\b)/)) gens.push(moi);
  r.membres = [...new Set(gens.filter(Boolean))];

  l.prends(/^(?:tache|ajoute\w*|note\w*|n'oublie pas(?: de)?|il faut|au souper|pour le souper|(?:le )?souper|(?:le )?repas|on mange|menu)\b\s*:?/);
  let t = l.reste().replace(/\s+([,.])/g, '$1').replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '').replace(/,\s*,/g, ',').replace(/\s+(?:le|la|les|de|du|a|à|et|pour|c'est|chez|au)$/i, '').replace(/^(?:et|de|que|à|a)\s+/i, '').trim();
  if (r.type === 'rdv') t = t.replace(/^(?:un |le )?(?:rendez[- ]vous|rdv)\s*(?:(?:chez|avec) (?:le |la |l')?|médical)?/i, '').trim() || 'Rendez-vous';
  if (t) r.titre = t[0].toUpperCase() + t.slice(1);

  if (r.genre === 'repas') { r.date ||= aujourdhui; r.cuisinier = r.membres[0] || null; }
  else if (r.genre === 'tache') {
    if (r.jours?.length === 1 && !r.rythme) { let d = aujourdhui; while (jourSemaine(d) !== r.jours[0]) d = plus(d, 1); r.rythme = { type: 'intervalle', n: 7, debut: d }; }
    r.rythme = r.rythme ? { debut: r.date || aujourdhui, ...r.rythme } : { type: 'unique', date: r.date || aujourdhui };
    delete r.jours;
  } else {
    if (!r.membres.length) r.membres = [moi];
    if (!r.date && !r.jours) r.manque.push('la date');
    if (!r.debut && r.type !== 'lieu' && r.type !== 'absence') r.manque.push('l’heure');
    if (r.conducteur && !r.adresse) r.manque.push('l’adresse');
    if (r.conducteur && !r.trajet) r.manque.push('le temps de trajet');
  }
  if (!r.titre) r.manque.unshift('l’intitulé');
  return r;
}
