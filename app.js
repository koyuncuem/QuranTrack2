const $ = (id) => document.getElementById(id);
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem("qt." + k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem("qt." + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const BASMALA = "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ";

const [ref, text] = await Promise.all(["data/ref.json", "data/text.json"].map((f) => fetch(f).then((r) => r.json())));
// ayahs[i] = { surah, ayah, first, words }, with `first` the index of its first word in the whole Qur'an.
const ayahs = [], surahStart = [];
let count = 0;
for (const [surah, ayah, ids] of ref.packedAyahs) {
  if (ayah === 1) surahStart[surah] = ayahs.length;
  ayahs.push({ surah, ayah, first: count, words: ids.map((i) => ref.dict[i][0]) });
  count += ids.length;
}
surahStart[115] = ayahs.length;
const ayahAt = (word) => {
  let lo = 0, hi = ayahs.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ayahs[m].first <= word) lo = m; else hi = m - 1; }
  return lo;
};
const nameOf = (a) => `${text.names[a.surah - 1]} ${a.ayah}`;

// Reader
let shownSurah = 0, current = -1, currentWord = -1, away = false, scrolling = 0;
function showSurah(s) {
  if (s === shownSurah) return;
  shownSurah = s;
  currentWord = current = -1;
  $("welcome").hidden = true;
  const parts = [`<div class="surahHead">${s !== 1 && s !== 9 ? `<p lang="ar" dir="rtl">${BASMALA}</p>` : ""}</div>`];
  for (let i = surahStart[s]; i < surahStart[s + 1]; i++) {
    const a = ayahs[i];
    parts.push(`<article class="ayah" id="a${i}"><p class="ar" lang="ar" dir="rtl">${a.words.map((w, k) => `<span id="w${a.first + k}">${w}</span>`).join(" ")}<bdi class="num">${a.ayah}</bdi></p><p class="tr"></p></article>`);
  }
  $("page").innerHTML = parts.join("");
  for (let i = surahStart[s]; i < surahStart[s + 1]; i++) $("a" + i).lastElementChild.textContent = text.tr[s - 1][ayahs[i].ayah - 1];
}
function showWord(word, highlight = true) {
  const i = ayahAt(word), a = ayahs[i];
  showSurah(a.surah);
  if (i !== current) {
    document.querySelector(".ayah.now")?.classList.remove("now");
    document.querySelectorAll(".heard").forEach((e) => e.classList.remove("heard"));
    $("a" + i).classList.add("now");
    current = i;
    $("surahName").textContent = `${text.names[a.surah - 1]} Suresi`;
    $("ayahLabel").textContent = `${a.ayah}. ayet`;
    store.set("last", a.first);
  }
  document.querySelector(".word")?.classList.remove("word");
  for (let k = 0; k < a.words.length; k++) $("w" + (a.first + k)).classList.toggle("heard", highlight && a.first + k < word);
  if (highlight) $("w" + word).classList.add("word");
  currentWord = word;
  if (!away && settings.autoScroll) center(highlight ? $("w" + word) : $("a" + i));
}
function center(el) {
  const r = el.getBoundingClientRect(), top = 80, bottom = innerHeight - 190;
  if (r.top > top + (bottom - top) * 0.15 && r.bottom < top + (bottom - top) * 0.72) return;
  scrolling = Date.now() + 900;
  scrollTo({ top: scrollY + r.top - top - (bottom - top) * 0.3, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
for (const type of ["wheel", "touchmove"]) addEventListener(type, () => { if (active && currentWord >= 0 && settings.autoScroll) { away = true; $("recenter").hidden = false; } }, { passive: true });
$("recenter").onclick = () => { away = false; $("recenter").hidden = true; if (currentWord >= 0) center($("w" + currentWord)); };

// Settings
const settings = { size: 38, showTr: true, autoScroll: true, ...store.get("settings", {}) };
function apply() {
  document.documentElement.style.setProperty("--ar", settings.size + "px");
  document.body.classList.toggle("noTr", !settings.showTr);
  store.set("settings", settings);
}
$("size").value = settings.size; $("showTr").checked = settings.showTr; $("autoScroll").checked = settings.autoScroll;
$("size").oninput = (e) => { settings.size = +e.target.value; apply(); };
$("showTr").onchange = (e) => { settings.showTr = e.target.checked; apply(); };
$("autoScroll").onchange = (e) => { settings.autoScroll = e.target.checked; apply(); };
apply();

// Recognition
const status = (t, detail = "") => { if ($("statusText").textContent !== t) $("statusText").textContent = t; $("statusDetail").textContent = detail; };
let active = null, ready = false, log = [];
const worker = new Worker("engine/worker.js", { type: "module" });
worker.onerror = (e) => status("Tanıma motoru açılamadı", e.message ?? "");
worker.onmessage = ({ data }) => {
  if (data.type === "progress") status("Tanıma modeli iniyor", `%${Math.round(data.value * 100)}`);
  if (data.type === "ready") { ready = true; $("listen").disabled = false; status("Dinlemeye hazır"); }
  if (data.type === "error") status("Tanıma modeli yüklenemedi. Bağlantıyı kontrol edip sayfayı yenileyin.", data.message);
  if (data.type === "position" && active) position(data);
};
worker.postMessage({ type: "load" });

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function position(d) {
  if (d.log) log = d.log;
  if (d.state === "following" && d.word !== currentWord) showWord(d.word);
  if (d.phrase && d.phrase !== "Cemaat") status(d.phrase, clock(d.time));
  else if (d.state === "following") {
    status("Takip ediliyor", d.behind > 4 ? `${Math.round(d.behind)} sn geriden` : clock(d.time));
  } else if (d.state === "paused") status("Tilavet bekleniyor", clock(d.time));
  else if (d.maybe.length) status(d.maybe.map((w) => nameOf(ayahs[ayahAt(w)])).join(" veya ") + " olabilir", clock(d.time));
  else status("Okunan yer aranıyor", clock(d.time));
}

async function start(kind, open) {
  if (!ready) return;
  await stop();
  const ctx = new AudioContext();
  try {
    const { node, end } = await open(ctx);
    await ctx.audioWorklet.addModule("engine/capture.js");
    const cap = new AudioWorkletNode(ctx, "capture", { numberOfOutputs: 1 });
    const mute = new GainNode(ctx, { gain: 0 });
    node.connect(cap).connect(mute).connect(ctx.destination);
    worker.postMessage({ type: "reset" });
    log = [];
    away = false;
    let level = 0;
    cap.port.onmessage = ({ data }) => {
      let e = 0;
      for (const v of data) e += v * v;
      const db = 10 * Math.log10(e / data.length + 1e-9);
      level = Math.max(level * 0.85, Math.min(1, Math.max(0, (db + 65) / 50)));
      $("ring").style.setProperty("--level", level.toFixed(2));
      if (kind !== "file" || !$("player").paused) worker.postMessage({ type: "audio", samples: data, rate: ctx.sampleRate }, [data.buffer]);
    };
    await ctx.resume();
    active = { kind, ctx, end };
    $("listenText").textContent = "Durdur";
    status("Okunan yer aranıyor", "0:00");
    wake();
  } catch (e) {
    await ctx.close();
    const why = { NotAllowedError: "Ses izni verilmedi. Tarayıcı ayarlarından izin verip yeniden deneyin.", NotFoundError: "Mikrofon bulunamadı.", NoAudio: "Sekme seçerken \"Sekme sesini paylaş\" seçeneğini açın." };
    status(why[e.name] ?? "Ses açılamadı", why[e.name] ? "" : e.message);
  }
}
async function stop() {
  if (!active) return;
  const a = active;
  active = null;
  a.end();
  await a.ctx.close();
  lock?.release(); lock = null;
  document.body.classList.remove("playing");
  $("player").hidden = true;
  $("recenter").hidden = true;
  $("ring").style.setProperty("--level", 0);
  $("listenText").textContent = "Dinle";
  status("Durduruldu");
  if (log.length) store.set("history", [{ at: Date.now(), parts: log }, ...store.get("history", [])].slice(0, 30));
}
let lock = null;
async function wake() { try { lock = await navigator.wakeLock?.request("screen"); } catch { /* not allowed right now */ } }
document.addEventListener("visibilitychange", () => { if (active && !document.hidden) wake(); });

// The browser's voice clean-up is meant for speech and damages recitation heard across a hall.
const raw = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
const fromStream = (ctx, stream) => {
  stream.getAudioTracks()[0].addEventListener("ended", () => stop());
  return { node: ctx.createMediaStreamSource(stream), end: () => stream.getTracks().forEach((t) => t.stop()) };
};
$("listen").onclick = () => (active ? stop() : start("mic", async (ctx) => fromStream(ctx, await navigator.mediaDevices.getUserMedia({ audio: raw }))));
$("tabButton").hidden = !navigator.mediaDevices?.getDisplayMedia;
$("tabButton").onclick = () => start("tab", async (ctx) => {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { ...raw, suppressLocalAudioPlayback: false } });
  if (!stream.getAudioTracks().length) { stream.getTracks().forEach((t) => t.stop()); throw Object.assign(new Error(), { name: "NoAudio" }); }
  return fromStream(ctx, stream);
});
$("fileButton").onclick = () => $("file").click();
$("file").onchange = () => {
  const f = $("file").files[0];
  $("file").value = "";
  if (f) start("file", async (ctx) => {
    // A media element can be tied to one audio context only, so each file gets a new element.
    const old = $("player"), el = old.cloneNode();
    old.replaceWith(el);
    el.src = URL.createObjectURL(f);
    el.hidden = false;
    document.body.classList.add("playing");
    const node = ctx.createMediaElementSource(el);
    node.connect(ctx.destination);
    el.onseeked = () => worker.postMessage({ type: "reset" });
    await el.play();
    return { node, end: () => { el.pause(); URL.revokeObjectURL(el.src); } };
  });
};

// Dialogs
const fold = (s) => s.toLocaleLowerCase("tr").normalize("NFD").replace(/[\u0300-\u036f‘’'\s-]/g, "").replace(/ı/g, "i");
const go = (i) => { $("surahDialog").close(); $("historyDialog").close(); away = false; showWord(ayahs[i].first, false); if (active) worker.postMessage({ type: "seek", word: ayahs[i].first }); };
const item = (label, left, right, i) => {
  const li = document.createElement("li"), b = document.createElement("button");
  for (const [tag, t] of [["span", left], ["b", label], ["span", right]]) { const e = document.createElement(tag); e.textContent = t; b.append(e); }
  b.onclick = () => go(i);
  li.append(b);
  return li;
};
function listSurahs() {
  const q = $("surahSearch").value.trim(), m = q.match(/^(\d+)\s*[:. ]\s*(\d+)$/);
  if (m) {
    const i = surahStart[+m[1]] + +m[2] - 1;
    $("surahList").replaceChildren(...(ayahs[i]?.surah === +m[1] ? [item(nameOf(ayahs[i]), m[1], "", i)] : []));
    return;
  }
  $("surahList").replaceChildren(...text.names.flatMap((n, k) => (!q || fold(n).includes(fold(q)) || String(k + 1) === q ? [item(n, k + 1, `${surahStart[k + 2] - surahStart[k + 1]} ayet`, surahStart[k + 1])] : [])));
}
$("surahSearch").oninput = listSurahs;
$("surahButton").onclick = () => { $("surahSearch").value = ""; listSurahs(); $("surahDialog").showModal(); };
$("settingsButton").onclick = () => $("settingsDialog").showModal();
$("historyButton").onclick = () => {
  const rows = [];
  const add = (parts, when) => parts.forEach((p) => {
    const a = ayahs[p.fromAyah], b = ayahs[p.toAyah];
    const to = p.fromAyah === p.toAyah ? "" : a.surah === b.surah ? `–${b.ayah}` : ` – ${nameOf(b)}`;
    rows.push(item(nameOf(a) + to, clock(p.start), when, p.fromAyah));
  });
  if (active) add(log, "şimdi");
  for (const h of store.get("history", [])) add(h.parts, new Date(h.at).toLocaleDateString("tr", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }));
  if (!rows.length) { const li = document.createElement("li"); li.className = "empty"; li.textContent = "Henüz bir tilavet dinlenmedi."; rows.push(li); }
  $("historyList").replaceChildren(...rows);
  $("historyDialog").showModal();
};
for (const d of document.querySelectorAll("dialog")) d.addEventListener("click", (e) => { if (e.target === d) d.close(); });

if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js");
