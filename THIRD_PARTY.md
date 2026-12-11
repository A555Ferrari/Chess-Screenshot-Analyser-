# Third-party components

All of these are vendored in `vendor/` so the app works offline and no request leaves your browser.

| Component | Version | License | Source |
|---|---|---|---|
| Piece classifier `vendor/model/chess_piece_classifier.onnx` (from the `chessvision` package, v0.13.1) | 0.13.1 | GPL-3.0 | https://github.com/harshitpawar64/chessvision |
| ONNX Runtime Web (`vendor/ort/`) | 1.20.1 | MIT | https://github.com/microsoft/onnxruntime |
| Board grid detection (`vendor/filters.js`, `vendor/chessboard_detection.js`) | 2018 | MIT | https://github.com/Elucidation/ChessboardFenTensorflowJs |
| stockfish.js (Stockfish 10, asm.js and WebAssembly builds) | 10.0.2 | GPL-3.0 | https://github.com/nmrugg/stockfish.js |
| chess.js | 0.10.3 | BSD-2-Clause | https://github.com/jhlywa/chess.js |
| Chess pieces "cburnett" by Colin M.L. Burnett (`coach/pieces.css`, SVG data taken from chessground 9.2.1) | 9.2.1 | pieces: GPL-2.0-or-later / BSD / CC BY-SA 3.0; chessground: GPL-3.0-or-later | https://github.com/lichess-org/chessground |

The coach also calls the public Chess.com API (`api.chess.com`) from your browser, only when you press "Laden" in the import tab.

The MIT license text of the grid detection code is in `vendor/LICENSE-chessboard-detection-MIT.txt`.
Because Stockfish is GPL-3.0 and is distributed with this repository, the repository as a whole is licensed under GPL-3.0 (see `LICENSE`).
