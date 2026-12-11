# Chess Screenshot Analyzer and Coach

Upload a screenshot of a chess position, let the app recognize the pieces, and get the best move from Stockfish. Everything runs **locally in your browser**: no server, no account, no upload, no tracking. It works on a phone (Safari, Chrome) and on a desktop.

Two tools in one static site:

- **Analyzer** (`/`): upload a screenshot, get the position and the best move.
- **Coach** (`/coach/`): play against Stockfish that adapts to your level, get every move rated like on Chess.com or Lichess, review your games, and train on your own mistakes. You can also import your Chess.com games.

![screenshot of the analyzer](docs/app.png)

> Use it to analyze, study and review. Engine help during a live online game counts as cheating on Lichess and Chess.com and gets you banned.

## Try it

Open the hosted version: **https://a555ferrari.github.io/Chess-Screenshot-Analyser-/** (GitHub Pages).

Or run it yourself:

```bash
git clone https://github.com/A555Ferrari/Chess-Screenshot-Analyser-.git
cd Chess-Screenshot-Analyser-
python3 -m http.server 8000
# open http://localhost:8000
```

It must be served over HTTP (not opened as a `file://` page) because the browser loads the model and the engine as separate files.

## How to use it

1. **Pick a screenshot** (or drop or paste one).
2. **Mark the board.** Drag the yellow square over the board and resize it with the corner handle. The tighter it sits on the board, the better the recognition.
3. **Check the position.** The recognition can be wrong. Pick a piece in the palette and tap a square to fix it, or pick the cross to clear a square. Set who is to move, and whether Black is at the bottom of your screenshot.
4. **Press "Besten Zug berechnen".** You get the best move, the evaluation and two more lines. The best move is drawn as an arrow on the board.

The recognition guesses the board orientation from where the pawns stand. If it is wrong, switch "Brett im Screenshot" by hand.

Under "Weitere Optionen" you can set castling rights, copy the FEN, paste your own FEN, or open the position on Lichess.

## How it works

```
screenshot ──► crop to the board ──► find grid lines (Sobel) ──► 64 tiles
                                                                    │
                          ONNX CNN (onnxruntime-web) classifies ◄───┘
                                                │
                       FEN ──► chess.js (validation, SAN) ──► Stockfish (Web Worker)
```

- **Recognition:** the piece classifier of [chessvision](https://github.com/harshitpawar64/chessvision), a small convolutional network exported to ONNX and run with [onnxruntime-web](https://github.com/microsoft/onnxruntime). It classifies each of the 64 squares and reports how sure it is; unsure squares get an orange frame. The grid lines are found with the Sobel code from [ChessboardFenTensorflowJs](https://github.com/Elucidation/ChessboardFenTensorflowJs).
- **Engine:** [stockfish.js](https://github.com/nmrugg/stockfish.js) (Stockfish 10) in a Web Worker. The WebAssembly build is used when possible, with an asm.js fallback.
- **Rules:** [chess.js](https://github.com/jhlywa/chess.js) validates the position and turns engine moves into readable notation.

## The Coach

Open `coach/` (hosted: https://a555ferrari.github.io/Chess-Screenshot-Analyser-/coach/).

| Tab | What it does |
|---|---|
| **Spielen** | Play against Stockfish. The opponent starts at the level you pick and then adapts after every game: wins make it stronger, losses weaker (levels 1 to 10, or fix a level by hand). With "Coach live" on, each of your moves is rated right away with a short explanation, and an evaluation bar shows who is better. There are hints, take-back, promotion choice, tap and drag input. |
| **Auswertung** (after a game) | Accuracy for both sides, count of best moves, inaccuracies, mistakes and blunders, an evaluation graph, a move-by-move replay with the better move drawn as an arrow, key moments, and tips based on your typical mistakes. |
| **Statistik** | Games, wins, draws, losses, accuracy over time, and your most frequent mistake patterns (hanging pieces, missed tactics, opening, king safety, endgame, allowed or missed mates). |
| **Üben** | Puzzles built from your own mistakes: the position before your error, find the better move. |
| **Import** | Load your latest Chess.com games by username (public Chess.com API, called directly from your browser) and rate them with the same analysis. Sort by Chess.com accuracy to find your best games. Or paste any PGN. |

How the rating works: the engine evaluates the position before and after each move (about 0.6 s each, three lines). The loss in win probability decides the class, using the same win-probability and accuracy formulas as Lichess. "Starker Zug" is the only good move in a position. The mistake patterns are simple rules (for example: the engine's reply wins a piece = "hanging piece"), not a deep understanding, so treat the tips as pointers.

The opponent is weakened by limiting search depth and by sampling among the engine's top five moves, with more randomness at lower levels. It plays human-like mistakes, but not exactly like a human of that rating.

### Privacy: where your games are stored

Your games, statistics and puzzles live **only in your browser** (`localStorage`). They are not in this repository, not on GitHub and not on any server. Clearing your browser data deletes them. Under "Statistik > Daten" you can back them up to a file, load a backup, and delete everything. Chess.com is only contacted when you press "Laden" in the import tab.

If you want an AI assistant such as Claude to look at your games, press **"Für Claude kopieren"** and paste the text into the chat. The assistant cannot read your browser data by itself. The `.gitignore` of this repository excludes exports (`games/`, `*.pgn`, `schach-coach-*.json`) so you do not publish them by accident.

### Limits

- Tested in desktop Chrome (headless) only: a full game with live rating, review, statistics, puzzles, and the import with a simulated Chess.com answer. Safari and iPhone are untested.
- The real Chess.com API was not called during testing. If the import fails, check the username and that the browser allows requests to `api.chess.com`.
- The evaluation uses Stockfish 10 at a short time limit, so a rating can differ from Chess.com's game review. "Brillant" is approximated: a near-best move that offers a piece (it can be captured with a material gain of 2 or more) in a position that is not already won. Chess.com's own rule is not public, so some moves will differ.
- A game in progress is lost when you reload the page.
- Only normal chess (no variants) is imported, from the last two months.

## Known limits

Please read this before you trust a move.

- **Recognition is good, not perfect.** On three test screenshots (Chess.com app with green board, Lichess app with brown board, and a Chess.com board seen from Black) every square was recognized correctly. Unusual piece sets, themes with strong highlights or very small boards can still go wrong. Always compare the recognized board with your screenshot, and watch the orange frames.
- **Board orientation is a guess.** The app guesses from the pawns whether Black is at the bottom. In endgames with few pawns this is often wrong. Switch "Brett im Screenshot" by hand if the board looks upside down.
- **The board must be cropped.** The detector assumes the board is centered and fills the crop. That is why step 2 exists.
- **Not recognized:** side to move, castling rights, en passant. You set them by hand. Without castling rights the engine never suggests castling.
- **Engine strength:** Stockfish 10 is far stronger than any human, but it is not the newest version. The WebAssembly build is single threaded, so on a phone give it 5 to 10 seconds.
- **Not tested on every device.** It was tested in desktop Chrome (headless) with three real screenshots. Safari on iPhone should work but is untested.

Ideas: read the coordinate labels to detect the orientation reliably, detect the board automatically instead of asking for a crop, and add a newer Stockfish. Pull requests are welcome.

## Project layout

```
index.html        analyzer page
style.css         layout and theme (light and dark)
app.js            crop tool, board editor, engine control
coach/            coach page: index.html, coach.js (game flow, UI), review.js (move rating,
                  mistake patterns, opponent strength), store.js (local storage, export),
                  engine.js (Stockfish worker queue), board.js (board UI), pieces.css
vendor/           third-party code and the recognition model (see THIRD_PARTY.md)
docs/             images for this README
```

## License

GPL-3.0, see [LICENSE](LICENSE). Third-party components and their licenses are listed in [THIRD_PARTY.md](THIRD_PARTY.md).

---

# Deutsche Anleitung

**Was ist das?** Eine Webseite, die aus einem Screenshot einer Schachstellung den besten Zug berechnet. Alles passiert in deinem Browser. Dein Screenshot wird nirgends hochgeladen.

**So benutzt du es auf dem iPhone**

1. Öffne die Seite im Safari: https://a555ferrari.github.io/Chess-Screenshot-Analyser-/
2. Tippe auf **Screenshot wählen** und nimm deinen Screenshot aus den Fotos.
3. Schiebe das gelbe Quadrat genau über das Brett. Mit dem gelben Kästchen unten rechts machst du es grösser oder kleiner. Die Knöpfe darunter helfen bei der Feinarbeit.
4. Schau dir das erkannte Brett an. Stimmt eine Figur nicht, tippe unten die richtige Figur an und dann das Feld. Mit dem **✕** leerst du ein Feld.
5. Wähle, wer am Zug ist. Wenn im Screenshot Schwarz unten steht, stelle **Schwarz unten** ein. Die Seite versucht das selbst zu erkennen.
6. Tippe auf **Besten Zug berechnen**. Der Zug erscheint gross, dazu die Bewertung und ein Pfeil auf dem Brett.

**Tipps**

- Je genauer das Quadrat auf dem Brett sitzt, desto besser erkennt die Seite die Figuren.
- Orange umrandete Felder sind unsicher. Prüfe das Brett immer, bevor du dem Zug traust. Wenn das Brett auf dem Kopf steht, stelle «Brett im Screenshot» um.
- Wenn nichts passiert: Warte kurz, beim ersten Öffnen lädt die Seite zuerst das Erkennungsmodell (ca. 17 MB, einmalig).
- Plus: Du kannst die Stellung mit «Auf Lichess öffnen» auch dort weiter analysieren.

**Wichtig:** Benutze das nur zum Üben und Analysieren, nicht in laufenden Online-Partien. Dort ist Engine-Hilfe verboten und führt zum Bann.


---

## Der Schach-Coach (Deutsch)

Unter **/coach/** (https://a555ferrari.github.io/Chess-Screenshot-Analyser-/coach/) kannst du gegen Stockfish spielen, der sich an dich anpasst.

- **Spielen:** Wähle Farbe und Stufe oder lass den Coach die Stufe automatisch anpassen. Mit «Coach live» wird jeder deiner Züge sofort bewertet (Bester Zug, Gut, Ungenau, Fehler, Patzer) und erklärt. Dazu gibt es einen Bewertungsbalken, einen Tipp-Knopf und «Zug zurück».
- **Nach der Partie:** Genauigkeit für beide Seiten, Verlauf der Bewertung, alle Züge zum Durchklicken mit dem besseren Zug als Pfeil, die wichtigsten Momente und Tipps zu deinen typischen Fehlern.
- **Statistik:** Siege, Niederlagen, Genauigkeit im Verlauf und deine häufigsten Fehlerarten.
- **Üben:** Aufgaben aus deinen eigenen Fehlern.
- **Import:** Gib deinen Chess.com-Namen ein, hole deine letzten Partien und lass sie auswerten. Sortiert nach Chess.com-Genauigkeit findest du deine besten Partien. Du kannst auch ein PGN einfügen.

**Wo sind meine Daten?** Nur in deinem Browser, nicht auf GitHub. Wenn du löschst oder den Browser zurücksetzt, sind sie weg. Mach also ab und zu unter Statistik eine Sicherung. Willst du, dass Claude deine Partien anschaut, tippe auf «Für Claude kopieren» und füge den Text im Chat ein. Claude kann deine Browserdaten nicht selbst lesen.
