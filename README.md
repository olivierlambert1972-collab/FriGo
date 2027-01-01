# Frigo

Planning familial partagé : tâches, planning, soupers. Web app sans étape de construction, pour Safari et Chrome.

- `regles.js` : récurrences, répartition équitable, conflits, rappels (fonctions pures). Copié dans `supabase/functions/rappels/`.
- `dictee.js` : transforme une phrase en brouillon. `donnees.js` : copie locale et synchronisation. `app.js` : écrans. `icones.js` : icône choisie d’après le titre.
- `config.js` vide : mode essai, sur l'appareil seulement.
- Adresse : https://olivierlambert1972-collab.github.io/FriGo/
- Ce dépôt est public : aucun prénom, horaire ni adresse de la famille ne doit y figurer.

- `supabase/functions/comprendre/` : facultatif, lit la phrase dictée avec Claude. Déployer sans vérification JWT (la fonction vérifie elle-même le compte). Secrets : `IA_FAMILLE` (identifiant de la famille autorisée), `ANTHROPIC_API_KEY`, et `IA_MODELE` si besoin. Sans clé, l'app lit la phrase avec `dictee.js`.

Tests : `npm test`, et `test/regles.sql` pour les droits d'accès, sur un Postgres vide.

Mise en ligne : appliquer `supabase/migrations/001_planning.sql`, désactiver la confirmation par e-mail, déployer la fonction `rappels` sans vérification JWT (elle vérifie son propre secret) avec ses secrets `RAPPELS_SECRET`, `VAPID_SUJET`, `VAPID_PUBLIQUE`, `VAPID_PRIVEE`, exécuter `supabase/rappels-horaire.sql`, puis remplir `config.js`.
