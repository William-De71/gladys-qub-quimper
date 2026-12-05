# QUB Quimper

## Présentation

Cette intégration amène le **réseau QUB** dans Gladys : les bus de Quimper Bretagne Occidentale (Quimper, Ergué-Gabéric, Briec, Pluguffan, Plomelin…), QUB City et les cars BreizhGo de la gare routière. Elle donne les **prochains départs, corrigés en temps réel, avec leur retard**, aux arrêts que vous choisissez (trois dans le formulaire, jusqu’à 10 de plus avec un bouton), filtrés par ligne et par direction. Elle suit aussi le **trafic** de six lignes au plus (normal, info trafic, perturbé, très perturbé), d’après les alertes de QUB : déviations, arrêts non desservis, travaux, horaires exceptionnels. Chaque arrêt et chaque ligne devient un appareil à afficher sur un tableau de bord et à utiliser dans des scènes.

Les données viennent de l’**open data officiel du réseau QUB**, publié sur `transport.data.gouv.fr` sous Open Database License (ODbL) : ni compte ni clé. Les **horaires** (GTFS) sont téléchargés une fois par jour s’ils ont changé, et gardés par l’intégration. Le **temps réel** (GTFS-RT) de tout le réseau est lu en **une seule requête pour tous les arrêts suivis**, chaque minute par défaut (toutes les 10 minutes quand aucun arrêt n’annonce rien dans la demi-heure, la nuit). Les alertes sont lues toutes les 5 minutes.

Un départ est **suivi en temps réel** jusqu’à deux heures environ avant son passage : son heure estimée et son retard sont donnés. Avant, ce sont les **horaires théoriques**, marqués « (théorique) ». Les **courses supprimées** et les **arrêts non desservis** (déviations) sont signalés.

C’est une intégration **cloud** : elle contacte `www.data.gouv.fr` / `static.data.gouv.fr` (horaires), `feed-qub-quimper.ratpdev.com` (temps réel) et `notify.ratpdev.com` (alertes), les serveurs de RATP Dev, l’exploitant du réseau. Rien d’autre ne quitte votre réseau.

## Prérequis

- Gladys Assistant 5.3.0 ou plus récent.
- Rien d’autre : l’open data de QUB ne demande ni compte ni clé.

## Configuration

| Champ                 | Quoi saisir                                                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Arrêt 1, 2, 3         | Le nom de l’arrêt tel qu’écrit dessus (« Résistance », « Gare Routière ») ou l’identifiant d’un quai (« qmpresi0 »).   |
| Ligne                 | Seulement cette ligne : « A », « 3 », « P172 » ou « QUB City ». Vide : toutes les lignes de l’arrêt.                   |
| Direction             | Seulement les destinations qui contiennent ces mots : « Kerjestin », « Gourvily \| Université ». Vide : les deux sens. |
| Lignes suivies        | Les lignes dont vous suivez le trafic, six au plus : « A, B, 3, QUB City ».                                            |
| Lecture du temps réel | Toutes les 30 secondes, chaque minute, toutes les 2 minutes ou toutes les 5 minutes.                                   |
| Langue des textes     | Noms des appareils, résumés et sorties des scènes. Les noms d’arrêts et les messages trafic restent en français.       |

Un arrêt réunit les quais d’un même nom au même endroit : « Résistance » donne les deux sens des lignes qui y passent. Les quais de la gare routière font un seul arrêt, « Gare Routière ». Si le même nom existe à plusieurs endroits (« Ty Nevez » à Guengat, Landrévarzec et Plogonnec), cela fait plusieurs arrêts : saisissez alors l’identifiant d’un de ses quais. Le bouton **Chercher un arrêt** donne les arrêts qui contiennent quelques mots, avec les identifiants de leurs quais et leurs lignes (« Gare Routière [qmpgrou3, qmpgrou4] → 943, 951, 953 »). Quelques mots suffisent quand un seul arrêt les contient. **Tester la connexion** redemande les horaires et lit aussitôt chaque arrêt et chaque ligne.

Une ligne s’écrit comme sur le bus : « A », « 3 », « 12 », « D1 » (le dimanche), « P172 » (circuits scolaires), « 951 » (cars BreizhGo de la gare routière). La navette du centre-ville s’écrit « QUB City » (« city » marche aussi).

Plus d’arrêts que les trois du formulaire (domicile, travail, école…) : **Ajouter un arrêt** prend les trois mêmes champs — arrêt, ligne, direction — et suit jusqu’à 10 arrêts de plus. **Lister les arrêts** montre tous les arrêts suivis, numérotés ; **Retirer un arrêt** prend ce numéro (ou le nom). Les arrêts ajoutés sont gardés dans la configuration de Gladys, donc dans ses sauvegardes.

## Utilisation

### Appareils

Dans l’onglet **Découvrir**, créez les appareils voulus :

- **QUB \<arrêt\>** : le prochain départ en texte (« A → Kerjestin · 3 min (+2 min de retard) »), l’attente du prochain départ et du suivant (minutes), et le retard du prochain (minutes, publié seulement quand il est suivi en temps réel) ;
- **QUB ligne A**, **QUB ligne 3**, **QUB City**… : le trafic en texte (« Trafic perturbé : Ligne 3 - travaux 09/12 ») et le nombre de messages trafic en cours.

La nuit, sans départ dans les trois heures, l’appareil donne le premier départ du matin.

### Trafic

QUB publie des **alertes** : un titre, un texte, les lignes concernées et leurs périodes. L’état d’une ligne vient de sa plus forte alerte en cours : **très perturbé** pour une interruption, **perturbé** pour une déviation, des arrêts non desservis, un service réduit ou des retards, **info trafic** sinon (nouvel arrêt, horaires exceptionnels) ; **normal** sans alerte. Une alerte qui commence dans les trois jours est affichée « à venir ». Les périodes sont celles que QUB publie : une alerte « les mardis, vendredis et samedis matin » compte sur toute sa durée.

### Widgets du tableau de bord

![Le widget des départs QUB à Résistance et le widget du trafic QUB des lignes (illustration générée, pas une capture d’écran)](https://raw.githubusercontent.com/William-De71/gladys-qub-quimper/main/docs/assets/widgets.fr.png)

- **Départs QUB** : les prochains départs d’un arrêt, en compact. Une ligne par ligne et destination, avec ses deux prochains départs, chacun avec son unité (« 2 min · 17 min » ; l’heure au-delà d’une heure d’attente : « 23:55 · 00:05 »). Un départ d’un autre jour donne son jour (« demain 05:30 ») et s’affiche alors seul. Les courses supprimées dans l’heure et les arrêts non desservis sont affichés (« 7 min · supprimé 22:58 · 22 min ») et passent la ligne en orange, comme un retard de 5 minutes ou plus. Quand une ligne est trop longue, le départ d’après part en premier, puis les suppressions : le prochain départ reste toujours. Le réglage **Trajets affichés** fixe le nombre de lignes. Choisissez un arrêt suivi, ou saisissez n’importe quel arrêt (et une ligne) dans les réglages du widget. Avec **Plusieurs arrêts**, un widget montre plusieurs appareils d’arrêt : ceux d’un même arrêt sont réunis sous son nom ; pour des arrêts différents, chaque arrêt commence par une ligne à son nom.
- **Trafic QUB** : l’état de chaque ligne, puis les alertes en cours et celles des trois prochains jours, avec leur période. Touchez une carte pour le texte complet. Les lignes suivies, celles saisies dans les réglages, ou les lignes A, B et C si vous n’en suivez aucune.

### Scènes

Déclencheurs, une fois par changement (la première lecture sert seulement de référence) :

- **QUB : départ bientôt** : un départ d’un arrêt suivi part dans 2, 3, 5, 10, 15 ou 20 minutes, compté sur son estimation en temps réel.
- **QUB : départ supprimé** : une course de l’heure à venir d’un arrêt suivi est supprimée, ou ne dessert pas l’arrêt.
- **QUB : ligne perturbée** : une ligne suivie devient perturbée ou très perturbée.
- **QUB : fin de perturbation** : plus aucune perturbation en cours sur la ligne.
- **QUB : nouveau message trafic** : QUB publie une alerte sur une ligne suivie, en cours ou à venir.

Chacun donne une phrase toute prête, `{{triggerEvent.data.summary}}`, et ses valeurs (ligne, destination, heure, retard, titre, texte, début et fin…). Les actions **QUB : prochains départs** et **QUB : trafic d’une ligne** renvoient le même genre de valeurs, à mettre dans un message ou à tester dans une condition.

Exemples :

- Quand le bus A vers Kerjestin part de Résistance dans 10 minutes → passer la lampe de l’entrée en vert.
- Quand un départ de votre arrêt est supprimé, ou que la ligne A est déviée → envoyer le résumé sur votre téléphone avant de partir.
- Chaque jour de semaine à 7 h 30 → lire les prochains départs de votre arrêt et les faire annoncer par l’enceinte de la cuisine.

### Transport

Cloud uniquement : les données viennent d’internet. Les horaires une fois par jour, le temps réel de tout le réseau en une requête, les alertes toutes les 5 minutes.

## Dépannage

- **« Inconnu ou ambigu »** : utilisez **Chercher un arrêt**, puis copiez le nom exact ou un identifiant de quai (un nom présent à plusieurs endroits demande un identifiant de quai) ; pour une ligne, son nom comme sur le bus (« A », « 3 », « QUB City »).
- **« (théorique) » après un départ** : la course n’est pas encore suivie en temps réel, ou QUB ne la suit pas (les cars BreizhGo, certains circuits scolaires) ; l’heure est celle des horaires.
- **Aucun départ dans la direction saisie** : les destinations sont celles écrites sur les véhicules (« Kerjestin », « Petit Guelen », « QUIMPER Résistance ») ; videz la direction pour toutes les voir.
- **« L’open data du réseau QUB ne répond pas »** : l’intégration réessaie à chaque lecture ; en attendant, les départs viennent des horaires gardés.
- **Pour signaler un problème** : appuyez sur **Diagnostic**, puis copiez les lignes commençant par « QUB diagnostic » de l’onglet Journaux dans une issue GitHub ou une réponse sur le forum, avec les versions de Gladys et de l’intégration.
