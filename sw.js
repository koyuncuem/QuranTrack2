// Keeps the app and its model on the device so it opens in a mosque without a connection.
const VERSION = "1.0.0";
const FILES = ["./", "index.html", "style.css", "app.js", "icon.svg", "manifest.webmanifest", "data/ref.json", "data/text.json", "data/model.json",
  "engine/acoustic.js", "engine/capture.js", "engine/fbank.js", "engine/follower.js", "engine/graph.js", "engine/resample.js", "engine/tracker.js", "engine/tracker.wasm", "engine/worker.js",
  "fonts/amiri-quran.woff2", "fonts/figtree-latin-wght-normal.woff2", "fonts/figtree-latin-ext-wght-normal.woff2",
  "vendor/ort.wasm.min.mjs", "vendor/ort-wasm-simd-threaded.mjs", "vendor/ort-wasm-simd-threaded.wasm", "model/listener.onnx"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => { if (e.request.method === "GET") e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r ?? fetch(e.request))); });
