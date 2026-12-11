# Chess Screenshot Analyzer

Upload a screenshot of a chess position, let the app recognize the pieces, and get the best move from Stockfish. Everything runs **locally in your browser**: no server, no account, no upload, no tracking. It works on a phone (Safari, Chrome) and on a desktop.

![screenshot of the app](docs/app.png)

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
index.html        page structure
style.css         layout and theme (light and dark)
app.js            crop tool, board editor, engine control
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
