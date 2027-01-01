import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../regles.js';
import { comprendre, comprendreTaches, depuisIA } from '../dictee.js';

const M = ['Anna', 'Ben', 'Chloé', 'Dan', 'Eva'].map((nom, i) => ({ id: 'm' + i, nom, planificateur: i < 2, infos: {} }));
const etat = (...items) => ({ membres: M, items: new Map(items.map(([id, genre, data]) => [id, { id, genre, data }])) });
const chien = ['t1', 'tache', { titre: 'Chien', mode: 'tour', rythme: { type: 'intervalle', n: 1, debut: '2027-01-01' } }];

test('dates', () => {
  assert.equal(R.jourSemaine('2027-01-04'), 1);
  assert.equal(R.dateLongue('2027-01-10'), 'dimanche 10 janvier');
  assert.equal(R.lundiDe('2027-01-10'), '2027-01-04');
  assert.equal(R.plus('2027-03-27', 2), '2027-03-29');
});
test('un lundi sur deux', () => {
  const t = { id: 'c', rythme: { type: 'intervalle', n: 14, debut: '2027-01-04' } }, e = etat();
  assert.deepEqual(['2027-01-04', '2027-01-11', '2027-01-18', '2027-02-01'].map(d => R.tombeLe(e, t, d)), [true, false, true, true]);
});
test('répartition égale quand tous sont présents', () => {
  const o = R.repartir(etat(chien), '2027-01-01', '2027-01-20', '2027-01-01'), n = {};
  o.forEach(x => n[x.membre] = (n[x.membre] || 0) + 1);
  assert.deepEqual(Object.values(n), [4, 4, 4, 4, 4]);
});
const armee = ['a', 'evenement', { titre: 'Armée', type: 'absence', membres: ['m2'], jours: [1, 2, 3, 4, 5] }];
test('une absence fixe exclut de la semaine et pèse selon la présence', () => {
  const o = R.repartir(etat(chien, armee), '2027-01-01', '2027-03-31', '2027-01-01'), siens = o.filter(x => x.membre === 'm2');
  assert.ok(siens.length && siens.every(x => R.jourSemaine(x.date) > 5));
  assert.ok(siens.length <= 8, 'pas chaque week-end deux fois : ' + siens.length);
  assert.ok(o.every(x => !x.aRemplacer));
});
test('une absence ponctuelle propose un remplaçant présent, à confirmer', () => {
  const e = etat(chien), d = '2027-01-10', m = R.repartir(e, d, d, '2027-01-01')[0].membre;
  e.items.set('v', { id: 'v', genre: 'evenement', data: { titre: 'Vacances', type: 'absence', membres: [m], date: d, dateFin: d } });
  const o = R.repartir(e, d, d, '2027-01-01')[0];
  assert.equal(o.aRemplacer, true); assert.notEqual(o.remplacant, m);
  e.items.set(`affectation:t1:${d}`, { id: `affectation:t1:${d}`, genre: 'affectation', data: { membre: o.remplacant } });
  assert.equal(R.repartir(e, d, d, '2027-01-01')[0].membre, o.remplacant);
});
test('l’attribution du jour ne change pas quand une tâche est validée', () => {
  const e = etat(chien, ['t2', 'tache', { titre: 'Vaisselle', mode: 'tour', rythme: { type: 'intervalle', n: 1, debut: '2027-01-01' } }]);
  const d = '2027-01-05', avant = R.repartir(e, d, d, d).map(x => x.membre);
  e.items.set('f', { id: 'f', genre: 'fait', data: { tache: 't1', date: d, membre: 'm4' } });
  assert.deepEqual(R.repartir(e, d, d, d).map(x => x.membre), avant);
});
test('qui en a fait le moins passe en premier', () => {
  const e = etat(chien);
  for (let i = 1; i < 9; i++) e.items.set('f' + i, { id: 'f' + i, genre: 'fait', data: { tache: 't1', date: `2027-01-0${i}`, membre: i % 2 ? 'm0' : i % 4 ? 'm1' : 'm2' } });
  const m = R.repartir(e, '2027-01-09', '2027-01-09', '2027-01-09')[0].membre;
  assert.ok(['m3', 'm4'].includes(m));
});
test('chambre non rangée : reportée jusqu’à la fois suivante', () => {
  const e = etat(['ch', 'tache', { titre: 'Chambre', mode: 'chacun', membres: ['m3'], report: true, rythme: { type: 'intervalle', n: 14, debut: '2027-01-02' } }]);
  assert.equal(R.enRetard(e, '2027-01-05').length, 1);
  assert.equal(R.enRetard(e, '2027-01-16').length, 0);
});
test('exception d’un jour et conflit de conducteur', () => {
  const e = etat(['ec', 'evenement', { titre: 'École', type: 'activite', membres: ['m3'], jours: [1, 2, 3, 4, 5], debut: '08:00', fin: '16:00' }],
    ['exception:ec:2027-01-06', 'exception', { fin: '14:00' }], ['exception:ec:2027-01-07', 'exception', { annule: true }],
    ['cours', 'evenement', { titre: 'Cours', type: 'activite', membres: ['m0'], date: '2027-01-06', debut: '16:10', fin: '17:00' }]);
  assert.equal(R.evenementsDu(e, '2027-01-06')[0].fin, '14:00');
  assert.equal(R.evenementsDu(e, '2027-01-07').length, 0);
  const rdv = { id: 'x', membres: ['m3'], conducteur: 'm0', debut: '15:00', fin: '15:45' };
  assert.equal(R.conflits(e, rdv, '2027-01-06').length, 0);
  assert.equal(R.conflits(e, { ...rdv, trajet: 30 }, '2027-01-06')[0].membre, 'm0');
});
test('rappels : tâche du jour, rendez-vous la veille et une semaine avant', () => {
  const e = etat(['s', 'tache', { titre: 'Sapin', mode: 'fixe', membres: ['m1'], rythme: { type: 'unique', date: '2027-01-10' } }],
    ['r', 'evenement', { titre: 'Dentiste', type: 'rdv', membres: ['m3'], conducteur: 'm0', date: '2027-01-18', debut: '14:30' }]);
  assert.equal(R.rappels(e, 'm1', '2027-01-10', '07:45').length, 1);
  assert.equal(R.rappels(e, 'm1', '2027-01-10', '12:00').length, 0);
  assert.match(R.rappels(e, 'm0', '2027-01-11', '19:10')[0].corps, /lundi 18 janvier à 14 h 30 : Dan, Anna conduit/);
  assert.equal(R.rappels(e, 'm3', '2027-01-17', '19:00').length, 1);
  assert.equal(R.rappels(e, 'm4', '2027-01-17', '19:00').length, 0);
});

test('rappel une heure après la fin des cours', () => {
  const t = { heure: null }, ec = ['ec', 'evenement', { titre: 'École', type: 'activite', cours: true, membres: ['m3'], jours: [1, 2, 3, 4, 5], fin: '16:00' }];
  const e = etat(ec, ['exception:ec:2027-01-06', 'exception', { fin: '14:00' }]);
  assert.equal(R.heureRappel(e, t, 'm3', '2027-01-05'), '17:00');
  assert.equal(R.heureRappel(e, t, 'm3', '2027-01-06'), '15:00');
  assert.equal(R.heureRappel(e, t, 'm3', '2027-01-09'), '07:30');
  assert.equal(R.heureRappel(e, { heure: '18:00' }, 'm3', '2027-01-05'), '18:00');
  assert.equal(R.heureRappel(e, t, 'm0', '2027-01-05'), '07:30');
});

const dit = s => comprendre(s, { membres: M, moi: 'm0', aujourdhui: '2027-01-01' });
test('dictée : rendez-vous à deux', () => {
  const r = dit("Ah bah tiens, rendez-vous dentiste, le 18 janvier pour Dan, c'est Ben qui ira le conduire");
  assert.deepEqual([r.type, r.date, r.membres, r.conducteur], ['rdv', '2027-01-18', ['m3'], 'm1']);
  assert.match(r.titre, /dentiste/i); assert.ok(r.manque.includes('l’heure'));
  const q = dit('Rendez-vous dentiste le 18 janvier à 14h30 pour Chloé, Anna la conduit, 20 minutes de trajet, adresse 5 rue du Marché');
  assert.deepEqual([q.titre, q.debut, q.membres, q.conducteur, q.trajet, q.adresse], ['Dentiste', '14:30', ['m2'], 'm0', 20, '5 rue du Marché']);
});
test('dictée : tâches, soupers, sorties', () => {
  let r = dit('Ben doit sortir les poubelles jeudi');
  assert.deepEqual([r.genre, r.titre, r.membres, r.rythme], ['tache', 'Sortir les poubelles', ['m1'], { type: 'unique', date: '2027-01-07' }]);
  r = dit('Tâche arroser les plantes toutes les deux semaines');
  assert.deepEqual([r.genre, r.titre, r.rythme.n], ['tache', 'Arroser les plantes', 14]);
  r = dit("Demain souper boulets frites, c'est moi qui cuisine");
  assert.deepEqual([r.genre, r.titre, r.date, r.cuisinier], ['repas', 'Boulets frites', '2027-01-02', 'm0']);
  r = dit('Dan va chez Mathéo samedi de 19 heures à 23h');
  assert.deepEqual([r.type, r.titre, r.date, r.debut, r.fin, r.membres], ['sortie', 'Chez Mathéo', '2027-01-02', '19:00', '23:00', ['m3']]);
  r = dit('Boxe pour Dan tous les lundis et jeudis à 18h30');
  assert.deepEqual([r.type, r.titre, r.jours, r.debut], ['activite', 'Boxe', [1, 4], '18:30']);
  r = dit('Je travaille mercredi de 14 heures à 19 heures');
  assert.deepEqual([r.type, r.titre, r.date, r.debut, r.fin, r.membres], ['activite', 'Travail', '2027-01-06', '14:00', '19:00', ['m0']]);
  r = dit('Je suis en télétravail mardi');
  assert.deepEqual([r.type, r.date, r.membres], ['lieu', '2027-01-05', ['m0']]);
});

const ctx = { membres: [{ id: 'a', nom: 'Ann', planificateur: true }, { id: 'b', nom: 'Ben', planificateur: true }, { id: 'd', nom: 'Dan' }], moi: 'a', aujourdhui: '2027-01-01' };
const lit = p => (comprendreTaches(p, ctx) || []).map(t => [t.titre, t.membres.join(), t.rythme.n || t.rythme.type, t.rythme.debut || t.rythme.date]);
test('dictée : plusieurs personnes et plusieurs jours', () => {
  assert.deepEqual(lit("Ajoute-moi une nouvelle tâche, par exemple de faire la vaisselle, et tu peux l'attribuer, par exemple, à Ben les mercredis et à Ben et à Annabelle les samedis"),
    [['Faire la vaisselle', 'b', 7, '2027-01-06'], ['Faire la vaisselle', 'b,a', 7, '2027-01-02']]);
  assert.deepEqual(lit("Tu peux ajouter une nouvelle tâche, c'est faire les courses chez Ben le mercredi et le samedi chez Ann"),
    [['Faire les courses', 'b', 7, '2027-01-06'], ['Faire les courses', 'a', 7, '2027-01-02']]);
  assert.deepEqual(lit('Ben doit sortir les poubelles jeudi et Dan doit vider le lave-vaisselle'),
    [['Sortir les poubelles', 'b', 'unique', '2027-01-07'], ['Vider le lave-vaisselle', 'd', 'unique', '2027-01-01']]);
});
test('dictée : ponctuelle, sans personne, ou autre chose qu’une tâche', () => {
  assert.deepEqual(lit('Ajoute une tâche ponctuelle, nettoyer la voiture'), [['Nettoyer la voiture', '', 'demande', undefined]]);
  assert.deepEqual(lit('Faire les courses au marché tous les samedis'), [['Faire les courses au marché', '', 7, '2027-01-02']]);
  assert.deepEqual(lit('Ben va chercher Dan à l’école mercredi'), [['Chercher Dan à l\'école', 'b', 'unique', '2027-01-06']]);
  for (const p of ['Souper lasagne demain', 'Boxe pour Dan tous les lundis à 18h30', 'Rendez-vous dentiste le 18 janvier']) assert.equal(comprendreTaches(p, ctx), null);
});
test('réponse de l’intelligence artificielle : vérifiée avant usage', () => {
  const r = depuisIA([{ genre: 'tache', titre: 'vaisselle', membres: ['Ben', 'Inconnu'], jours: [3, 9], dates: ['2027-13-45'] }, { genre: 'evenement', titre: 'Kiné', type: 'rdv', membres: ['Dan'], dates: ['2027-01-08'], debut: '14:00', fin: '25:00', conducteur: 'Ann' }, { titre: '' }], ctx);
  assert.deepEqual(r.map(x => [x.genre, x.titre, x.membres.join(), x.rythme?.debut || x.date, x.fin]), [['tache', 'Vaisselle', 'b', '2027-01-06', undefined], ['evenement', 'Kiné', 'd', '2027-01-08', undefined]]);
  assert.deepEqual(depuisIA(null, ctx), []);
});
