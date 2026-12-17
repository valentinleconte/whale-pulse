# whale-pulse — design

*2026-12-17 · statut : approuvé le 2026-12-17*

## Intention

Une pièce audio-visuelle **vivante** qui fait *entendre* et *voir* le rythme (le « pace ») des
top traders whales sur BTC. Quand les whales s'agitent, ça accélère et ça monte en tension ;
quand elles dorment, ça respire. Ça tourne en plein écran dans un navigateur.

Derrière, tout est documenté sur un repo GitHub public : le code, la méthode, les choix et
les bugs rencontrés — dans l'esprit de `openrag-twin` / `databricks-twin` (« built to prove I
understand it, not just describe it »).

## Pourquoi Hyperliquid

Sur Hyperliquid (perps on-chain), chaque trade porte les **adresses** de l'acheteur et du
vendeur, et le classement des traders est public. On suit donc **des traders identifiés**, pas
des « whale alerts » anonymes. Tout est gratuit, sans clé API.

## Objectifs

- Temps réel : les trades BTC des whales arrivent en direct et deviennent son + image en < 1 s.
- Lisible : quelqu'un qui ne connaît pas le trading comprend « ça s'emballe / ça se calme ».
- Mode **replay** : rejouer une journée passée agitée en accéléré (démo, vidéo de pitch).
- Repo exemplaire : README « Why this exists / What I'm demonstrating / Architecture (mermaid) /
  choix techniques justifiés / mesuré pas juste affirmé », `ENGINEERING_LOG.md`, coût 0 €,
  zéro clé, démo en un clic sur GitHub Pages.

## Non-objectifs

- Pas un outil de trading, pas de signal, pas de conseil. Pas de passage d'ordre.
- Pas d'autres actifs que BTC (extensible plus tard, pas maintenant).
- Pas de backend serveur à héberger.

## Anti-objectifs (échec même si ça « marche »)

- Une cacophonie : si 200 notes tombent en 2 s et que c'est du bruit, c'est raté.
- Un dashboard déguisé : des chiffres partout, plus d'émotion.
- Une démo qui reste muette/vide quand le marché est calme.
- Des affirmations non vérifiées dans le README (ex. « suit les 50 meilleurs traders » sans
  montrer comment ils sont choisis).

## Données

| Besoin | Source (publique, sans clé) |
|---|---|
| Trades BTC en direct, avec adresses | WebSocket `wss://api.hyperliquid.xyz/ws`, canal `trades` coin `BTC` (champ `users` = [acheteur, vendeur]) |
| Liste des whales | Classement Hyperliquid (leaderboard public) → script qui produit `data/whales.json` |
| Biais long/short des whales | API `info` → `clearinghouseState` par adresse (positions), rafraîchi toutes les ~60 s |
| Liquidations | Trades de liquidation du flux + positions qui disparaissent |
| Replay d'une journée passée | API `info` → `userFillsByTime` pour chaque whale → `data/replays/<date>.json` |

**Qui est une whale :** les ~50 adresses du classement avec la plus grosse valeur de compte /
PnL **et** une activité BTC réelle sur 30 jours, + tout trade ≥ 1 M$ notionnel (whale anonyme).
Les seuils sont dans un fichier de config et documentés dans le README.

## Le rendu

**Son (Web Audio via Tone.js)**
- **Drone** de fond permanent ; son **tempo / pulsation suit le pace** (trades whales par
  minute, lissé sur une fenêtre glissante).
- Chaque trade whale = une **note** : achat → montante, vente → descendante ; taille → volume
  et gravité (gros = grave et fort).
- **Liquidation** → coup de percussion.
- **Biais long/short** agrégé → couleur harmonique (lumineux si longues, sombre si shorts).
- Garde-fou anti-cacophonie : notes quantifiées sur une grille rythmique, regroupement des
  rafales, polyphonie plafonnée.

**Image (Canvas 2D)**
- Fond noir. Le prix BTC au centre ; chaque whale = un **astre en orbite**.
- Trade → l'astre pulse et lance une onde verte (achat) ou rouge (vente), taille ∝ notionnel.
- Jauge discrète de « pace » + fil minimal des derniers trades. Rien d'autre.
- Premier clic = démarrage du son (obligation navigateur).

**Modes** : `live` (par défaut) et `replay` (choix de la date, vitesse ×10 / ×60).

## Approches considérées

1. **Page web statique (TypeScript + Vite + Tone.js + Canvas), sur GitHub Pages** — *retenue.*
   Le navigateur se connecte directement au WebSocket Hyperliquid. Démo en un clic, 0 €, zéro
   clé, facile à filmer pour le pitch. Les données « lentes » (liste des whales, replays) sont
   produites par des scripts et versionnées, rafraîchies par une GitHub Action.
2. Python (collecte) + serveur WebSocket + front. Plus proche de tes repos Python, mais il faut
   héberger un serveur → plus de friction, coût potentiel, démo moins « un clic ».
3. Outil créatif (TouchDesigner / Max/MSP). Rendu superbe, mais non reproductible par un
   visiteur du repo et difficile à documenter comme du code.

## Arborescence prévue

```
whale-pulse/
  src/            data (ws, whales, positions) · engine (pace, events) · audio · visual · replay
  scripts/        build-whales.ts · build-replay.ts
  data/           whales.json · replays/<date>.json
  communication/  pitch (vidéo/GIF captée en mode replay)
  README.md · ENGINEERING_LOG.md · CLAUDE.md
  .github/workflows/  deploy Pages + refresh whales
```

## Laissé au constructeur

Gammes et timbres exacts, palette de couleurs, formule de lissage du pace, mise en page fine.

## Mes choix (à vérifier en lisant)

- Nom du repo : `whale-pulse`.
- README en anglais comme tes autres repos (version FR possible ensuite).
- Repo public, déployé sur GitHub Pages.
- Whales = top ~50 + trades ≥ 1 M$ ; seuils ajustables.
