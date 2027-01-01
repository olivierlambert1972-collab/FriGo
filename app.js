import * as R from './regles.js';
import * as D from './donnees.js';
import { comprendre, comprendreTaches, depuisIA } from './dictee.js';
import { PUSH_CLE } from './config.js';
import { TRACES, icone } from './icones.js';

const { etat, membre } = D, $ = s => document.querySelector(s), feuille = $('#feuille');
const h = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const minutes = x => +x.slice(0, 2) * 60 + +x.slice(3, 5);
const auj = () => R.dateLocale(), nom = id => membre(id)?.nom || 'Quelqu’un', maj = s => s[0].toUpperCase() + s.slice(1);
const heure = x => x ? x.replace(/^0/, '').replace(':00', ' h').replace(':', ' h ') : '';
const heures = e => e.debut ? heure(e.debut) + (e.fin ? ` à ${heure(e.fin)}` : '') : e.fin ? `jusqu’à ${heure(e.fin)}` : '';
const TYPES = { rdv: 'Rendez-vous', sortie: 'Sortie', activite: 'Activité, école, travail', lieu: 'Lieu de la journée', absence: 'Absent de la maison' };

/* ---------- Ce que chacun affiche, gardé sur son téléphone ---------- */
const vue = { ecran: 'jour', jour: auj(), forme: 'semaine', qui: null, volets: ['taches', 'planning', 'repas'] };
try { const v = JSON.parse(localStorage.getItem('frigo-vue')); if (v) Object.assign(vue, { forme: v.forme, qui: v.qui, volets: v.volets }); } catch { /* première ouverture */ }
const garderVue = () => { try { localStorage.setItem('frigo-vue', JSON.stringify(vue)); } catch { /* tant pis */ } };
const choisis = () => { const q = etat.membres.filter(m => vue.qui?.includes(m.id)).map(m => m.id); return q.length ? q : etat.membres.map(m => m.id); };
const montre = v => vue.volets.includes(v);

const aimant = id => { const m = membre(id); return m ? `<span class="aimant" style="--c:${h(m.couleur)}" title="${h(m.nom)}">${h(m.nom.slice(0, 2))}</span>` : ''; };
const aimants = ids => `<span class="aimants">${ids.map(aimant).join('')}</span>`;
const bouton = (a, texte, plus = '') => `<button type="button" data-a="${a}" ${plus}>${texte}</button>`;
const IC = { jour: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>', planning: '<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 10h18M9 10v11M15 10v11"/>', soupers: '<path d="M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-3 1-4 5-4 9h4"/>', bilan: '<path d="M5 20v-7M12 20V5M19 20v-11"/>', plus: '<path d="M12 5v14M5 12h14"/>' };
const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${IC[n] || TRACES[n]}</svg>`;

/* ---------- Dessin ---------- */
function dessiner() {
  if (glisse?.image) return; // on redessine une fois la tâche lâchée
  document.body.classList.toggle('prepa', vue.ecran === 'preparer' && !!etat.moi);
  if (!etat.membres.length || !etat.moi) { $('#menu').hidden = true; return accueil(); }
  $('#menu').hidden = false;
  $('#menu').innerHTML = [['jour', 'Aujourd’hui'], ['planning', 'Planning'], ['plus', 'Ajouter'], ['soupers', 'Soupers'], ['bilan', 'Bilan']].map(([k, t]) => k === 'plus'
    ? `<button class="plus" data-a="dicter"><span>${ic(k)}</span>${t}</button>` : `<button data-a="ecran" data-v="${k}" ${vue.ecran === k ? 'aria-current="page"' : ''}>${ic(k)}${t}</button>`).join('');
  ({ jour: ecranJour, planning: ecranPlanning, soupers: ecranSoupers, bilan: ecranBilan, preparer: ecranPreparer, reglages: ecranReglages })[vue.ecran]();
}
function tete(titre, sous, { fleches = true, filtres = true, bande = '', fini = '' } = {}) {
  const q = choisis(), tous = q.length === etat.membres.length;
  $('#tete').innerHTML = `<div class="haut"><div><h1>${titre}</h1><small>${sous}</small></div><div class="outils">${fleches ? `<button class="rond" data-a="pas" data-v="-1" aria-label="Avant">‹</button><button class="rond" data-a="pas" data-v="1" aria-label="Après">›</button>` : ''}${fini || `<button class="rond" data-a="ecran" data-v="reglages" aria-label="Réglages">${ic('reglages')}</button>`}</div></div>${bande}
  ${filtres ? `<div class="filtres" role="group" aria-label="Personnes affichées">${etat.membres.map(m => `<button data-a="qui" data-v="${h(m.id)}" aria-pressed="${q.includes(m.id)}" aria-label="${h(m.nom)}" style="--c:${h(m.couleur)}"><span>${h(m.nom.slice(0, 2))}</span>${h(m.nom)}</button>`).join('')}<button data-a="tous" aria-pressed="${tous}" class="neutre"><span>${etat.membres.length}</span>Tous</button><button data-a="volets" class="neutre" aria-label="Choisir ce qui s’affiche"><span>${ic('voir')}</span>Afficher</button></div>` : ''}`;
}
const VOLETS = [['taches', 'Tâches'], ['planning', 'Planning'], ['repas', 'Repas']];
const feuilleVolets = () => ouvrir(`<div class="boite"><h2>Ce qui s’affiche</h2><div class="choix">${VOLETS.map(([k, t]) => `<button data-a="volet" data-v="${k}" aria-pressed="${montre(k)}">${t}</button>`).join('')}</div><p class="doux">Ce choix ne change que ton téléphone.</p>${bouton('fermer', 'Fermer', 'class="nu"')}</div>`);

// La semaine en haut de l'écran : un point par personne qui a quelque chose ce jour-là.
function bandeSemaine() {
  const lun = R.lundiDe(vue.jour), t = auj(), q = choisis();
  return `<div class="bande">${R.JOURS.map((j, i) => { const d = R.plus(lun, i), ev = R.evenementsDu(etat, d);
    return `<button data-a="jour" data-d="${d}" class="${d === t ? 'ici' : ''}" ${d === vue.jour ? 'aria-current="date"' : ''} aria-label="${R.dateLongue(d)}"><small>${j.slice(0, 3)}</small><b>${+d.slice(8)}</b><span>${q.filter(m => ev.some(e => R.concerne(e, m))).map(m => `<i style="background:${h(membre(m).couleur)}"></i>`).join('')}</span></button>`; }).join('')}</div>`;
}

const effectif = o => o.aRemplacer ? o.remplacant : o.membre;
const peutValider = o => D.jePlanifie() || effectif(o) === etat.moi;
let occ = []; // tâches affichées, retrouvées par leur numéro au moment du clic
// La capsule colorée : une couleur par personne, l'icône au milieu. « part » remplit ce qui est déjà passé.
function capsule(ids, icn, { haut = 46, part = null } = {}) {
  const c = ids.map(i => membre(i)?.couleur).filter(Boolean), l = c.length ? c : ['#777'];
  const fond = l.length === 1 ? l[0] : `linear-gradient(135deg,${l.map((x, i) => `${x} ${i * 100 / l.length}% ${(i + 1) * 100 / l.length}%`).join(',')})`;
  return `<span class="capsule ${part === null ? '' : 'encours'}" style="height:${haut}px;--f:${h(fond)};--p:${part === null ? 100 : Math.round(part * 100)}%">${ic(icn)}</span>`;
}
function ligneTache(o, retard) {
  const i = occ.push(o) - 1, qui = o.fait?.membre || effectif(o);
  return `<li class="${o.fait ? 'fait' : ''}" style="--c:${h(membre(qui)?.couleur || '#777')}">${capsule([qui], icone(o.tache.titre))}
  <button class="corps" data-a="tache" data-i="${i}"><small>${[o.tache.heure && !retard && heure(o.tache.heure), qui ? h(nom(qui)) : 'Personne de disponible', retard && `prévu ${R.dateLongue(o.date)}`].filter(Boolean).join(' · ')}</small><b>${h(o.tache.titre)}</b></button>
  <button class="case" role="checkbox" aria-checked="${!!o.fait}" aria-label="${h(o.tache.titre)}, c’est fait" data-a="cocher" data-i="${i}" ${peutValider(o) ? '' : 'disabled'}>${o.fait ? '✓' : ''}</button></li>`;
}
const gensDe = e => [...new Set([...e.membres, e.conducteur].filter(Boolean))];
const duree = n => n < 60 ? `${n} min` : `${Math.floor(n / 60)} h${n % 60 ? ' ' + String(n % 60).padStart(2, '0') : ''}`;
const ligneEvt = (e, o = {}) => `<li>${capsule(e.membres, icone(e.titre, e.type), o)}<button class="corps" data-a="evt" data-id="${h(e.id)}" data-d="${e.jour}"><small>${h([heures(e) + (e.debut && e.fin && minutes(e.fin) > minutes(e.debut) ? ` (${duree(minutes(e.fin) - minutes(e.debut))})` : ''), e.membres.map(nom).join(', ')].filter(Boolean).join(' · '))}</small><b>${h(e.titre)}</b>${e.conducteur || e.adresse ? `<small>${h([e.conducteur && `${nom(e.conducteur)} conduit`, e.adresse].filter(Boolean).join(', '))}</small>` : ''}</button></li>`;
const visibles = (e, q) => q.some(m => R.concerne(e, m));

function ecranJour() {
  const d = vue.jour, t = auj(), q = choisis(), dec = R.ecart(t, d);
  tete(dec === 0 ? 'Aujourd’hui' : dec === 1 ? 'Demain' : dec === -1 ? 'Hier' : maj(R.JOURS[R.jourSemaine(d) - 1]), `${R.dateLongue(d)} ${d.slice(0, 4)}`, { bande: bandeSemaine() });
  occ = []; const s = [], fil = [], maintenant = new Date().getHours() * 60 + new Date().getMinutes(), pose = (min, fin, html, libre = true) => fil.push({ min, fin, html, libre });
  const qs = R.liste(etat, 'question').filter(x => !x.repondu), miennes = qs.filter(x => x.pour === etat.moi).length;
  if (dec === 0 && qs.length && (miennes || D.jePlanifie())) s.push(`<div class="appel"><h2>${miennes ? `${h(nom(etat.moi))}, il manque ${miennes} info${miennes > 1 ? 's' : ''} de ta part` : 'Des infos manquent encore'}</h2><p>Horaires, soupers, poubelles : chacun complète ce qui le concerne.</p>${bouton('questions', 'Compléter')}</div>`);
  if (montre('taches')) {
    const du = R.repartir(etat, d, d, t).filter(o => !o.absent), remplacer = D.jePlanifie() && d >= t ? du.filter(o => o.aRemplacer && !o.fait) : [];
    for (const o of remplacer) { const i = occ.push(o) - 1; s.push(`<div class="alerte"><p><b>${h(o.tache.titre)}</b> : ${h(nom(o.membre))} est absent. ${o.remplacant ? `${h(nom(o.remplacant))} en a fait le moins.` : 'Personne n’est disponible.'}</p><div class="choix">${o.remplacant ? bouton('confirmer', `Confier à ${h(nom(o.remplacant))}`, `data-i="${i}"`) : ''}${bouton('tache', 'Choisir', `data-i="${i}"`)}</div></div>`); }
    const voir = o => q.includes(o.fait?.membre || effectif(o)) || (!effectif(o) && q.length === etat.membres.length);
    const retard = dec === 0 ? R.enRetard(etat, t).filter(voir) : [], l = du.filter(voir), dem = R.liste(etat, 'tache').filter(x => x.rythme.type === 'demande' && !R.tombeLe(etat, x, d));
    for (const o of l.filter(o => o.tache.heure)) pose(minutes(o.tache.heure), null, ligneTache(o));
    const sans = l.filter(o => !o.tache.heure), rien = !l.length && !retard.length;
    s.push(`<section><h2>À faire</h2>${retard.length + sans.length ? `<ul class="fil">${retard.map(o => ligneTache(o, true)).join('')}${sans.map(o => ligneTache(o)).join('')}</ul>` : `<p class="vide">${rien ? 'Rien à faire.' : 'Tout est dans la journée ci-dessous.'}</p>`}${dec === 0 && dem.length ? `<div class="choix">${dem.map(x => bouton('demander', `+ ${h(x.titre)}`, `data-id="${h(x.id)}"`)).join('')}</div>` : ''}</section>`);
  }
  let bulles = '';
  if (montre('planning')) {
    const ev = R.evenementsDu(etat, d).filter(e => visibles(e, q));
    bulles = ev.filter(e => !e.debut && !e.fin).map(e => `<button data-a="evt" data-id="${h(e.id)}" data-d="${e.jour}">${capsule(e.membres, icone(e.titre, e.type))}<b>${h(e.titre)}</b><small>${h(e.membres.map(nom).join(', '))}</small></button>`).join('');
    for (const e of ev.filter(e => e.debut || e.fin)) {
      const fin = e.fin ? minutes(e.fin) : null, de = e.debut ? minutes(e.debut) : Math.min(DEBUT_JOUR, fin), a = fin > de ? fin : de + 30, n = a - de;
      pose(de, a, ligneEvt(e, { haut: Math.round(Math.min(150, 46 + Math.max(0, n - 30) * .35)), part: dec === 0 && maintenant > de && maintenant < a ? (maintenant - de) / n : null }), !!e.debut);
    }
  }
  if (montre('repas')) pose(18 * 60 + 30, null, `${ligneRepas(d)}`, false);
  fil.sort((a, b) => a.min - b.min);
  let f = '', pris = null, dit = dec !== 0;
  for (const x of fil) {
    if (!dit && maintenant < x.min) { f += `<li class="maint" aria-label="Maintenant"><time>${heure(hm(maintenant))}</time><i></i></li>`; dit = true; }
    if (q.length === 1 && pris !== null && x.libre && x.min - pris >= 60) f += `<li class="libre"><span>${duree(x.min - pris)} de libre</span></li>`;
    f += x.html.replace(/<li class="/, `<li class="${dec < 0 || (dec === 0 && (x.fin ?? x.min + 60) < maintenant) ? 'passe ' : ''}`).replace(/<li(?! class)/, `<li class="${dec < 0 || (dec === 0 && (x.fin ?? x.min + 60) < maintenant) ? 'passe' : ''}"`);
    pris = Math.max(pris ?? 0, x.fin ?? x.min + 15);
  }
  if (!dit && fil.length) f += `<li class="maint" aria-label="Maintenant"><time>${heure(hm(maintenant))}</time><i></i></li>`;
  if (montre('planning') || montre('repas') || f) s.push(`<section><div class="tete"><h2>La journée</h2>${montre('planning') && d >= t ? bouton('lieu', 'Où je suis', 'class="nu"') : ''}</div>${bulles ? `<div class="bulles">${bulles}</div>` : ''}${f ? `<ul class="fil">${f}</ul>` : ''}${!bulles && !fil.some(x => x.libre) && montre('planning') ? '<p class="doux">Rien d’autre de prévu.</p>' : ''}</section>`);
  $('#page').innerHTML = s.join('') || '<p class="vide">Choisis ce qui s’affiche avec le bouton « Afficher ».</p>';
}
const DEBUT_JOUR = 8 * 60 + 15, hm = n => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

/* ---------- La grille de planning ---------- */
const pastille = (m, texte, a, cls = '') => `<button class="bloc ${cls}" style="--c:${h(membre(m)?.couleur || '#777')}" ${a}>${texte}</button>`;
function ecranPlanning() {
  const q = choisis(), t = auj(), forme = vue.forme;
  const bascule = `<div class="choix">${['semaine', 'mois'].map(f => `<button data-a="forme" data-v="${f}" aria-pressed="${forme === f}">${maj(f)}</button>`).join('')}${vue.jour !== t ? bouton('cejour', 'Aujourd’hui') : ''}${D.jePlanifie() ? bouton('preparer', 'Préparer la semaine', 'class="sombre"') : ''}</div>`;
  if (forme === 'mois') return ecranMois(q, t, bascule);
  const lun = R.lundiDe(vue.jour), dim = R.plus(lun, 6);
  tete('Planning', `du ${+lun.slice(8)} ${lun.slice(5, 7) === dim.slice(5, 7) ? '' : R.MOIS[+lun.slice(5, 7) - 1]} au ${+dim.slice(8)} ${R.MOIS[+dim.slice(5, 7) - 1]}`.replace(/ +/g, ' '));
  occ = []; const taches = montre('taches') ? R.repartir(etat, lun, dim, t) : [];
  if (q.length === 1) { $('#page').innerHTML = bascule + semaineSeul(q[0], lun, t, taches); return; }
  let g = `<div class="coin"></div>${q.map(m => `<div class="col">${aimant(m)}<span>${h(nom(m))}</span></div>`).join('')}`;
  for (let i = 0; i < 7; i++) {
    const d = R.plus(lun, i), ev = montre('planning') ? R.evenementsDu(etat, d) : [], r = R.repasDu(etat, d);
    g += `<button class="jour ${d === t ? 'ici' : ''}" data-a="ouvrir" data-d="${d}"><b>${+d.slice(8)}</b>${R.JOURS[i].slice(0, 3)}</button>`;
    g += q.map(m => `<div class="cel ${d === t ? 'ici' : ''}">${ev.filter(e => R.concerne(e, m)).map(e => pastille(m, `${ic(icone(e.titre, e.type))}${h(e.titre)}${e.conducteur === m && !e.membres.includes(m) ? ' (conduit)' : ''}${heures(e) ? `<small>${h(e.debut ? heure(e.debut) + (e.fin ? '-' + heure(e.fin) : '') : '→ ' + heure(e.fin))}</small>` : ''}`, `data-a="evt" data-id="${h(e.id)}" data-d="${d}"`, e.type === 'absence' ? 'loin' : '')).join('')}${taches.filter(o => o.date === d && !o.absent && (o.fait?.membre || effectif(o)) === m).map(o => pastille(m, ic(icone(o.tache.titre)) + (o.fait ? '✓ ' : '') + h(o.tache.titre), `data-a="tache" data-i="${occ.push(o) - 1}"`, 'tache' + (o.fait ? ' ok' : ''))).join('')}</div>`).join('');
    if (montre('repas')) g += `<button class="souper" data-a="repas" data-d="${d}">${r ? `Souper : ${h(r.nom)}${r.cuisinier ? `, ${h(nom(r.cuisinier))} cuisine` : ''}` : 'Souper à choisir'}</button>`;
  }
  $('#page').innerHTML = `${bascule}<div class="cadre"><div class="grille" style="--n:${q.length}">${g}</div></div>`;
}
// Une seule personne : sept colonnes d'heures, une capsule par chose prévue.
function semaineSeul(m, lun, t, taches) {
  const jours = Array.from({ length: 7 }, (_, i) => { const d = R.plus(lun, i); return { d, ev: montre('planning') ? R.evenementsDu(etat, d).filter(e => R.concerne(e, m)) : [], ta: taches.filter(o => o.date === d && !o.absent && (o.fait?.membre || effectif(o)) === m) }; });
  const bornes = e => { const f = e.fin ? minutes(e.fin) : null, a = e.debut ? minutes(e.debut) : Math.min(DEBUT_JOUR, f); return [a, f > a ? f : a + 45]; };
  const tous = jours.flatMap(j => j.ev.filter(e => e.debut || e.fin).map(bornes)).concat(jours.flatMap(j => j.ta.filter(o => o.tache.heure).map(o => [minutes(o.tache.heure), minutes(o.tache.heure) + 45])));
  const de = Math.floor(Math.min(8 * 60, ...tous.map(x => x[0])) / 60), a = Math.ceil(Math.max(20 * 60, ...tous.map(x => x[1])) / 60), H = 38, haut = (a - de) * H;
  const y = n => (n - de * 60) / 60 * H, c = h(membre(m).couleur);
  const tacheRonde = (o, style = '') => `<button class="capsule tache ${o.fait ? 'ok' : ''}" ${style} data-a="tache" data-i="${occ.push(o) - 1}" aria-label="${h(o.tache.titre)}${o.fait ? ', fait' : ''}">${ic(icone(o.tache.titre))}</button>`;
  const evt = (e, d, style = '') => `<button class="capsule" ${style} data-a="evt" data-id="${h(e.id)}" data-d="${d}" aria-label="${h([e.titre, heures(e)].filter(Boolean).join(', '))}">${ic(icone(e.titre, e.type))}</button>`;
  const entete = jours.map(({ d }, i) => `<button class="jours ${d === t ? 'ici' : ''}" data-a="ouvrir" data-d="${d}"><small>${R.JOURS[i].slice(0, 3)}</small><b>${+d.slice(8)}</b></button>`).join('');
  const sans = jours.map(({ d, ev, ta }) => `<div class="sansheure">${ev.filter(e => !e.debut && !e.fin).map(e => evt(e, d)).join('')}${ta.filter(o => !o.tache.heure).map(o => tacheRonde(o)).join('')}</div>`).join('');
  const cols = jours.map(({ d, ev, ta }) => `<div class="colonne" style="height:${haut}px">${ev.filter(e => e.debut || e.fin).map(e => { const [x, z] = bornes(e); return evt(e, d, `style="top:${y(x)}px;height:${Math.max(36, y(z) - y(x) - 2)}px"`); }).join('')}${ta.filter(o => o.tache.heure).map(o => tacheRonde(o, `style="top:${y(minutes(o.tache.heure))}px"`)).join('')}</div>`).join('');
  const reperes = Array.from({ length: Math.floor((a - de) / 2) + 1 }, (_, i) => `<span style="top:${i * 2 * H}px">${de + i * 2} h</span>`).join('');
  const mots = new Map(); for (const j of jours) { for (const e of j.ev) mots.set(icone(e.titre, e.type) + e.titre, [icone(e.titre, e.type), e.titre]); for (const o of j.ta) mots.set(icone(o.tache.titre) + o.tache.titre, [icone(o.tache.titre), o.tache.titre]); }
  return `<div class="seul" style="--c:${c};--f:${c}"><span></span>${entete}<span></span>${sans}<div class="reperes">${reperes}</div>${cols}</div>${mots.size ? `<div class="cles">${[...mots.values()].map(([i, x]) => `<span>${ic(i)}${h(x)}</span>`).join('')}</div>` : '<p class="vide">Rien de prévu cette semaine.</p>'}`;
}
function ecranMois(q, t, bascule) {
  const un = vue.jour.slice(0, 8) + '01', dep = R.lundiDe(un), mois = un.slice(0, 7);
  tete(maj(R.MOIS[+un.slice(5, 7) - 1]), un.slice(0, 4));
  let g = R.JOURS.map(j => `<span class="nomj">${j[0].toUpperCase()}</span>`).join(''), l = '';
  occ = []; const vus = new Set();
  for (let d = dep; d.slice(0, 7) <= mois; d = R.plus(d, 1)) {
    const dans = d.slice(0, 7) === mois, ev = montre('planning') && dans ? R.evenementsDu(etat, d).filter(e => visibles(e, q)) : [];
    const pts = q.filter(m => ev.some(e => R.concerne(e, m))).map(m => `<i style="--c:${h(membre(m).couleur)}" class="${ev.some(e => R.concerne(e, m) && !e.jours) ? 'plein' : ''}"></i>`).join('');
    g += `<button data-a="ouvrir" data-d="${d}" class="${dans ? '' : 'hors'} ${d === t ? 'ici' : ''}" aria-label="${R.dateLongue(d)}">${+d.slice(8)}<span>${pts}</span></button>`;
    const un1 = ev.filter(e => !e.jours && !vus.has(e.id)); un1.forEach(e => vus.add(e.id));
    const ta = montre('taches') && dans ? R.liste(etat, 'tache').filter(x => x.rythme.type !== 'demande' && x.rythme.n !== 1 && R.tombeLe(etat, x, d)) : [];
    const o = ta.length ? R.repartir(etat, d, d, t).filter(x => ta.some(y => y.id === x.tache.id) && !x.absent && q.includes(x.fait?.membre || effectif(x))) : [];
    if (un1.length + o.length) l += `<section><h3>${maj(R.dateLongue(d))}</h3><ul class="fil">${un1.map(e => ligneEvt(e)).join('')}${o.map(x => ligneTache(x)).join('')}</ul></section>`;
  }
  $('#page').innerHTML = `${bascule}<div class="mois">${g}</div><p class="doux">Rond plein : quelque chose de particulier. Rond vide : l’horaire habituel. Touche un jour pour le voir.</p>${l || '<p class="vide">Rien de particulier ce mois-ci.</p>'}`;
}

/* ---------- Préparer la semaine : glisser les tâches vers les personnes ---------- */
let enMain = null, glisse = null, pageTas = 0; // tâche choisie d'un toucher, et glissement en cours
function aPlacer(lun) {
  const t = auj(), jours = Array.from({ length: 7 }, (_, i) => R.plus(lun, i)).filter(d => d >= t);
  const confiees = new Set(R.liste(etat, 'affectation').map(a => a.id.split(':')[1]));
  return R.liste(etat, 'tache').filter(x => !x.arret && !(x.ponctuelle && confiees.has(x.id)) && x.mode !== 'chacun' && x.mode !== 'fixe').sort((x, y) => (x.ordre ?? 99) - (y.ordre ?? 99)).map(x => {
    const demande = x.rythme.type === 'demande', libres = jours.filter(d => !vivant(`affectation:${x.id}:${d}`) && !R.faitsDe(etat, x.id, d).length && (demande || R.tombeLe(etat, x, d)));
    return { tache: x, demande, libres };
  }).filter(x => x.libres.length);
}
function ecranPreparer() {
  if (!D.jePlanifie()) { vue.ecran = 'planning'; return dessiner(); }
  const lun = R.lundiDe(vue.jour), dim = R.plus(lun, 6), t = auj(), tas = aPlacer(lun), reste = tas.filter(x => !x.demande);
  if (enMain && !tas.some(x => x.tache.id === enMain)) enMain = null;
  const choisi = tas.find(x => x.tache.id === enMain);
  tete('Préparer', `du ${+lun.slice(8)} ${lun.slice(5, 7) === dim.slice(5, 7) ? '' : R.MOIS[+lun.slice(5, 7) - 1]} au ${+dim.slice(8)} ${R.MOIS[+dim.slice(5, 7) - 1]}`.replace(/ +/g, ' '), { filtres: false, fini: bouton('finprepa', 'Terminé', 'class="sombre"') });
  occ = []; const prevues = R.repartir(etat, lun, dim, t);
  let g = `<div class="coin"></div>${etat.membres.map(m => `<div class="col">${aimant(m.id)}<span>${h(m.nom)}</span></div>`).join('')}`;
  for (let i = 0; i < 7; i++) {
    const d = R.plus(lun, i), ev = R.evenementsDu(etat, d), passe = d < t;
    g += `<div class="jour ${d === t ? 'ici' : ''}"><b>${+d.slice(8)}</b>${R.JOURS[i].slice(0, 3)}</div>`;
    for (const m of etat.membres) {
      const loin = R.absent(etat, m.id, d), ok = choisi && !passe && !loin && choisi.libres.includes(d);
      const poses = prevues.filter(o => o.date === d && !o.absent && (o.fait ? o.fait.membre === m.id : o.membre === m.id && (o.choisi || o.tache.mode === 'chacun' || o.tache.mode === 'fixe')));
      g += `<div class="cel case-jour ${passe ? 'passe' : ''} ${loin ? 'absent' : ''} ${ok ? 'ok' : ''}" data-a="poser" data-d="${d}" data-m="${h(m.id)}" role="button" tabindex="${ok ? 0 : -1}" aria-label="${h(m.nom)}, ${R.dateLongue(d)}${loin ? ', absent' : ''}">
      <span class="contexte">${ev.filter(e => R.concerne(e, m.id)).sort((x, y) => !heures(x) - !heures(y)).map((e, n) => `<span title="${h(e.titre)}">${ic(icone(e.titre, e.type))}${!n && heures(e) ? h(e.fin && !e.conducteur ? '→ ' + heure(e.fin) : heure(e.debut)) : ''}</span>`).join('')}</span>
      <span class="jetons ${poses.length > 2 ? 'serre' : ''}">${poses.map(o => `<button class="jeton" style="--c:${h(m.couleur)}" ${o.choisi && !o.fait ? `data-a="retirer" data-id="${h(o.tache.id)}" data-d="${d}" aria-label="Retirer ${h(o.tache.titre)} de ${h(m.nom)}, ${R.dateLongue(d)}"` : `disabled aria-label="${h(o.tache.titre)}"`}>${o.fait ? '✓' : ic(icone(o.tache.titre))}</button>`).join('')}</span></div>`;
    }
  }
  const jeton = x => `<button class="piece" data-a="prendre" data-id="${h(x.tache.id)}" aria-pressed="${enMain === x.tache.id}">${ic(icone(x.tache.titre))}<b>${h(x.tache.titre)}</b>${x.demande ? '' : `<i aria-label="encore ${x.libres.length} à placer">${x.libres.length}</i>`}</button>`;
  // Le tas a toujours la même hauteur : rien ne bouge quand on prend une tâche. Au-delà d'une page, un bouton montre la suite.
  const parPage = innerHeight < 740 ? 4 : 6, pages = Math.max(1, Math.ceil(tas.length / parPage)); pageTas %= pages;
  $('#page').innerHTML = `<div class="cadre"><div class="grille prepare" style="--n:${etat.membres.length}">${g}</div></div>
  <div class="tas"><p>${choisi ? `Touche les cases pour <b>${h(choisi.tache.titre)}</b>, ou glisse-la.` : reste.length ? 'Glisse une tâche vers quelqu’un.' : tas.length || dim >= t ? '<b>Tout est réparti pour cette semaine.</b>' : 'Cette semaine est passée.'}</p>
  <div class="pieces" style="--r:${parPage / 2}">${tas.slice(pageTas * parPage, (pageTas + 1) * parPage).map(jeton).join('')}</div>
  <div class="choix">${reste.length ? bouton('completer', 'Répartir le reste') : ''}${bouton('nouvtache', '+ Tâche')}${bouton('dicter', 'Dicter')}${pages > 1 ? bouton('suitetas', `Suite ${pageTas + 1}/${pages}`) : ''}</div></div>`;
  document.body.style.setProperty('--tas', `${$('.tas').offsetHeight}px`);
}
// Renvoie vrai si la tâche a pu être confiée.
function poser(id, d, m) {
  const x = aPlacer(R.lundiDe(vue.jour)).find(y => y.tache.id === id); if (!x) return false;
  if (R.absent(etat, m, d)) { avis(`${nom(m)} est absent ${R.dateLongue(d)}.`); return false; }
  if (!x.libres.includes(d)) { avis(d < auj() ? 'Ce jour est passé.' : vivant(`affectation:${id}:${d}`) ? 'Déjà confiée à quelqu’un ce jour-là.' : `« ${x.tache.titre} » n’est pas prévue ${R.dateLongue(d)}.`); return false; }
  if (x.demande) D.ecrire('demande', `demande:${id}:${d}`, {});
  D.ecrire('affectation', `affectation:${id}:${d}`, { membre: m }); return true;
}
function retirer(id, d) {
  const a = [D.ecrire('affectation', `affectation:${id}:${d}`, {}, true)];
  if (elt(id)?.rythme.type === 'demande') a.push(D.ecrire('demande', `demande:${id}:${d}`, {}, true));
  avis('Retirée.', () => a.forEach(f => f()));
}
function completer() {
  const lun = R.lundiDe(vue.jour), t = auj(), faits = [];
  for (const o of R.repartir(etat, lun > t ? lun : t, R.plus(lun, 6), t)) { const m = effectif(o); if (o.fait || o.choisi || !m || o.tache.mode === 'chacun' || o.tache.mode === 'fixe') continue; faits.push(D.ecrire('affectation', `affectation:${o.tache.id}:${o.date}`, { membre: m })); }
  avis(faits.length ? 'Le reste est réparti équitablement.' : 'Personne n’est disponible pour le reste.', faits.length ? () => faits.forEach(f => f()) : undefined);
}
const vivant = id => { const i = etat.items.get(id); return i && !i.supprime ? i.data : null; };
const celluleSous = (x, y) => document.elementsFromPoint(x, y).map(e => e.closest?.('.case-jour')).find(Boolean);
document.addEventListener('pointerdown', ev => {
  const p = ev.target.closest('.piece'); if (!p || ev.button > 0 || glisse) return;
  glisse = { id: p.dataset.id, p, x: ev.clientX, y: ev.clientY, n: ev.pointerId, image: null, cible: null };
});
document.addEventListener('pointermove', ev => {
  const g = glisse; if (!g || ev.pointerId !== g.n) return;
  if (!g.image) {
    if (Math.hypot(ev.clientX - g.x, ev.clientY - g.y) < 8) return;
    g.image = g.p.cloneNode(true); g.image.className = 'piece volante'; g.image.removeAttribute('data-a'); g.image.insertAdjacentHTML('beforeend', '<em></em>'); document.body.append(g.image); document.body.classList.add('glisse');
    const x = aPlacer(R.lundiDe(vue.jour)).find(y => y.tache.id === g.id);
    for (const c of document.querySelectorAll('.case-jour')) c.classList.toggle('ok', !!x?.libres.includes(c.dataset.d) && !c.classList.contains('absent'));
  }
  g.image.style.transform = `translate(${Math.min(innerWidth - 103, Math.max(103, ev.clientX))}px,${ev.clientY}px) translate(-50%,-120%)`;
  const c = celluleSous(ev.clientX, ev.clientY); if (c !== g.cible) { g.cible?.classList.remove('vise'); c?.classList.add('vise'); g.cible = c; const ok = c?.classList.contains('ok'); g.image.classList.toggle('non', !!c && !ok); g.image.querySelector('em').textContent = c ? `${nom(c.dataset.m)}, ${R.JOURS[R.jourSemaine(c.dataset.d) - 1]}${ok ? '' : ' : pas possible'}` : ''; }
});
function lacher(ev, annule) {
  const g = glisse; if (!g || ev.pointerId !== g.n) return; glisse = null;
  if (!g.image) { if (!annule) { lacher.a = Date.now(); enMain = enMain === g.id ? null : g.id; dessiner(); } return; } // simple toucher
  g.image.remove(); document.body.classList.remove('glisse'); lacher.a = Date.now();
  const c = annule ? null : celluleSous(ev.clientX, ev.clientY);
  if (c) poser(g.id, c.dataset.d, c.dataset.m); dessiner();
}
document.addEventListener('touchmove', ev => { if (glisse) ev.preventDefault(); }, { passive: false }); // pas de défilement pendant le glissement
document.addEventListener('pointerup', ev => lacher(ev)); document.addEventListener('pointercancel', ev => lacher(ev, true));

/* ---------- Soupers ---------- */
function ligneRepas(d, court) {
  const r = R.repasDu(etat, d), n = R.aTable(etat, d).length;
  return `<li>${capsule([r?.cuisinier], 'repas')}<button class="corps" data-a="repas" data-d="${d}"><small>${court ? maj(R.dateLongue(d)) : 'Souper'} · ${n} à table</small><b>${r ? h(r.nom) : 'À choisir'}</b><small>${r?.cuisinier ? `${h(nom(r.cuisinier))} cuisine` : 'Qui cuisine ?'}</small></button></li>`;
}
const TEMPS = { tous: 'Toute l’année', froid: 'Temps froid', chaud: 'Temps chaud' };
function ecranSoupers() {
  const lun = R.lundiDe(vue.jour), plats = R.liste(etat, 'plat').sort((a, b) => a.nom.localeCompare(b.nom)), avis = R.liste(etat, 'avis');
  tete('Soupers', `semaine du ${R.dateLongue(lun).replace('lundi ', '')}`, { filtres: false });
  const peu = R.cuisinentTropPeu(etat, lun);
  $('#page').innerHTML = `${peu.map(m => `<p class="appel"><b>${h(m.nom)} ne cuisine pas encore cette semaine.</b></p>`).join('')}
  <section><h2>Le menu</h2><ul class="fil">${Array.from({ length: 7 }, (_, i) => ligneRepas(R.plus(lun, i), true)).join('')}</ul></section>
  <section><div class="tete"><h2>Nos soupers</h2>${bouton('plats', 'En ajouter')}</div>${plats.length ? `<ul>${plats.map(p => { const a = avis.filter(x => x.plat === p.id), mien = a.find(x => x.membre === etat.moi)?.v, oui = a.filter(x => x.v > 0), non = a.filter(x => x.v < 0);
    return `<li style="flex-wrap:wrap"><button class="corps" data-a="plat" data-id="${h(p.id)}"><b>${h(p.nom)}</b><small>${h([TEMPS[p.temps || 'tous'], oui.length && `${oui.map(x => nom(x.membre)).join(', ')} aime${oui.length > 1 ? 'nt' : ''}`, non.length && `pas trop : ${non.map(x => nom(x.membre)).join(', ')}`].filter(Boolean).join(' · '))}</small></button><span class="choix">${[[1, 'J’aime'], [-1, 'Pas trop']].map(([v, t]) => `<button data-a="avis" data-id="${h(p.id)}" data-v="${v}" aria-pressed="${mien === v}">${t}</button>`).join('')}</span></li>`; }).join('')}</ul>` : '<p class="vide">Ajoute les soupers que vous faites d’habitude.</p>'}</section>`;
}

/* ---------- Bilan ---------- */
function ecranBilan() {
  const t = auj();
  tete('Bilan', `depuis le 1er janvier ${t.slice(0, 4)}`, { fleches: false, filtres: false });
  const parTitre = new Map(); // la même tâche confiée le mercredi et le samedi ne fait qu'une ligne
  for (const b of R.bilan(etat, t)) { const k = b.perso + b.tache.titre.toLowerCase(), a = parTitre.get(k); if (!a) { parTitre.set(k, b); continue; } a.prevues += b.prevues; for (const l of b.lignes) { const x = a.lignes.find(y => y.membre === l.membre); if (x) x.faites += l.faites; else a.lignes.push(l); } }
  $('#page').innerHTML = [...parTitre.values()].filter(b => b.perso ? b.prevues : true).map(b => { const max = Math.max(1, b.perso ? b.prevues : 0, ...b.lignes.map(l => l.faites));
    return `<section><h2>${h(b.tache.titre)}</h2><div class="barres">${b.lignes.map(l => `<div class="barre"><span>${h(nom(l.membre))}</span><span><i style="width:${l.faites / max * 100}%;background:${h(membre(l.membre).couleur)}"></i></span><span>${b.perso ? `${l.faites} sur ${b.prevues}` : l.faites}</span></div>`).join('')}</div></section>`; }).join('') || '<p class="vide">Le bilan se remplit quand vous validez des tâches.</p>';
}

/* ---------- Réglages ---------- */
const rythmeTexte = r => r.type === 'demande' ? 'à la demande' : r.type === 'unique' ? R.dateLongue(r.date) : r.n === 1 ? 'chaque jour' : r.n % 7 === 0 ? `${r.n === 7 ? 'chaque semaine' : `toutes les ${r.n / 7} semaines`}, le ${R.JOURS[R.jourSemaine(r.debut) - 1]}` : `tous les ${r.n} jours`;
function ecranReglages() {
  const p = R.preferences(etat, etat.moi), chef = D.jePlanifie(), t = auj();
  tete('Réglages', h(nom(etat.moi)), { fleches: false, filtres: false });
  const fixes = R.liste(etat, 'evenement').filter(e => e.jours).sort((a, b) => a.jours[0] - b.jours[0]);
  $('#page').innerHTML = `${D.enLigne ? '' : `<div class="appel"><h2>Version d’essai</h2><p>Tout reste sur cet appareil, rien n’est partagé. Choisis qui tu es pour voir l’application avec ses yeux.</p><div class="choix">${etat.membres.map(m => bouton('jouer', h(m.nom), `data-v="${h(m.id)}" ${m.id === etat.moi ? 'style="outline:3px solid #fff"' : ''}`)).join('')}</div></div>`}
  <section><div class="tete"><h2>Infos à compléter</h2>${bouton('questions', 'Voir la liste')}</div></section>
  <section><h2>Mes rappels</h2><form id="prefs" class="barres"><div class="deux"><label>Le matin<input type="time" name="matin" value="${h(p.matin)}" required></label><label>Le soir<input type="time" name="soir" value="${h(p.soir)}" required></label></div>
  <label>Un jour de cours, après la fin des cours<select name="apresCours">${[0, 30, 60, 90, 120].map(x => `<option value="${x}" ${x === +p.apresCours ? 'selected' : ''}>${x ? `${x} minutes` : 'tout de suite'}</option>`).join('')}</select></label><button class="fort">Enregistrer</button></form>
  ${PUSH_CLE && D.enLigne ? bouton('notifier', 'Autoriser les rappels sur ce téléphone') : '<p class="doux">Les rappels arriveront sur les téléphones une fois l’application en ligne.</p>'}</section>
  <section><div class="tete"><h2>Tâches</h2>${chef ? bouton('nouvtache', 'Ajouter') : ''}</div><ul>${R.liste(etat, 'tache').filter(x => !x.arret && !(x.rythme.type === 'unique' && x.rythme.date < t)).sort((a, b) => (a.ordre ?? 99) - (b.ordre ?? 99)).map(x => `<li><button class="corps" data-a="modtache" data-id="${h(x.id)}" ${chef ? '' : 'disabled'}><b>${h(x.titre)}</b><small>${h(rythmeTexte(x.rythme))}</small></button></li>`).join('')}</ul></section>
  <section><div class="tete"><h2>Horaires fixes</h2>${bouton('horaire', 'Ajouter')}</div><ul>${fixes.map(e => `<li><button class="corps" data-a="evt" data-id="${h(e.id)}"><b>${h(e.titre)}</b><small>${h([e.jours.map(j => R.JOURS[j - 1].slice(0, 3)).join(', '), heures(e)].filter(Boolean).join(' · '))}</small></button>${aimants(e.membres)}</li>`).join('')}</ul></section>
  <section><div class="tete"><h2>Famille</h2>${chef ? bouton('nouvmembre', 'Ajouter') : ''}</div><ul>${etat.membres.map(m => `<li>${aimant(m.id)}<button class="corps" data-a="modmembre" data-id="${h(m.id)}" ${chef ? '' : 'disabled'}><b>${h(m.nom)}</b><small>${m.planificateur ? 'Planifie et valide pour tous' : 'Valide ses tâches'}${D.enLigne && !m.compte ? ', pas encore connecté' : ''}</small></button></li>`).join('')}</ul>${D.enLigne && chef ? `<p>Code pour rejoindre la famille : <b style="user-select:all">${h(etat.code)}</b></p>` : ''}</section>
  ${D.enLigne ? bouton('sortir', 'Me déconnecter', 'class="danger"') : bouton('effacer', 'Effacer l’essai et recommencer', 'class="danger"')}`;
}

/* ---------- Feuilles et formulaires ---------- */
let valider = null;
function ouvrir(html, surValide) { feuille.innerHTML = html; valider = surValide; if (!feuille.open) feuille.showModal(); feuille.scrollTop = 0; }
const fermer = () => { if (feuille.open) feuille.close(); };
function avis(texte, annuler) { const a = $('#avis'); a.textContent = texte; if (annuler) { const b = document.createElement('button'); b.textContent = 'Annuler'; b.onclick = () => { annuler(); a.textContent = ''; }; a.append(b); } clearTimeout(avis.t); avis.t = setTimeout(() => { a.textContent = ''; }, 5000); }
const champ = (t, n, v = '', plus = '') => `<label>${t}<input name="${n}" value="${h(v)}" ${plus}></label>`;
const select = (t, n, o, v) => `<label>${t}<select name="${n}">${o.map(([k, x]) => `<option value="${h(k)}" ${String(k) === String(v ?? '') ? 'selected' : ''}>${h(x)}</option>`).join('')}</select></label>`;
const coches = (t, n, o, v = []) => `<fieldset><legend>${t}</legend><div class="choix">${o.map(([k, x]) => `<label class="coche"><input type="checkbox" name="${n}" value="${h(k)}" ${v.map(String).includes(String(k)) ? 'checked' : ''}>${h(x)}</label>`).join('')}</div></fieldset>`;
const gens = () => etat.membres.map(m => [m.id, m.nom]);
const pied = (suppr, texte = 'Enregistrer') => `<p class="erreur"></p><button class="fort">${texte}</button><div class="tete">${suppr ? bouton('supprimer', 'Supprimer', 'class="nu danger"') : '<span></span>'}${bouton('fermer', 'Fermer', 'class="nu"')}</div>`;
const erreur = t => { const e = feuille.querySelector('.erreur'); if (e) { e.textContent = t; e.scrollIntoView({ block: 'nearest' }); } return false; };
let suppr = null;

// Petit calendrier pour choisir plusieurs dates, par exemple les jours de travail du mois.
const dates = { mois: null, choix: new Set() };
function calendrier() {
  const un = dates.mois + '-01', vides = R.jourSemaine(un) - 1; let g = R.JOURS.map(j => `<small>${j[0].toUpperCase()}</small>`).join('') + '<span></span>'.repeat(vides);
  for (let d = un; d.slice(0, 7) === dates.mois; d = R.plus(d, 1)) g += `<button type="button" data-a="date" data-d="${d}" aria-pressed="${dates.choix.has(d)}" aria-label="${R.dateLongue(d)}">${+d.slice(8)}</button>`;
  return `<div class="tete">${bouton('moisd', '‹', 'data-v="-1" aria-label="Mois précédent"')}<b>${maj(R.MOIS[+un.slice(5, 7) - 1])} ${un.slice(0, 4)}</b>${bouton('moisd', '›', 'data-v="1" aria-label="Mois suivant"')}</div><div class="calendrier">${g}</div>`;
}

function feuilleEvt(e = {}, { manque = [], jour, question } = {}) {
  const fixe = !!e.jours, ancien = e.id ? etat.items.get(e.id) : null;
  dates.choix = new Set(); dates.mois = (e.date || auj()).slice(0, 7);
  const rep = question ? 'dates' : fixe ? 'semaine' : 'une';
  ouvrir(`<form id="fevt"><h2>${ancien ? 'Modifier' : question ? h(question.texte) : 'Ajouter au planning'}</h2>${manque.length ? `<p class="appel">Il me manque ${h(manque.join(', ').replace(/, ([^,]*)$/, ' et $1'))}.</p>` : ''}
  ${ancien && fixe && jour ? `<div class="barres"><h3>Seulement ${R.dateLongue(jour)}</h3><label>Finit à<input type="time" id="finjour" value="${h(R.evenementLe(etat, e, jour)?.fin || '')}"></label><div class="choix">${bouton('finjour', 'Changer l’heure ce jour-là', `data-d="${jour}"`)}${bouton('pasjour', 'Pas ce jour-là', `data-d="${jour}"`)}</div></div><h3>Toutes les semaines</h3>` : ''}
  ${champ('Quoi', 'titre', e.titre, 'required maxlength="80" autocomplete="off"')}${select('Type', 'type', Object.entries(TYPES), e.type || 'sortie')}
  ${coches('Pour qui', 'membres', gens(), e.membres || [etat.moi])}
  ${ancien ? `<input type="hidden" name="rep" value="${rep}">` : select('Quand', 'rep', [['une', 'Une date'], ['dates', 'Plusieurs dates'], ['semaine', 'Chaque semaine']], rep)}
  <div data-si="une" class="deux">${champ('Date', 'date', e.date || (manque.includes('la date') ? '' : vue.jour), 'type="date"')}${champ('Jusqu’au, si plusieurs jours', 'dateFin', e.dateFin, 'type="date"')}</div>
  <div data-si="dates" id="cal">${calendrier()}</div>
  <div data-si="semaine">${coches('Jours', 'jours', R.JOURS.map((j, i) => [i + 1, j.slice(0, 3)]), e.jours)}<label class="coche"><input type="checkbox" name="cours" ${e.cours ? 'checked' : ''}>Ce sont des cours : rappeler les tâches après</label></div>
  <div class="deux">${champ('De', 'debut', e.debut, 'type="time"')}${champ('À', 'fin', e.fin, 'type="time"')}</div>
  <div data-type="rdv">${select('Qui conduit', 'conducteur', [['', 'Personne'], ...gens()], e.conducteur)}<div class="deux" style="margin-top:14px">${champ('Trajet aller, en minutes', 'trajet', e.trajet, 'type="number" min="0" max="600" inputmode="numeric"')}${champ('Adresse', 'adresse', e.adresse, 'maxlength="160"')}</div></div>
  <p id="conflit" class="alerte" hidden></p>${pied(ancien)}</form>`, f => {
    const v = lireEvt(f); if (!v.membres.length) return erreur('Choisis au moins une personne.');
    if (v.fin && v.debut && v.fin <= v.debut) return erreur('L’heure de fin doit suivre l’heure de début.');
    const rep = f.get('rep');
    if (rep === 'dates') { if (!dates.choix.size) return erreur('Touche les jours concernés dans le calendrier.'); for (const d of dates.choix) D.ecrire('evenement', D.nouvelId(), { ...v, date: d, jours: undefined, dateFin: undefined }); }
    else { if (rep === 'semaine' && !v.jours.length) return erreur('Choisis au moins un jour.'); if (rep === 'une' && !v.date) return erreur('Choisis une date.'); if (rep === 'une' && v.dateFin && v.dateFin < v.date) return erreur('La date de fin est avant le début.'); D.ecrire('evenement', e.id || D.nouvelId(), v); }
    if (question) repondre(question); avis('C’est noté.');
  });
  suppr = () => D.ecrire('evenement', e.id, e, true); majEvt(e.id);
}
function lireEvt(f) {
  const rep = f.get('rep'), v = { titre: f.get('titre').trim(), type: f.get('type'), membres: f.getAll('membres'), debut: f.get('debut') || undefined, fin: f.get('fin') || undefined };
  if (rep === 'semaine') { v.jours = f.getAll('jours').map(Number); if (f.get('cours')) v.cours = true; } else { v.date = f.get('date'); if (f.get('dateFin')) v.dateFin = f.get('dateFin'); }
  if (v.type === 'rdv') { v.conducteur = f.get('conducteur') || undefined; v.trajet = +f.get('trajet') || undefined; v.adresse = f.get('adresse').trim() || undefined; }
  return v;
}
function majEvt(id) {
  const fe = $('#fevt'); if (!fe) return; const f = new FormData(fe), rep = f.get('rep');
  fe.dataset.edite ||= id || 'x';
  fe.querySelectorAll('[data-si]').forEach(x => { x.hidden = x.dataset.si !== rep; }); fe.querySelectorAll('[data-type]').forEach(x => { x.hidden = x.dataset.type !== f.get('type'); });
  const v = lireEvt(f), c = rep === 'une' && v.date ? R.conflits(etat, { ...v, id: fe.dataset.edite }, v.date) : [], p = $('#conflit');
  p.hidden = !c.length; p.textContent = c.map(x => `${nom(x.membre)} a déjà « ${x.evenement.titre} » ce jour-là${heures(x.evenement) ? ` (${heures(x.evenement)})` : ''}${x.certain ? ', en même temps' : ''}.`).join(' ');
}

const RYTHMES = [['1', 'Chaque jour'], ['7', 'Chaque semaine'], ['14', 'Toutes les 2 semaines'], ['21', 'Toutes les 3 semaines'], ['28', 'Toutes les 4 semaines'], ['unique', 'Une seule fois'], ['demande', 'À la demande']];
function feuilleTache(t = {}) {
  if (!D.jePlanifie()) return avis('Seuls les planificateurs créent des tâches.');
  const r = t.rythme || {}, ancien = !!t.id, val = r.type === 'unique' || r.type === 'demande' ? r.type : String(r.n || 'unique'), opts = RYTHMES.some(x => x[0] === val) ? RYTHMES : [...RYTHMES, [val, `Tous les ${val} jours`]];
  ouvrir(`<form id="ftache"><h2>${ancien ? 'Modifier la tâche' : 'Nouvelle tâche'}</h2>${champ('Quoi', 'titre', t.titre, 'required maxlength="80" autocomplete="off"')}
  ${select('Comment', 'mode', [['tour', 'À tour de rôle, équitablement'], ['fixe', 'Toujours les mêmes personnes'], ['chacun', 'Chacun la sienne (sa chambre, son lit)']], t.mode || (t.membres?.length ? 'fixe' : 'tour'))}
  ${coches('Qui (rien de coché : tout le monde)', 'membres', gens(), t.membres)}${select('Rythme', 'rythme', opts, val)}
  <div class="deux">${champ('À partir du', 'debut', r.debut || r.date || vue.jour, 'type="date" required')}${champ('Heure du rappel', 'heure', t.heure, 'type="time"')}</div>
  <p class="doux">Sans heure, le rappel arrive le matin, ou après les cours.</p><label class="coche"><input type="checkbox" name="report" ${t.report ? 'checked' : ''}>Reste à faire les jours suivants si elle est oubliée</label>${pied(ancien)}</form>`, f => {
    const y = f.get('rythme'), d = f.get('debut');
    D.ecrire('tache', t.id || D.nouvelId(), { titre: f.get('titre').trim(), mode: f.get('mode'), membres: f.getAll('membres'), ordre: t.ordre ?? 50, heure: f.get('heure') || undefined, report: !!f.get('report'), ponctuelle: (t.ponctuelle && y === 'demande') || undefined, rythme: y === 'unique' ? { type: y, date: d } : y === 'demande' ? { type: y } : { type: 'intervalle', n: +y, debut: d } }); avis('C’est noté.');
  });
  suppr = () => D.ecrire('tache', t.id, { ...t, arret: auj() }); // on garde l'historique du bilan
}
function feuilleOcc(o) {
  const chef = D.jePlanifie(), fini = o.fait;
  ouvrir(`<div class="boite"><h2>${h(o.tache.titre)}</h2><p>${maj(R.dateLongue(o.date))}. ${fini ? `Fait par ${h(nom(fini.membre))}.` : effectif(o) ? `C’est au tour de ${h(nom(effectif(o)))}.` : 'Personne n’est disponible.'}</p>
  ${chef && o.date <= auj() && o.tache.mode !== 'chacun' ? `<h3>Qui l’a fait ?</h3><div class="choix">${etat.membres.map(m => `<button data-a="faitpar" data-v="${h(m.id)}" aria-pressed="${fini?.membre === m.id}">${h(m.nom)}</button>`).join('')}</div>` : ''}
  ${chef && !fini && o.tache.mode === 'tour' && o.date >= auj() ? `<h3>La confier à</h3><div class="choix">${etat.membres.map(m => `<button data-a="confier" data-v="${h(m.id)}" aria-pressed="${effectif(o) === m.id}">${h(m.nom)}</button>`).join('')}</div>` : ''}
  <div class="tete">${chef ? bouton('modtache', 'Modifier la tâche', `data-id="${h(o.tache.id)}" class="nu"`) : '<span></span>'}${bouton('fermer', 'Fermer', 'class="nu"')}</div></div>`);
  feuilleOcc.o = o;
}
function valide(o, qui) { const annule = []; if (o.fait) annule.push(D.ecrire('fait', o.fait.id, { tache: o.tache.id, date: o.date, membre: o.fait.membre }, true)); if (qui) annule.push(D.ecrire('fait', `fait:${o.tache.id}:${o.date}:${qui}`, { tache: o.tache.id, date: o.date, membre: qui, le: auj(), par: etat.moi })); avis(qui ? `Bravo ${nom(qui)}.` : 'Remis à faire.', () => annule.reverse().forEach(f => f())); }

function feuilleRepas(d, r = R.repasDu(etat, d) || {}) {
  const plats = R.liste(etat, 'plat').sort((a, b) => a.nom.localeCompare(b.nom)), avisDe = id => R.liste(etat, 'avis').filter(a => a.plat === id).reduce((s, a) => s + a.v, 0);
  ouvrir(`<form id="frepas"><h2>Souper</h2>${champ('Jour', 'date', d, 'type="date" required')}${champ('Au menu', 'nom', r.nom, 'required maxlength="80" list="lplats" autocomplete="off"')}<datalist id="lplats">${plats.map(p => `<option value="${h(p.nom)}">`).join('')}</datalist>
  <div class="choix">${[...plats].sort((a, b) => avisDe(b.id) - avisDe(a.id)).slice(0, 12).map(p => bouton('mettre', h(p.nom), `data-v="${h(p.nom)}"`)).join('')}</div>${select('Qui cuisine', 'cuisinier', [['', 'À voir'], ...gens()], r.cuisinier)}${pied(!!r.id)}</form>`, f => {
    const n = f.get('nom').trim(), j = f.get('date'); D.ecrire('repas', `repas:${j}`, { nom: n, cuisinier: f.get('cuisinier') || null });
    if (!plats.some(p => p.nom.toLowerCase() === n.toLowerCase())) D.ecrire('plat', D.nouvelId(), { nom: n, temps: 'tous', cuisiniers: [f.get('cuisinier')].filter(Boolean) }); avis('C’est au menu.');
  });
  suppr = () => D.ecrire('repas', r.id, r, true);
}
function feuillePlat(p) {
  ouvrir(`<form><h2>${h(p.nom)}</h2>${champ('Nom', 'nom', p.nom, 'required maxlength="80"')}${select('Plutôt par', 'temps', Object.entries(TEMPS), p.temps || 'tous')}${coches('Qui sait le préparer', 'cuisiniers', gens(), p.cuisiniers)}${pied(true)}</form>`, f => { D.ecrire('plat', p.id, { nom: f.get('nom').trim(), temps: f.get('temps'), cuisiniers: f.getAll('cuisiniers') }); });
  suppr = () => D.ecrire('plat', p.id, p, true);
}
function feuillePlats(question) {
  ouvrir(`<form><h2>${question ? h(question.texte) : 'Ajouter des soupers'}</h2><label>Écris-les ou dicte-les à la suite, séparés par une virgule ou par « puis »<textarea name="liste" required placeholder="spaghetti, poulet compote, puis soupe"></textarea></label><label class="coche"><input type="checkbox" name="moi" ${question ? 'checked' : ''}>Je sais les préparer</label>${pied(false, 'Ajouter')}</form>`, f => {
    const noms = f.get('liste').split(/[,;\n]|\b(?:et )?(?:puis|ensuite)\b/i).map(x => x.replace(/^\s*(?:et |aussi |des |du |de la )|[.\s]+$/gi, '').trim()).filter(x => x.length > 1), moi = f.get('moi') ? [question?.pour || etat.moi] : []; let n = 0;
    for (const x of noms) { const p = R.liste(etat, 'plat').find(p => p.nom.toLowerCase() === x.toLowerCase()); if (p) { if (moi.length) D.ecrire('plat', p.id, { nom: p.nom, temps: p.temps, cuisiniers: [...new Set([...(p.cuisiniers || []), ...moi])] }); } else { D.ecrire('plat', D.nouvelId(), { nom: maj(x).slice(0, 80), temps: 'tous', cuisiniers: moi }); n++; } }
    if (question) repondre(question); avis(`${n} souper${n > 1 ? 's' : ''} ajouté${n > 1 ? 's' : ''}.`);
  });
}
// Un horaire fixe, jour par jour : l'école finit rarement à la même heure tous les jours.
function feuilleHoraire(question) {
  const qui = question?.pour || etat.moi, titre = question?.titre || '', deja = R.liste(etat, 'evenement').filter(e => e.jours && e.titre === titre && e.membres.length === 1 && e.membres[0] === qui);
  ouvrir(`<form><h2>${question ? h(question.texte) : 'Horaire de la semaine'}</h2>${champ('Quoi', 'titre', titre, 'required maxlength="80"')}${select('Pour qui', 'membre', gens(), qui)}<div class="barres">${R.JOURS.map((j, i) => { const e = deja.find(x => x.jours.includes(i + 1)); return `<div class="ligneh"><label class="coche"><input type="checkbox" name="j${i + 1}" ${e ? 'checked' : ''}>${maj(j)}</label><input type="time" name="d${i + 1}" value="${h(e?.debut || '')}" aria-label="${j}, début"><input type="time" name="f${i + 1}" value="${h(e?.fin || '')}" aria-label="${j}, fin"></div>`; }).join('')}</div>
  <label class="coche"><input type="checkbox" name="cours" ${deja.some(e => e.cours) ? 'checked' : ''}>Ce sont des cours : rappeler les tâches après</label>${pied(false)}</form>`, f => {
    const m = f.get('membre'), t = f.get('titre').trim(), js = R.JOURS.map((_, i) => i + 1).filter(i => f.get('j' + i));
    if (!js.length) return erreur('Coche au moins un jour.'); if (js.some(i => f.get('d' + i) && f.get('f' + i) && f.get('f' + i) <= f.get('d' + i))) return erreur('Une heure de fin est avant le début.');
    R.liste(etat, 'evenement').filter(e => e.jours && e.titre === t && e.membres.length === 1 && e.membres[0] === m).forEach(e => D.ecrire('evenement', e.id, e, true));
    const groupes = {}; for (const i of js) (groupes[f.get('d' + i) + '|' + f.get('f' + i)] ||= []).push(i);
    for (const [k, jours] of Object.entries(groupes)) { const [debut, fin] = k.split('|'); D.ecrire('evenement', D.nouvelId(), { titre: t, type: 'activite', membres: [m], jours, debut: debut || undefined, fin: fin || undefined, depuis: deja.map(e => e.depuis).find(x => x > auj()), ...(f.get('cours') ? { cours: true } : {}) }); }
    if (question) repondre(question); avis('C’est noté.');
  });
}
function feuillePoubelles(question) {
  if (!D.jePlanifie()) return avis(`À compléter par ${etat.membres.filter(m => m.planificateur).map(m => m.nom).join(' ou ')}.`);
  const deja = R.liste(etat, 'tache').filter(t => t.poubelle && !t.arret);
  ouvrir(`<form><h2>${h(question.texte)}</h2>${deja.length ? `<p>Déjà noté : ${h(deja.map(t => t.poubelle).join(', '))}.</p>` : ''}${champ('Type de poubelle', 'sorte', '', 'required maxlength="40" placeholder="papier, PMC, verre…"')}${champ('Prochain ramassage', 'date', '', 'type="date" required')}${select('Ensuite', 'n', RYTHMES.slice(1, 5), '7')}<p class="doux">La tâche tombera la veille, à tour de rôle, avec un rappel à 18 h.</p>${pied(false, 'Ajouter cette poubelle')}${deja.length ? bouton('finquestion', 'J’ai tout noté', `data-id="${h(question.id)}"`) : ''}</form>`, f => {
    const s = f.get('sorte').trim(); D.ecrire('tache', D.nouvelId(), { titre: `Sortir la poubelle : ${s}`, poubelle: s, mode: 'tour', membres: [], ordre: 8, heure: '18:00', rythme: { type: 'intervalle', n: +f.get('n'), debut: R.plus(f.get('date'), -1) } });
    feuillePoubelles(question); return false;
  });
}
const repondre = ({ id, ...q }) => D.ecrire('question', id, { ...q, repondu: true });
function feuilleQuestions() {
  const q = R.liste(etat, 'question');
  ouvrir(`<div class="boite"><h2>Infos à compléter</h2>${etat.membres.map(m => { const s = q.filter(x => x.pour === m.id); return s.length ? `<section><h3>${h(m.nom)}</h3><ul>${s.map(x => `<li class="${x.repondu ? 'fait' : ''}"><button class="corps" data-a="question" data-id="${h(x.id)}"><b>${h(x.texte)}</b></button>${x.repondu ? '✓' : ''}</li>`).join('')}</ul></section>` : ''; }).join('') || '<p>Tout est complété.</p>'}<div class="tete"><span></span>${bouton('fermer', 'Fermer', 'class="nu"')}</div></div>`);
}
function ouvreQuestion(x) {
  if (x.sorte === 'plats') return feuillePlats(x); if (x.sorte === 'poubelles') return feuillePoubelles(x); if (x.sorte === 'horaire') return feuilleHoraire(x);
  feuilleEvt({ titre: x.titre || '', type: x.type || 'activite', membres: [x.pour] }, { question: x });
}
function feuilleMembre(m = {}) {
  ouvrir(`<form><h2>${m.id ? h(m.nom) : 'Nouveau membre'}</h2>${champ('Prénom', 'nom', m.nom, 'required maxlength="40"')}${champ('Couleur', 'couleur', m.couleur || '#0e7c86', 'type="color"')}<label class="coche"><input type="checkbox" name="planificateur" ${m.planificateur ? 'checked' : ''} ${m.id === etat.moi ? 'disabled' : ''}>Planifie les tâches et valide pour tous</label>${champ('Soupers à cuisiner par semaine, au minimum', 'soupers', m.infos?.soupersParSemaine || 0, 'type="number" min="0" max="7" inputmode="numeric"')}${pied(false)}</form>`, async f => {
    await D.enregistrerMembre({ id: m.id, nom: f.get('nom').trim(), couleur: f.get('couleur'), planificateur: m.id === etat.moi ? m.planificateur : !!f.get('planificateur'), ordre: m.ordre ?? etat.membres.length, infos: { ...m.infos, soupersParSemaine: +f.get('soupers') } });
  });
}

/* ---------- Dictée ---------- */
const Reco = window.SpeechRecognition || window.webkitSpeechRecognition, iPhone = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function feuilleDicter(phrase = '') {
  const parle = Reco && !iPhone && D.enLigne, ex = etat.membres.map(m => h(m.nom));
  ouvrir(`<form><h2>Dis-le ou écris-le</h2><textarea name="phrase" required maxlength="600" aria-label="Ta phrase" placeholder="Ajoute une tâche : faire la vaisselle, à ${ex[0]} les mercredis, à ${ex.at(-1)} les samedis">${h(typeof phrase === 'string' ? phrase : '')}</textarea>${parle ? bouton('parler', 'Parler') : '<p class="doux">Pour dicter, touche le texte, puis le micro de ton clavier.</p>'}${pied(false, 'Continuer')}
  <h3>Ou remplis directement</h3><div class="choix">${bouton('nouvevt', 'Planning')}${D.jePlanifie() ? bouton('nouvtache', 'Tâche') : ''}${bouton('repas', 'Souper', `data-d="${vue.jour}"`)}</div></form>`, async f => {
    const p = f.get('phrase'), ctx = { membres: etat.membres, moi: etat.moi, aujourdhui: auj() }, b = feuille.querySelector('.fort'); b.textContent = 'Je lis ta phrase…';
    const l = depuisIA(await D.demanderIA(p, auj()), ctx), lus = l.length ? l : comprendreTaches(p, ctx);
    if (!feuille.open) return false;
    if (lus?.length) { feuilleCompris(lus, p); return false; }
    const r = comprendre(p, ctx);
    if (r.genre === 'repas') feuilleRepas(r.date, { nom: r.titre, cuisinier: r.cuisinier }); else if (r.genre === 'tache') feuilleTache(r); else feuilleEvt(r, { manque: r.manque });
    return false;
  });
  if (!parle) feuille.querySelector('textarea').focus();
}
const noms = l => l.map(nom).join(', ').replace(/, ([^,]*)$/, ' et $1');
// Montre ce qui a été compris, puis enregistre tout d'un coup.
function feuilleCompris(l, phrase) {
  if (l.some(x => x.genre === 'tache') && !D.jePlanifie()) return erreur('Seuls les planificateurs créent des tâches.');
  if (l.length === 1 && l[0].manque) return feuilleEvt(l[0], { manque: l[0].manque });
  l = l.filter(x => !x.manque);
  const quand = x => x.genre === 'tache' ? x.rythme.type === 'demande' ? 'sans date' : x.rythme.type === 'unique' ? `${R.dateLongue(x.rythme.date)}, une fois` : x.rythme.n === 7 ? `chaque ${R.JOURS[R.jourSemaine(x.rythme.debut) - 1]}` : rythmeTexte(x.rythme) : x.jours ? `chaque ${x.jours.map(j => R.JOURS[j - 1]).join(', ')}` : R.dateLongue(x.date);
  const qui = x => x.genre === 'repas' ? x.cuisinier ? `${nom(x.cuisinier)} cuisine` : 'Cuisinier à voir' : x.membres.length ? noms(x.membres) : x.mode === 'chacun' ? 'Chacun la sienne' : 'À attribuer';
  const dessine = () => { const titres = [...new Set(l.map(x => x.titre))];
    return titres.map(t => `<section class="compris"><h3>${ic(icone(t, l.find(x => x.titre === t).type || (l.find(x => x.titre === t).genre === 'repas' ? 'repas' : 'tache')))}${h(t)}</h3><ul>${l.map((x, i) => x.titre !== t ? '' : `<li><span><b>${h(qui(x))}</b>${h(quand(x))}${x.heure || x.debut ? `, ${h(heures(x) || heure(x.heure))}` : ''}</span><button type="button" class="nu" data-i="${i}" aria-label="Retirer ${h(qui(x))}, ${h(quand(x))}">Retirer</button></li>`).join('')}</ul></section>`).join(''); };
  ouvrir(`<form><h2>Voici ce que j’ai compris</h2><div id="compris">${dessine()}</div>${l.some(x => x.genre === 'tache' && x.mode === 'tour') ? '<p class="doux">Une tâche à attribuer arrive dans « Préparer la semaine ».</p>' : ''}<p class="erreur"></p><button class="fort">C’est bon, ajouter</button><div class="choix"><button type="button" id="refaire">Changer la phrase</button>${l.length === 1 ? '<button type="button" id="detail">Modifier en détail</button>' : ''}</div><div class="tete"><span></span>${bouton('fermer', 'Annuler', 'class="nu"')}</div></form>`, () => {
    const annule = l.map(({ genre, manque, ...x }) => {
      if (genre !== 'repas') return D.ecrire(genre, D.nouvelId(), genre === 'tache' ? { ...x, ordre: 50 } : x);
      const a = R.liste(etat, 'plat').some(p => p.nom.toLowerCase() === x.titre.toLowerCase()) ? null : D.ecrire('plat', D.nouvelId(), { nom: x.titre, temps: 'tous', cuisiniers: [x.cuisinier].filter(Boolean) }), b = D.ecrire('repas', `repas:${x.date}`, { nom: x.titre, cuisinier: x.cuisinier });
      return () => { b(); a?.(); };
    });
    avis(l.length > 1 ? 'Tout est ajouté.' : 'C’est ajouté.', () => annule.forEach(f => f()));
  });
  feuille.querySelector('#refaire').onclick = () => feuilleDicter(phrase);
  const det = feuille.querySelector('#detail'); if (det) det.onclick = () => { const x = l[0]; x.genre === 'tache' ? feuilleTache(x) : x.genre === 'repas' ? feuilleRepas(x.date, { nom: x.titre, cuisinier: x.cuisinier }) : feuilleEvt(x); };
  feuille.querySelector('#compris').onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; l.splice(+b.dataset.i, 1); if (!l.length) return feuilleDicter(phrase); feuille.querySelector('#compris').innerHTML = dessine(); };
}
function parler(b) { const r = new Reco(), z = feuille.querySelector('textarea'); r.lang = 'fr-BE'; r.interimResults = true; b.textContent = 'J’écoute…'; r.onresult = e => { z.value = [...e.results].map(x => x[0].transcript).join(''); }; r.onerror = () => avis('Je n’ai pas entendu. Utilise le micro du clavier.'); r.onend = () => { b.textContent = 'Parler'; }; r.start(); }
function feuilleLieu() {
  const connus = [...new Set(['Télétravail', 'Bureau', 'Maison', ...R.liste(etat, 'evenement').filter(e => e.type === 'lieu').map(e => e.titre)])].filter(x => D.enLigne || x).slice(0, 8);
  ouvrir(`<form><h2>Où es-tu ${R.dateLongue(vue.jour)} ?</h2><div class="choix">${connus.map(x => bouton('mettre', h(x), `data-v="${h(x)}"`)).join('')}</div>${champ('Lieu', 'nom', '', 'required maxlength="80"')}${pied(false)}</form>`, f => { const id = `lieu:${etat.moi}:${vue.jour}`; D.ecrire('evenement', id, { titre: f.get('nom').trim(), type: 'lieu', membres: [etat.moi], date: vue.jour }); });
}

/* ---------- Accueil et comptes ---------- */
function accueil(erreurTexte = '') {
  $('#tete').innerHTML = '<div><h1>Frigo</h1><small>Le planning de la maison</small></div>';
  const e = `<p class="erreur">${h(erreurTexte)}</p>`;
  const creer = `<form id="creer" class="barres"><h2>Créer la famille</h2><label>Les prénoms, le tien d’abord, séparés par une virgule<input name="noms" autocomplete="off"></label><label>Ou un fichier de départ<input type="file" name="fichier" accept="application/json,.json"></label><button class="fort">Créer</button></form>`;
  if (!D.enLigne) $('#page').innerHTML = `<p>Version d’essai : tout reste sur cet appareil.</p>${creer}${e}`;
  else if (!D.connecte()) $('#page').innerHTML = `<form id="compte" class="barres"><h2>Ton compte</h2><label>Adresse e-mail<input type="email" name="email" required autocomplete="email"></label><label>Mot de passe, 8 caractères au moins<input type="password" name="mdp" required minlength="8" autocomplete="current-password"></label><button class="fort" value="connecter">Me connecter</button><button value="inscrire">Créer mon compte</button></form>${e}`;
  else $('#page').innerHTML = `<form id="code" class="barres"><h2>Rejoindre la famille</h2><label>Le code reçu<input name="code" required autocomplete="off" autocapitalize="characters"></label><button class="fort">Continuer</button></form>${creer}${e}${bouton('sortir', 'Me déconnecter', 'class="nu"')}`;
}
const PALETTE = ['#2563c9', '#c2266b', '#4d7c2a', '#c2540a', '#7a3fc4', '#0e7c86', '#8a5a2b', '#b3261e'];
async function formAccueil(f, e) {
  const v = new FormData(f);
  if (f.id === 'compte') { if (e.submitter?.value === 'inscrire') { if (!await D.inscrire(v.get('email'), v.get('mdp'))) return accueil('Compte créé. Ouvre le lien reçu par e-mail, puis connecte-toi.'); } else await D.connecter(v.get('email'), v.get('mdp')); dessiner(); }
  if (f.id === 'code') { const l = await D.membresLibres(v.get('code')); if (!l?.length) throw new Error('Ce code n’existe pas, ou tout le monde a déjà rejoint la famille.'); $('#page').innerHTML = `<section><h2>Qui es-tu ?</h2><div class="choix">${l.map(m => bouton('cestmoi', h(m.nom), `data-v="${h(m.id)}" data-c="${h(v.get('code'))}"`)).join('')}</div></section>`; }
  if (f.id === 'creer') {
    const fic = v.get('fichier'); let dep;
    if (fic?.size) { try { dep = JSON.parse(await fic.text()); } catch { throw new Error('Ce fichier n’est pas lisible.'); } if (!Array.isArray(dep.membres) || !dep.membres.length) throw new Error('Ce fichier ne contient pas de famille.'); }
    else dep = { membres: v.get('noms').split(/,|\bet\b/).map(x => x.trim()).filter(Boolean).map((nom, i) => ({ nom, couleur: PALETTE[i % 8] })) };
    if (!dep.membres.length) throw new Error('Écris au moins un prénom.'); await D.creerFamille(dep);
  }
}
async function notifier() {
  if (!('PushManager' in window)) return avis(iPhone ? 'Ajoute d’abord Frigo à l’écran d’accueil : Partager, puis « Sur l’écran d’accueil ».' : 'Ce navigateur ne permet pas les rappels.');
  if (await Notification.requestPermission() !== 'granted') return avis('Les rappels sont refusés dans les réglages du téléphone.');
  const b = atob(PUSH_CLE.replace(/-/g, '+').replace(/_/g, '/')), reg = await navigator.serviceWorker.ready;
  await D.abonner(await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(b, c => c.charCodeAt(0)) })); avis('Les rappels arriveront sur ce téléphone.');
}

/* ---------- Gestes ---------- */
const elt = id => { const i = etat.items.get(id); return i && { ...i.data, id }; };
const GESTES = {
  ecran: b => { vue.ecran = b.dataset.v; if (b.dataset.v === 'jour') vue.jour = auj(); scrollTo(0, 0); }, pas: b => { const n = +b.dataset.v; if (vue.ecran === 'planning' && vue.forme === 'mois') { const d = vue.jour.slice(0, 8) + '01'; vue.jour = n > 0 ? R.plus(d, 32).slice(0, 8) + '01' : R.plus(d, -1).slice(0, 8) + '01'; } else vue.jour = R.plus(vue.jour, 7 * n); }, jour: b => { vue.jour = b.dataset.d; },
  preparer: () => { const t = auj(); if (vue.ecran === 'jour' || R.lundiDe(vue.jour) <= R.lundiDe(t)) vue.jour = R.jourSemaine(t) >= 5 ? R.plus(R.lundiDe(t), 7) : t; vue.ecran = 'preparer'; enMain = null; scrollTo(0, 0); }, finprepa: () => { vue.ecran = 'planning'; vue.forme = 'semaine'; enMain = null; scrollTo(0, 0); },
  prendre: b => { if (Date.now() - (lacher.a || 0) < 400) return; enMain = enMain === b.dataset.id ? null : b.dataset.id; }, poser: b => { if (Date.now() - (lacher.a || 0) < 60) return; if (enMain) poser(enMain, b.dataset.d, b.dataset.m); else avis('Choisis d’abord une tâche en bas.'); }, retirer: b => retirer(b.dataset.id, b.dataset.d), completer, volets: () => feuilleVolets(),
  qui: b => { const q = new Set(choisis()), v = b.dataset.v, tous = q.size === etat.membres.length; if (tous) vue.qui = [v]; else { q.has(v) ? q.delete(v) : q.add(v); vue.qui = q.size ? [...q] : null; } garderVue(); },
  tous: () => { vue.qui = choisis().length === etat.membres.length ? [etat.moi] : null; garderVue(); }, volet: b => { const v = b.dataset.v; vue.volets = montre(v) ? vue.volets.filter(x => x !== v) : [...vue.volets, v]; garderVue(); if (feuille.open) feuilleVolets(); },
  forme: b => { vue.forme = b.dataset.v; garderVue(); }, cejour: () => { vue.jour = auj(); }, ouvrir: b => { vue.jour = b.dataset.d; vue.ecran = 'jour'; scrollTo(0, 0); },
  cocher: b => { const o = occ[b.dataset.i]; valide(o, o.fait ? null : effectif(o) || etat.moi); }, tache: b => feuilleOcc(occ[b.dataset.i]),
  faitpar: b => { valide(feuilleOcc.o, b.dataset.v); fermer(); }, confier: b => { const o = feuilleOcc.o; D.ecrire('affectation', `affectation:${o.tache.id}:${o.date}`, { membre: b.dataset.v }); fermer(); }, confirmer: b => { const o = occ[b.dataset.i]; avis(`Confié à ${nom(o.remplacant)}.`, D.ecrire('affectation', `affectation:${o.tache.id}:${o.date}`, { membre: o.remplacant })); },
  demander: b => { const id = `demande:${b.dataset.id}:${vue.jour}`; avis('Ajouté.', D.ecrire('demande', id, {})); }, evt: b => feuilleEvt(elt(b.dataset.id), { jour: b.dataset.d }),
  finjour: b => { const id = $('#fevt').dataset.edite, d = b.dataset.d; if (!$('#finjour').value) return erreur('Indique l’heure de fin.'); D.ecrire('exception', `exception:${id}:${d}`, { fin: $('#finjour').value }); fermer(); }, pasjour: b => { const id = $('#fevt').dataset.edite, d = b.dataset.d; avis('Retiré ce jour-là.', D.ecrire('exception', `exception:${id}:${d}`, { annule: true })); fermer(); },
  date: b => { const d = b.dataset.d; dates.choix.has(d) ? dates.choix.delete(d) : dates.choix.add(d); $('#cal').innerHTML = calendrier(); }, moisd: b => { dates.mois = R.plus(dates.mois + '-15', 30 * b.dataset.v).slice(0, 7); $('#cal').innerHTML = calendrier(); },
  repas: b => feuilleRepas(b.dataset.d), plat: b => feuillePlat(elt(b.dataset.id)), plats: () => feuillePlats(), avis: b => { const id = `avis:${b.dataset.id}:${etat.moi}`, v = +b.dataset.v, a = elt(id); D.ecrire('avis', id, { plat: b.dataset.id, membre: etat.moi, v }, a?.v === v && !etat.items.get(id).supprime); },
  mettre: b => { feuille.querySelector('[name=nom]').value = b.dataset.v; }, dicter: () => feuilleDicter(), parler, lieu: feuilleLieu, suitetas: () => { pageTas++; dessiner(); }, nouvevt: () => feuilleEvt(), nouvtache: () => feuilleTache(), modtache: b => feuilleTache(elt(b.dataset.id)), nouvmembre: () => feuilleMembre(), modmembre: b => feuilleMembre(membre(b.dataset.id)), horaire: () => feuilleHoraire(),
  questions: feuilleQuestions, question: b => ouvreQuestion(elt(b.dataset.id)), finquestion: b => { repondre(elt(b.dataset.id)); fermer(); }, fermer, supprimer: () => { avis('Supprimé.', suppr()); fermer(); },
  jouer: b => { D.jouer(b.dataset.v); vue.ecran = 'jour'; }, effacer: () => { vue.ecran = 'jour'; D.effacerEssai(); }, sortir: async () => { vue.ecran = 'jour'; await D.deconnecter(); }, cestmoi: b => D.rejoindre(b.dataset.c, b.dataset.v), notifier,
};
const REDESSINE = ['ecran', 'pas', 'qui', 'tous', 'volet', 'forme', 'cejour', 'ouvrir', 'jouer', 'effacer', 'jour', 'preparer', 'finprepa', 'prendre', 'poser'];
document.addEventListener('click', async ev => {
  if (ev.target === feuille) return fermer();
  const b = ev.target.closest('[data-a]'); if (!b) return;
  try { await GESTES[b.dataset.a](b); } catch (e) { avis(e.message); }
  if (REDESSINE.includes(b.dataset.a)) dessiner();
});
document.addEventListener('submit', async ev => {
  ev.preventDefault(); const f = ev.target, b = ev.submitter; if (b) b.disabled = true;
  try {
    if (f.id === 'prefs') { const v = new FormData(f); D.ecrire('prefs', `prefs:${etat.moi}`, { membre: etat.moi, matin: v.get('matin'), soir: v.get('soir'), apresCours: +v.get('apresCours') }); avis('Tes rappels sont réglés.'); }
    else if (feuille.contains(f)) { if (await valider(new FormData(f)) !== false) fermer(); }
    else await formAccueil(f, ev);
  } catch (e) { if (feuille.contains(f)) erreur(e.message); else { const p = $('#page .erreur'); if (p) p.textContent = e.message; } }
  if (b) b.disabled = false;
});
feuille.addEventListener('close', () => { feuille.innerHTML = ''; });
feuille.addEventListener('change', () => majEvt());
// Un changement venu d'un autre téléphone ne doit pas effacer ce qu'on est en train d'écrire.
const ecrit = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && $('#page').contains(document.activeElement);
D.surChangement((type, x) => { if (type === 'refus') avis(`Non enregistré : ${x}`); if (!ecrit() || type !== 'donnees') dessiner(); });
let hier = auj(); const veille = () => { if (auj() !== hier) { if (vue.jour === hier) vue.jour = auj(); hier = auj(); if (!ecrit()) dessiner(); } };
setInterval(veille, 3e4); document.addEventListener('visibilitychange', veille);

const depart = window.FAMILLE_ESSAI;
if (depart && !D.enLigne && !etat.membres.length) D.creerFamille(depart); else dessiner();
if ('serviceWorker' in navigator && D.enLigne) navigator.serviceWorker.register('sw.js').catch(() => {});
