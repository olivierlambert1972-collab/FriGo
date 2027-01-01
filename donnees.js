// Données : copie locale toujours disponible, envoi et réception vers Supabase quand il est configuré.
import { SUPABASE_URL as URL_, SUPABASE_CLE as CLE } from './config.js';
import { dateLocale } from './regles.js';

export const enLigne = !!(URL_ && CLE);
const NOM = enLigne ? 'frigo' : 'frigo-essai';
const range = { lire(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, ecrire(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } } };

export const etat = { membres: [], items: new Map(), moi: null, debut: null, code: null, famille: null };
let file = [], depuis = null, compte = null, enCours = false, suite = null;
const ecoute = new Set();
export const surChangement = f => ecoute.add(f);
const signale = (type, x) => ecoute.forEach(f => f(type, x));

function garder() { range.ecrire(NOM, { ...etat, items: [...etat.items.values()], file, depuis }); }
function charger() {
  const s = range.lire(NOM); if (!s) return;
  Object.assign(etat, { membres: s.membres || [], moi: s.moi, debut: s.debut, code: s.code, famille: s.famille, items: new Map((s.items || []).map(i => [i.id, i])) });
  file = s.file || []; depuis = s.depuis || null;
}
function vider() { Object.assign(etat, { membres: [], items: new Map(), moi: null, debut: null, code: null, famille: null }); file = []; depuis = null; range.ecrire(NOM, null); }

export const membre = id => etat.membres.find(m => m.id === id);
export const jePlanifie = () => !!membre(etat.moi)?.planificateur;
export const nouvelId = () => [...crypto.getRandomValues(new Uint8Array(9))].map(x => x.toString(36).padStart(2, '0')).join('');

// Écrit un élément et renvoie de quoi annuler.
export function ecrire(genre, id, data, supprime = false) {
  const avant = etat.items.get(id);
  const pose = i => { etat.items.set(id, i); if (enLigne) { file = file.filter(x => x.id !== id); file.push(i); } garder(); signale('donnees'); envoyer(); };
  pose({ id, genre, data, supprime });
  return () => pose(avant || { id, genre, data, supprime: true });
}

/* ---------- Supabase ---------- */
const MESSAGES = [[/invalid.*credentials/i, 'Adresse ou mot de passe incorrect.'], [/not.*confirmed/i, 'Ouvre d’abord le lien reçu par e-mail.'], [/already.*registered|already_exists/i, 'Cette adresse a déjà un compte. Connecte-toi.'], [/rate|too many/i, 'Trop d’essais. Réessaie dans quelques minutes.'], [/password/i, 'Choisis un mot de passe d’au moins 8 caractères.']];
class Erreur extends Error { constructor(m, statut) { super(m); this.statut = statut; } }
async function appel(chemin, { methode = 'GET', corps, jeton, entetes } = {}) {
  let r;
  try { r = await fetch(URL_ + chemin, { method: methode, headers: { apikey: CLE, 'Content-Type': 'application/json', ...(jeton ? { Authorization: 'Bearer ' + jeton } : {}), ...entetes }, body: corps && JSON.stringify(corps) }); }
  catch { throw new Erreur('Pas de connexion pour le moment.', 0); }
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch { /* réponse non JSON */ }
  if (r.ok) return j;
  const brut = [j?.error_code, j?.msg, j?.message, j?.error_description, j?.error].filter(Boolean).join(' ');
  throw new Erreur(MESSAGES.find(([re]) => re.test(brut))?.[1] || j?.message || j?.msg || `Erreur ${r.status}`, r.status);
}
const retenir = j => { compte = { acces: j.access_token, suite: j.refresh_token, fin: Date.now() + (j.expires_in || 3600) * 1000 - 6e4, uid: j.user.id }; range.ecrire('frigo-compte', compte); };
let renouvelle = null;
async function jeton() {
  if (!compte) throw new Erreur('Connecte-toi.', 401);
  if (Date.now() < compte.fin) return compte.acces;
  renouvelle ||= appel('/auth/v1/token?grant_type=refresh_token', { methode: 'POST', corps: { refresh_token: compte.suite } })
    .then(retenir, e => { if (e.statut >= 400 && e.statut < 500 && e.statut !== 429) { compte = null; range.ecrire('frigo-compte', null); signale('deconnecte'); } throw e; })
    .finally(() => { renouvelle = null; });
  await renouvelle; return compte.acces;
}
const api = async (chemin, o = {}) => appel('/rest/v1/' + chemin, { ...o, jeton: await jeton() });
const rpc = (nom, corps) => api('rpc/' + nom, { methode: 'POST', corps });

// Demande à l'intelligence artificielle de lire une phrase. Renvoie null si elle n'est pas activée ou ne répond pas à temps.
let iaAbsente = false;
export async function demanderIA(phrase, aujourdhui) {
  if (!enLigne || !compte || iaAbsente) return null;
  try { return (await Promise.race([appel('/functions/v1/comprendre', { methode: 'POST', jeton: await jeton(), corps: { phrase, aujourdhui } }), new Promise((_, non) => setTimeout(() => non(new Erreur('Trop long.', 0)), 15000))])).actions; }
  catch (e) { if ([403, 404, 501].includes(e.statut)) iaAbsente = true; return null; }
}

export const connecte = () => !!compte;
export async function inscrire(email, mdp) { const j = await appel('/auth/v1/signup', { methode: 'POST', corps: { email, password: mdp } }); if (!j.access_token) return false; retenir(j); await recevoir(); return true; }
export async function connecter(email, mdp) { retenir(await appel('/auth/v1/token?grant_type=password', { methode: 'POST', corps: { email, password: mdp } })); await recevoir(); }
export async function deconnecter() { try { await appel('/auth/v1/logout?scope=local', { methode: 'POST', jeton: await jeton() }); } catch { /* déjà déconnecté */ } compte = null; range.ecrire('frigo-compte', null); vider(); signale('deconnecte'); }
export const membresLibres = code => rpc('membres_libres', { code_famille: code });
export async function rejoindre(code, qui) { await rpc('rejoindre', { code_famille: code, qui }); await recevoir(); }

export async function enregistrerMembre(m) {
  const { id, nom, couleur, planificateur, ordre, infos } = m, corps = { nom, couleur, planificateur, ordre, infos };
  if (enLigne) { await api(id ? `membres?id=eq.${id}` : 'membres', { methode: id ? 'PATCH' : 'POST', corps: id ? corps : { ...corps, famille: etat.famille }, entetes: { Prefer: 'return=minimal' } }); await recevoir(); return; }
  if (id) Object.assign(membre(id), corps); else etat.membres.push({ id: nouvelId(), ...corps });
  garder(); signale('donnees');
}

// Une famille de départ : { membres:[{nom,…}], items:[{genre,id,data}] }, où « @Prénom » désigne un membre.
export async function creerFamille(depart) {
  if (enLigne) { await rpc('creer_famille', { noms: depart.membres }); await recevoir(); }
  else { vider(); etat.membres = depart.membres.map((m, i) => ({ infos: {}, planificateur: i === 0, ordre: i, ...m, id: 'm' + i })); etat.moi = 'm0'; etat.debut = dateLocale(); }
  const ids = new Map(etat.membres.map(m => ['@' + m.nom, m.id]));
  const relie = v => typeof v === 'string' ? ids.get(v) ?? v : Array.isArray(v) ? v.map(relie) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, relie(x)])) : v;
  for (const i of depart.items || []) { const id = i.id || nouvelId(), it = { id, genre: i.genre, data: relie(i.data), supprime: false }; etat.items.set(id, it); if (enLigne) file.push(it); }
  garder(); signale('donnees'); envoyer();
}
export function jouer(id) { if (!enLigne) { etat.moi = id; garder(); signale('donnees'); } }
export function effacerEssai() { if (!enLigne) { vider(); signale('deconnecte'); } }

export async function envoyer() {
  if (!enLigne || enCours || !file.length || !compte || !etat.famille) return;
  enCours = true;
  try {
    while (file.length) {
      const i = file[0];
      try { await api('items?on_conflict=famille,id', { methode: 'POST', corps: { famille: etat.famille, ...i }, entetes: { Prefer: 'resolution=merge-duplicates,return=minimal' } }); }
      catch (e) {
        if (!e.statut || e.statut === 401 || e.statut === 429 || e.statut >= 500) break; // on réessaiera
        file = file.filter(x => x !== i); depuis = null; garder(); signale('refus', e.message); suite = true; continue;
      }
      file = file.filter(x => x !== i); garder();
    }
  } catch { /* réessai au prochain passage */ } finally { enCours = false; }
  if (suite) { suite = null; recevoir().catch(() => {}); }
}

export async function recevoir() {
  if (!enLigne || !compte) return;
  const membres = await api('membres?select=*&order=ordre');
  if (!membres.length) { if (etat.membres.length) vider(); signale('donnees'); return; }
  const f = (await api('familles?select=*'))[0], complet = !depuis || etat.famille !== f.id;
  if (etat.famille && etat.famille !== f.id) { etat.items = new Map(); file = []; }
  Object.assign(etat, { membres, famille: f.id, code: f.code, debut: f.debut, moi: membres.find(m => m.compte === compte.uid)?.id });
  // On relit 30 secondes en arrière : une écriture plus lente a pu être validée après une plus récente.
  const borne = complet ? null : new Date(Date.parse(depuis) - 3e4).toISOString(), nouveaux = complet ? new Map() : etat.items;
  for (let page = 0; ; page++) {
    const l = await api(`items?select=id,genre,data,supprime,modifie&order=modifie,id&limit=1000&offset=${page * 1000}${borne ? '&modifie=gte.' + encodeURIComponent(borne) : ''}`);
    for (const { modifie, ...i } of l) { if (!file.some(x => x.id === i.id)) nouveaux.set(i.id, i); if (!depuis || modifie > depuis) depuis = modifie; }
    if (l.length < 1000) break;
  }
  for (const i of file) nouveaux.set(i.id, i);
  etat.items = nouveaux; garder(); signale('donnees'); envoyer();
}
export async function abonner(sub) {
  const j = sub.toJSON();
  await api('abonnements?on_conflict=endpoint', { methode: 'POST', corps: { endpoint: j.endpoint, membre: etat.moi, cles: j.keys }, entetes: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
}

charger(); if (enLigne) compte = range.lire('frigo-compte');
if (enLigne) {
  const passe = () => { if (!document.hidden) recevoir().catch(() => {}); };
  setInterval(passe, 2e4); document.addEventListener('visibilitychange', passe); addEventListener('online', passe); passe();
}
