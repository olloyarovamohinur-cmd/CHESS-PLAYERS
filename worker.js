/*
 * CHESS PLAYERS — Stockfish Web Worker loader
 * Stockfish.js 19.0.2 Lite Single-Threaded (GPL-3.0)
 * Engine and matching WASM are loaded from jsDelivr.
 * This single-threaded build does not require cross-origin isolation.
 */
const STOCKFISH_BASE = "https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/";

self.Module = {
  locateFile: function (path) {
    return STOCKFISH_BASE + path.split("/").pop();
  },
  print: function (line) {
    self.postMessage(String(line));
  },
  printErr: function (line) {
    self.postMessage(String(line));
  }
};

self.addEventListener("error", function (event) {
  self.postMessage("worker-error " + (event.message || "Stockfish worker error"));
});

try {
  importScripts(STOCKFISH_BASE + "stockfish-19-lite-single.js");
} catch (error) {
  self.postMessage("worker-error Stockfish yuklanmadi: " + (error && error.message ? error.message : error));
}
