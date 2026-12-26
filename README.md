# La Cave

<img src="images/couverture-carree.png" width="420" alt="La Cave">

Le suivi de vos parties de poker entre potes : caves et recaves en direct, tournois, comptes façon Tricount, stats sur l'année et album photo.

Deux façons de jouer :

- **Un téléphone pour la table** : marche tout de suite, sans compte. Tout reste dans ce navigateur.
- **Un groupe partagé** : chacun son téléphone, avec une base de données à toi (voir plus bas). Chaque groupe est privé, seuls les membres voient les parties.

## L'ouvrir

**https://evolify-artefacts.github.io/la-cave/**

Gratuit. Pas de compte, pas d'abonnement, et **pas besoin de Claude** ni d'une autre IA : un navigateur suffit.

## L'installer comme une app

L'icône carrée arrive sur l'écran d'accueil et l'appli s'ouvre en plein écran. C'est gratuit, sans magasin d'applis et sans Claude.

- **iPhone** : ouvre le lien dans Safari, puis **Partager > Sur l'écran d'accueil**.
- **Android** : ouvre le lien dans Chrome, puis **menu ⋮ > Installer l'application**.
- **Ordinateur** : dans Chrome ou Edge, icône d'installation à droite de la barre d'adresse.

## Le widget

<img src="images/widget-carre.png" width="150" alt="Widget carré"> <img src="images/widget-moyen.png" width="316" alt="Widget moyen">

**Sur un site**, le carré cliquable :

```html
<iframe src="https://evolify-artefacts.github.io/la-cave/widget/" title="La Cave" style="width:170px;height:170px;border:0"></iframe>
```

ou l'appli entière :

```html
<iframe src="https://evolify-artefacts.github.io/la-cave/" title="La Cave" style="width:100%;height:760px;border:0;border-radius:24px" allow="clipboard-write; web-share; screen-wake-lock"></iframe>
```

**En option, sur iPhone** : si tu as déjà l'appli Claude (iOS 26.4 ou plus récent), elle peut afficher un vrai widget. Télécharge `widget/widget.js` et `widget/widget.json`, joins-les à une conversation dans l'appli Claude sur l'iPhone et écris « Crée ce widget avec ces fichiers, sans rien changer ». Le petit format carré ressemble à une icône d'app et ouvre l'appli d'un appui. Sans Claude, l'icône installée plus haut ouvre l'appli de la même façon.

## En faire ta version

Pour jouer, aucun compte GitHub. Pour ta version, soit **Code > Download ZIP** (sans compte), à déposer chez l'hébergeur de ton choix, soit, avec un compte GitHub gratuit, le bouton **Use this template** en haut du dépôt, puis **Settings > Pages > Deploy from a branch > main > Save**. Ton appli est en ligne une minute plus tard. Tu peux modifier le code à la main ou avec l'IA de ton choix. Pour que le widget ouvre ta version, remplace l'adresse au début de `widget/widget.js`.

## Les images

<img src="images/ecran-1.png" width="180" alt="La table en direct"> <img src="images/ecran-2.png" width="180" alt="Le classement de l’année"> <img src="images/ecran-3.png" width="180" alt="Qui doit combien à qui"> <img src="images/ecran-4.png" width="180" alt="L’album des mains">

Dans `images/` : la couverture carrée (1080 × 1080), les captures d'écran et les trois tailles du widget. `thumb.png` est l'aperçu du lien (1200 × 630).

## Activer les groupes partagés

Il faut un projet [Supabase](https://supabase.com) (la base de données) et un hébergeur de site statique.

### 1. La base

1. Crée un projet Supabase dédié à La Cave.
2. Dans **SQL Editor**, colle tout le contenu de `supabase/schema.sql`, puis **Run** (une seule fois).
3. Dans **Authentication**, active **Allow anonymous sign-ins**.
4. Copie l'URL du projet et la clé **publishable** (ou **anon**) dans `config.js`.

La clé publishable est faite pour être visible dans le navigateur : ce sont les règles de `schema.sql` qui protègent les données. Ne mets jamais la clé secrète (`service_role`) dans ce dépôt.

### 2. Le site

Il n'y a rien à compiler : l'hébergeur sert le dossier tel quel. Laisse la commande de build vide et choisis la racine du dépôt comme dossier publié.

Pour l'aperçu du lien dans les messageries, remplace `thumb.png` par son adresse complète dans la balise `og:image` de `index.html` (par exemple `https://ton-site/thumb.png`).

### 3. Sur le téléphone

Ouvre le site, puis **Partager > Sur l'écran d'accueil**. L'icône est celle de La Cave.

Sur iPhone, l'appli ajoutée à l'écran d'accueil peut avoir son propre stockage, séparé de Safari. Ajoute donc le site à l'écran d'accueil **avant** de rejoindre un groupe, puis entre le code depuis l'icône.

## Comment c'est protégé

- Un membre ne lit que les données de ses groupes. La base refuse tout le reste.
- Une cave notée ne change plus. On peut annuler la sienne pendant 2 minutes ; ensuite, il faut l'accord d'autres joueurs.
- Corriger ou supprimer une partie clôturée demande 2 accords (1 si le groupe n'a que 2 inscrits). Les votes sont comptés par la base, pas par la page.
- Le lien d'invitation ouvre tout le groupe. Le créateur peut changer le code à tout moment.

## Limites à connaître

- L'accès est lié au navigateur, sans e-mail ni mot de passe. En cas de changement de téléphone, on rouvre le lien d'invitation et le créateur libère l'ancien nom.
- La personne qui gère le projet Supabase peut techniquement voir les données de tous les groupes.
- Sur l'offre gratuite, Supabase met en pause les projets peu actifs pendant 7 jours. On les relance depuis le tableau de bord.
- Avant une ouverture au grand public, ajoute une page de confidentialité et une protection anti-robots (Supabase recommande un CAPTCHA pour les connexions anonymes).

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `index.html` | L'appli |
| `backend.js` | Groupes, connexion, enregistrement |
| `config.js` | Les deux valeurs de ton projet Supabase |
| `supabase/schema.sql` | Tables et règles de sécurité |
| `vendor/`, `fonts/` | Bibliothèque Supabase et polices, avec leurs licences |

## Licence

[MIT](LICENSE), © 2026 Evolify : tu peux utiliser, modifier et partager cette appli, même pour un usage commercial, en gardant la mention de licence.

Supabase et les polices Bodoni Moda et Figtree gardent leur propre licence libre (fichiers `LICENSE-…` dans `vendor/` et `fonts/`).
