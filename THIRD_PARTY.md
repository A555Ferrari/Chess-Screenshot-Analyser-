# Third-party components

All of these are vendored in `vendor/` so the app works offline and no request leaves your browser.

| Component | Version | License | Source |
|---|---|---|---|
| Board recognition model and detection code (`vendor/model/`, `filters.js`, `chessbot_tensorflow_model.js`, `chessboard_detection.js`) | 2018 | MIT | https://github.com/Elucidation/ChessboardFenTensorflowJs |
| TensorFlow.js | 0.12.5 | Apache-2.0 | https://github.com/tensorflow/tfjs |
| stockfish.js (Stockfish 10, asm.js and WebAssembly builds) | 10.0.2 | GPL-3.0 | https://github.com/nmrugg/stockfish.js |
| chess.js | 0.10.3 | BSD-2-Clause | https://github.com/jhlywa/chess.js |

The MIT license text of the recognition code is in `vendor/LICENSE-chessboard-detection-MIT.txt`.
Because Stockfish is GPL-3.0 and is distributed with this repository, the repository as a whole is licensed under GPL-3.0 (see `LICENSE`).
