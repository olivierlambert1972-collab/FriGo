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

/* ---------- Une ou plusieurs tâches dans une phrase : quoi, qui, quels jours ---------- */
// « Ajoute une tâche : faire la vaisselle, à Ben les mercredis, à Ben et à Anna les samedis »
// La phrase est lue de gauche à droite : morceaux de texte, personnes, jours. Un nom et des jours voisins forment un groupe.
const DEBUT = new RegExp(`^(?:[\\s,.;:!?-]+|(?:bonjour|salut|ok|alors|voila|bon|euh|heu|donc|puis|ensuite|aussi|et|dis|claude|oui|stp|s'il te plait|par exemple|comme|${[
  '(?:est-ce que )?(?:tu (?:peux|pourrais|sais|dois)|peux-tu|pourrais-tu|on (?:peut|doit|devrait)|il (?:faut|faudrait|faudra)|je (?:voudrais|veux|dois|vais)|j\'aimerais|n\'oublie pas)(?: (?:que tu|que))?',
  '(?:m\'|me |nous )?(?:r?ajoute[rsz]?|cree[rsz]?|note[rsz]?|encode[rsz]?|mets|mettre|prevois|prevoir|planifie[rsz]?|programme[rsz]?)(?:-(?:moi|nous|la|le))?',
  '(?:une |la |des |les |cette |ma )?(?:(?:nouvelle|petite|autre)s? )?(?:tache|corvee)s?(?: (?:ponctuelle|unique|recurrente|supplementaire|en plus))?(?: a faire)?',
  '(?:qui |ce )?(?:serait|sera|est)|c\'est|c\'etait', 'qu(?:e |\')', '(?:doit|doivent|devra|devrait|va|vont)(?: aussi)?', 's\'occuper? de', 'de |d\''].join('|')})(?![a-z]))`);
const FIN = /(?:[\s,.;:!?-]+|\s(?:et|ou|puis|le|la|les|de|du|a|pour|par exemple|s'il te plait|stp|merci|aussi|c'est|doit|doivent|va|tu peux|ce sera|on met))$/;
const VERBE = /^(?!(?:hier|diner|souper|gouter|papier|premier|dernier|panier|escalier|quartier|evier|sentier|atelier|courrier|soir|loisir|noir|cuir|plaisir|decembre|septembre|octobre|novembre|chambre|arbre|autre|notre|votre|leur|centre|verre|terre|livre)\b)[a-z']*(?:er|ir|dre|tre|vre|ire|uire|oire|aire)\b/;
const OBJET = 'chercher|rechercher|conduire|reconduire|deposer|amener|emmener|ramener|accompagner|aider|reveiller|appeler|prevenir'; // « aller chercher Ben » : Ben n'est pas celui qui fait
const ATTRIBUE = /(?:^|[\s,])(?:(?:et|ou) )?(?:(?:tu|on) (?:peux|pourrais|peut|pourrait) |il faut |je (?:voudrais|veux) |a )?(?:(?:l'|la |le |les )(?:attribu|confi|donn|assign|mett|met)[a-z]*|(?:attribu|confi|assign)[a-z]*(?:-(?:la|le|les))?|(?:donn|met)[a-z]*-(?:la|le|les))(?: (?:aussi|plus tard|ensuite|moi-meme))?(?![a-z])/;

export function comprendreTaches(phrase, { membres, moi, aujourdhui }) {
  let brut = phrase.normalize('NFC').replace(/[«»"]/g, ' ').replace(/’/g, "'").replace(/\s+/g, ' ').trim();
  // Un prénom entier dicté pour un diminutif : même début, avec une majuscule.
  brut = brut.replace(/\p{Lu}[\p{L}]+/gu, w => { const s = plat(w); return membres.find(m => plat(m.nom) === s)?.nom || membres.find(m => m.nom.length > 2 && s.startsWith(plat(m.nom)) && !/^oliv(e|es|ier d)$/.test(s))?.nom || w; });
  brut = brut.replace(/\b(?:fait|font) (?=(?:la|le|les|l'|du|des|de) ?)/g, 'doit faire ');
  const t0 = plat(brut); if (t0.length !== brut.length) return null;
  const explicite = /\b(tache|corvee)s?\b/.test(t0);
  if (!explicite && /\b(rendez[- ]vous|rdv|souper|repas|menu|on mange|travaill\w*|teletravail|vacances|absente?)\b/.test(t0)) return null;

  const noms = membres.map(m => plat(m.nom)).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|') || '$^';
  const jour = `(?:${JO})s?`, suite = `${jour}(?:(?:\\s*,\\s*|,? et )(?:tous )?(?:les |le )?${jour})*`, liste = s => [...s.matchAll(new RegExp(JO, 'g'))].map(x => JOURS.indexOf(x[0]) + 1); // dans l'ordre de la phrase
  const prochain = n => { let d = aujourdhui; while (jourSemaine(d) !== n) d = plus(d, 1); return d; };
  const grands = membres.filter(m => m.planificateur).map(m => m.id), petits = membres.filter(m => !m.planificateur).map(m => m.id);
  const SORTES = [ // l'ordre compte : du plus précis au plus vague
    [new RegExp(`\\b(?:une fois sur deux|un ${jour} sur deux)\\b`), m => ({ n: 14, jours: liste(m[0]) })],
    [/\b(?:une seule fois|juste une fois|(?:tache )?ponctuelle(?:ment)?|exceptionnellement)\b/, () => ({ fois: true })],
    [/\b(?:tous les jours|chaque jour|quotidiennement)\b/, () => ({ n: 1 })],
    [new RegExp(`\\btous les (${N}) jours\\b`), m => ({ n: nb(m[1]) })],
    [new RegExp(`\\b(?:toutes les (?:(${N}) )?semaines|chaque semaine|une fois (?:par|la) semaine)\\b`), m => ({ n: 7 * (m[1] ? nb(m[1]) : 1) })],
    [new RegExp(`\\b(?:en semaine|(?:du |de )lundi (?:au|a) vendredi)\\b`), () => ({ jours: [1, 2, 3, 4, 5] })],
    [/\b(?:tous les |les |chaque |le )week-?\s?ends?\b/, () => ({ jours: [6, 7] })],
    [/\bce week-?\s?end\b/, () => ({ dates: [prochain(6)] })],
    [new RegExp(`\\b(?:tous les|chaque|les) ${suite}(?! \\d)`), m => ({ jours: liste(m[0]) })],
    [new RegExp(`\\ble ${suite}(?! (?:\\d|prochain|de la semaine|1er|premier))\\b`), m => ({ jours: liste(m[0]) })],
    [new RegExp(`\\b(?:a|vers|pour) (?:${HEURE})(?![a-z])`), m => ({ heure: lireHeure(m) })],
    [new RegExp(`\\b(?:(?:et|ou|a|pour|par|avec|c'est|chez|que) )*(?<!\\b(?:${OBJET}) )(?:${noms})\\b`), m => ({ qui: [membres[membres.findIndex(x => m[0].endsWith(plat(x.nom)))].id] })],
    [/(?:\b(?:(?:et|a|pour|par|avec|c'est) )+(?:moi|nous-memes)\b|\bje (?:dois|vais|m'occupe)\b(?= ))/, () => ({ qui: [moi] })],
    [/\b(?:(?:et|a|pour|par|avec|c'est) )*(?:les |mes |nos )(?:enfants|garcons|gars|gamins)\b/, () => ({ qui: petits })],
    [/\b(?:(?:et|a|pour|par|avec|c'est) )*les parents\b/, () => ({ qui: grands })],
    [/\b(?:(?:et|a|pour|par|avec) )*(?:tout le monde|toute la famille)\b/, () => ({ tous: true })],
    [/\bchacun(?: (?:la sienne|le sien|son tour))?\b/, m => (/tour/.test(m[0]) ? { tous: true } : { chacun: true })],
  ];
  const masque = ([...brut]), lu = []; // ce qui est reconnu est remplacé par une barre, pour ne garder que l'intitulé
  const efface = (i, n) => { for (let k = i; k < i + n; k++) masque[k] = k === i ? '|' : '\u0001'; };
  const courant = () => plat(masque.join(''));
  let a; while ((a = courant().match(ATTRIBUE))) efface(a.index, a[0].length);
  // D'abord l'entête (« ajoute-moi une tâche… »), pour que « moi » n'y soit pas pris pour une personne.
  const sansDebut = (i, fin) => { for (let m; i < fin && (m = courant().slice(i, fin).match(DEBUT)) && m[0].length; ) i += m[0].length; return i; };
  const d0 = sansDebut(0, masque.length); if (d0 && !/^je (dois|vais)/.test(t0)) { const garde = t0.slice(0, d0).match(/ponctuelle|unique/); for (let k = 0; k < d0; k++) masque[k] = '\u0001'; if (garde) lu.push({ i: 0, fois: true }); }
  for (const [re, f] of SORTES) { let m; while ((m = courant().match(re))) { lu.push({ i: m.index, lie: /^et /.test(m[0]), ...f(m) }); efface(m.index, m[0].length); } }
  for (;;) { // les dates, avec le lecteur existant
    const l = lecteur(courant().replace(/\u0001/g, '|')), avant = l.reste(), d = lireDate(l, aujourdhui); if (!d) break;
    const c = courant(), apres = l.reste(); let p = 0; while (p < apres.length && apres[p] === avant[p]) p++;
    // retrouver dans la phrase le morceau lu : même recherche, mot par mot
    const mot = new RegExp(`\\b(?:pour |a partir du |ce |le |du )?(?:(?:${JO}) )?(?:(?:\\d{1,2}|1er|premier) (?:${MO.join('|')})(?: \\d{4})?|apres[- ]demain|demain|aujourd'hui|ce soir|ce midi|cet apres[- ]midi|ce matin|dans (?:${N}) (?:jours?|semaines?)|(?:${JO})(?: prochain| de la semaine prochaine)?)\\b`), m = c.match(mot);
    if (!m) break; lu.push({ i: m.index, dates: [lireDate(lecteur(m[0]), aujourdhui) || d] }); efface(m.index, m[0].length);
  }

  // Les morceaux de texte qui restent
  const suiteLue = [...lu]; let i = 0; const c = courant();
  while (i < c.length) {
    if (c[i] === '|' || c[i] === '\u0001') { i++; continue; }
    let j = i; while (j < c.length && c[j] !== '|' && c[j] !== '\u0001') j++;
    const lien = /(?:^|\s)(chez|dans|avec|pour|sur|au|aux|à|du|de) /.test(brut.slice(i, j).match(/^\s*\S+ /)?.[0] || '');
    let k = lien && suiteLue.some(x => x.titre) ? i : sansDebut(i, j), texte = brut.slice(k, j).trim(), m; while ((m = plat(texte).match(FIN))) texte = texte.slice(0, m.index);
    // « faire la vaisselle et passer l'aspirateur » : deux tâches
    for (const bout of texte.split(/(?:\s*,\s*(?:et |puis )?|\s+(?:et|puis) )(?=(?:de |d')?[\p{L}']+)/u).reduce((r, x) => { const p = plat(x).replace(/^(?:de |d')/, ''); if (r.length && !VERBE.test(p)) r[r.length - 1] += (texte.includes(', ' + x) ? ', ' : ' et ') + x; else r.push(x.replace(/^(?:de |d')/i, '')); return r; }, [])) if (bout.length > 2) suiteLue.push({ i: k + Math.max(0, brut.slice(k, j).indexOf(bout)), titre: bout, lien });
    i = j;
  }
  suiteLue.sort((x, y) => x.i - y.i);

  // Une tâche commence à chaque nouvel intitulé (verbe à l'infinitif) ; le reste complète le précédent.
  const taches = []; let avant = [];
  const genreDe = x => x.qui ? 'qui' : x.jours || x.dates ? 'quand' : 'autre', premier = genreDe(suiteLue.find(x => x.qui || x.jours || x.dates) || {});
  const enTete = suiteLue.findIndex(x => x.titre) > suiteLue.findIndex(x => x.qui || x.jours || x.dates) && suiteLue.some(x => x.qui || x.jours || x.dates) && suiteLue.findIndex(x => x.qui || x.jours || x.dates) >= 0;
  for (const x of suiteLue) {
    if (x.titre) {
      if (!taches.length || VERBE.test(plat(x.titre))) { taches.push({ titre: x.titre, lu: avant }); avant = []; }
      else if (x.lien) taches.at(-1).titre += ' ' + x.titre;
    } else if (!taches.length || (enTete && genreDe(x) === premier && suiteLue.some(y => y.titre && y.i > x.i && VERBE.test(plat(y.titre))))) avant.push(x); else taches.at(-1).lu.push(x);
  }
  if (!taches.length || (!explicite && !VERBE.test(plat(taches[0].titre)))) return null;

  return taches.flatMap(t => {
    const fois = t.lu.some(x => x.fois), chacun = t.lu.some(x => x.chacun), heure = t.lu.find(x => x.heure)?.heure, titre = t.titre[0].toUpperCase() + t.titre.slice(1);
    // Regrouper les voisins du même genre, puis marier personnes et jours dans l'ordre de la phrase.
    const rangs = []; for (const x of t.lu) { const g = x.qui ? 'qui' : x.jours?.length || x.dates || x.n ? 'quand' : null; if (!g) continue; if (rangs.at(-1)?.g === g) rangs.at(-1).l.push(x); else rangs.push({ g, l: [x] }); }
    // « chez Ben le mercredi et le samedi chez Anna » : le deuxième jour va avec la deuxième personne.
    const mil = rangs.length === 3 && rangs[1].l.flatMap(x => x.jours ? x.jours.map(j => ({ jours: [j] })) : [x]);
    if (mil?.length === 2 && rangs[1].g === 'quand' && !rangs[2].l[0].lie) rangs.splice(1, 1, { g: rangs[1].g, l: [mil[0]] }, { g: rangs[1].g, l: [mil[1]] });
    const groupes = []; for (let k = 0; k < rangs.length; k += 2) { const p = [rangs[k], rangs[k + 1]].filter(Boolean); groupes.push({ qui: p.find(x => x.g === 'qui')?.l.flatMap(x => x.qui) || [], quand: p.find(x => x.g === 'quand')?.l || [] }); }
    if (!groupes.length) groupes.push({ qui: [], quand: [] });
    return groupes.flatMap(({ qui, quand }) => {
      const membresT = [...new Set(qui)], base = { genre: 'tache', titre, membres: membresT, mode: chacun ? 'chacun' : membresT.length ? 'fixe' : 'tour', report: false, ...(heure ? { heure } : {}) };
      const n = quand.find(x => x.n)?.n, jours = [...new Set(quand.flatMap(x => x.jours || []))].sort(), dates = quand.flatMap(x => x.dates || []);
      const r = [];
      if (jours.length) for (const j of jours) r.push({ ...base, rythme: fois ? { type: 'unique', date: prochain(j) } : { type: 'intervalle', n: n > 1 ? Math.max(7, n) : 7, debut: dates[0] && jourSemaine(dates[0]) === j ? dates[0] : prochain(j) } });
      else if (n && !fois) r.push({ ...base, report: n >= 7, rythme: { type: 'intervalle', n, debut: dates[0] || aujourdhui } });
      else if (dates.length) for (const d of dates) r.push({ ...base, report: true, rythme: { type: 'unique', date: d } });
      else if (membresT.length || chacun) r.push({ ...base, report: true, rythme: { type: 'unique', date: aujourdhui } });
      else r.push({ ...base, report: true, ponctuelle: true, rythme: { type: 'demande' } });
      return r;
    });
  });
}

/* ---------- Réponse de l'intelligence artificielle (fonction « comprendre ») ---------- */
// Rien n'est pris tel quel : chaque champ est vérifié, le reste est ignoré.
export function depuisIA(actions, { membres, moi, aujourdhui }) {
  const id = n => membres.find(m => plat(m.nom) === plat(String(n || '')))?.id, h = x => /^([01]\d|2[0-3]):[0-5]\d$/.test(x) ? x : undefined;
  const d = x => /^\d{4}-\d\d-\d\d$/.test(x) && !isNaN(Date.parse(x)) && new Date(x).toISOString().slice(0, 10) === x;
  return (Array.isArray(actions) ? actions : []).slice(0, 30).flatMap(a => {
    const titre = String(a.titre || '').trim().slice(0, 80); if (!titre) return [];
    const qui = [...new Set((a.membres || []).map(id).filter(Boolean))], dates = [...new Set((a.dates || []).filter(d))].sort(), jours = [...new Set((a.jours || []).filter(j => Number.isInteger(j) && j > 0 && j < 8))].sort(), sem = Number.isInteger(a.semaines) && a.semaines > 0 && a.semaines < 53 ? a.semaines : 1;
    const debut = h(a.debut), fin = h(a.fin), t = titre[0].toUpperCase() + titre.slice(1);
    if (a.genre === 'repas') return [{ genre: 'repas', titre: t, date: dates[0] || aujourdhui, cuisinier: qui[0] || null }];
    if (a.genre === 'evenement') {
      const type = ['rdv', 'sortie', 'activite', 'lieu', 'absence'].includes(a.type) ? a.type : 'activite', base = { genre: 'evenement', titre: t, type, membres: qui.length ? qui : [moi], debut, fin: fin > debut || !debut ? fin : undefined, ...(type === 'rdv' && id(a.conducteur) ? { conducteur: id(a.conducteur) } : {}) };
      if (jours.length) return [{ ...base, jours, depuis: dates[0] || aujourdhui }];
      return dates.length ? dates.map(date => ({ ...base, date })) : [{ ...base, manque: ['la date'] }];
    }
    const base = { genre: 'tache', titre: t, membres: qui, mode: a.chacun ? 'chacun' : qui.length ? 'fixe' : 'tour', report: false, ...(debut ? { heure: debut } : {}) };
    const premier = j => { let x = dates[0] || aujourdhui; while (jourSemaine(x) !== j) x = plus(x, 1); return x; };
    if (a.chaque_jour) return [{ ...base, rythme: { type: 'intervalle', n: 1, debut: dates[0] || aujourdhui } }];
    if (jours.length) return jours.map(j => ({ ...base, rythme: { type: 'intervalle', n: 7 * sem, debut: premier(j) } }));
    if (a.semaines > 0) return [{ ...base, report: true, rythme: { type: 'intervalle', n: 7 * sem, debut: dates[0] || aujourdhui } }];
    if (dates.length) return dates.map(date => ({ ...base, report: true, rythme: { type: 'unique', date } }));
    return [qui.length || a.chacun ? { ...base, report: true, rythme: { type: 'unique', date: aujourdhui } } : { ...base, report: true, ponctuelle: true, rythme: { type: 'demande' } }];
  });
}
