---
name: verifier-commune
description: Rechercher, vérifier ou corriger les règles « chiens sur les plages » d'une ou plusieurs communes du référentiel GeoWouafWouaf. À utiliser dès que l'utilisateur donne une commune, une plage ou un arrêté à contrôler, signale une règle fausse, demande la mise à jour annuelle, ou quand `npm run sources` signale une source modifiée ou disparue.
---

# Vérifier une commune

Lire [PROTOCOLE.md](../../../PROTOCOLE.md) en entier d'abord : il fixe la preuve exigée et l'écriture des règles.

1. **Cibler.** Une commune : `referentiel/<insee>.json`. Sans fiche : `npm run -s referentiel -- a-faire <dep>`.
   Mise à jour annuelle : `npm run sources` donne les sources qui ont bougé et leurs communes.
   Plages d'une commune (identifiant, nom, position) : `public/data/plages.json`, propriété `insee`.
2. **Chercher**, dans cet ordre, l'année en cours d'abord : arrêté (site de la mairie, recueil des actes), page plages de
   la mairie, préfecture, office de tourisme, intercommunalité. Vérifier qu'aucun arrêté plus récent n'abroge le texte.
3. **Lire la source elle-même**, jamais le résumé d'un moteur. PDF scanné ou page refusée aux robots : l'ouvrir dans un
   navigateur et le lire à l'écran. Captcha ou connexion : demander à l'utilisateur.
4. **Écrire** la fiche. Portion de plage : `entre` seulement si les deux bouts sont vérifiables (plan de l'arrêté recalé
   sur la photo aérienne IGN, repère de la BD TOPO ou d'OpenStreetMap), et le dire dans `repere`.
5. **Dater.** `verifieLe` au jour de la lecture. Règle changée : retirer `reluLe`. Le poser demande une seconde lecture
   faite sans regarder la fiche, par un autre agent ou une autre personne.
6. **Contrôler.** `npm run referentiel`, puis `npm run test:unit`. Pour une portion tracée, ouvrir
   `http://localhost:5173/#<identifiant de plage>` après `npm run dev` et comparer avec le texte.

Plusieurs communes : un agent par lot, chacun n'écrivant que ses fiches ; compiler une seule fois à la fin.

Rendre compte ainsi : commune, ancienne règle, nouvelle règle, source et date, doutes restants. Ne pas publier sans accord.
