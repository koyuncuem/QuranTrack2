# QuranListener v5.7 — Live Quran Tracker

A Turkish-language web app that listens to Arabic Quran recitation, finds the matching ayah, and displays the Arabic text alongside the Diyanet Turkish translation.

## Cami mode (default)

Open via HTTPS or localhost, select **Cami · Quran ASR Small** and press **Mikrofonu aç**. Allow about 47 MB of downloads on the first run. The browser may evict its cache. Keep the screen on. A signal meter distinguishes low input from a failed transcription. Use **Tarayıcı** for the previous browser engine. Switching requires stopping first.

The default engine is [Abdou/quran-asr-small](https://huggingface.co/Abdou/quran-asr-small) (MIT, Abdeladim Fadheli), 36.1 MB int8 weights loaded directly from a pinned revision and verified before use. ONNX Runtime Web 1.22.0 runs in a dedicated worker using single-threaded WASM. The microphone stays local. The log-mel frontend uses 80 Kaldi-style filters at 16 kHz. Greedy CTC collapses consecutive tokens and removes blanks. Matching uses unvocalized Uthmani text where the display and lexical word counts agree. Audio windows grow to 16 seconds and normally update every 1.6 seconds. Initial short partial quotes require more evidence. See [the comparison](MODEL-COMPARISON.md).

### Optional Whisper modes

The Whisper worker loads Transformers.js 3.7.6 from jsDelivr and [Mustanad’s q8 ONNX conversion](https://huggingface.co/Mustanad/whisper-base-ar-quran-onnx) of Tarteel's Quran Whisper Base model from Hugging Face. Audio stays on the device in this mode. A high-pass filter, limited peak normalization and overlapping windows initially up to 8.5 seconds preserve context. The recognizer runs every 2.8 seconds during continuous speech or after a pause. A slow device may skip windows. Last-word highlighting indicates the last matched transcript position. Inferences can lag by several seconds, omit words or invent text.

In Cami mode, two consecutive exact transcript fragments can locate a unique contiguous passage in the same surah (at least two words each and 16 normalized letters total, within 15 seconds). Reprocessing the same audio does not count as a second window. With a selected verse or a tracked position, a unique short phrase of at least eight letters can also advance locally. This changes matching only. Run `node tests/fragments.mjs` to check text splits including Fussilet 41:30 and Ahkâf 46:13.

Build a downloadable file with `python3 standalone.py QuranListener-v5.7.html`. It embeds the reader and Quran data. External models and runtime still require internet. Some mobile browsers require HTTPS to access a microphone.

In Cami mode, a unique pair of long words may produce an optional verse suggestion before a position is established. The reader stays in place until the user confirms or the automatic matcher independently finds a passage.

In Whisper automatic mode, after a match on a long window, automatic mode processes the latest 15 seconds directly until five misses or a reset. Once a position is known, tracking can use two adjacent words within ten words of the cursor, up to the next verse in the same surah. A one-letter error in a long preceding word can support a nearby exact word, but only exact words are highlighted.

After two unsuccessful windows, Whisper automatic mode can use 12–24 seconds of uninterrupted audio without spectral filtering. A pause of 0.9 seconds clears the longer history. Continued misses alternate short and long windows after six failures. Fixed modes keep the original 8.5-second limit. The diagnostic line lists the input duration and processing time separately.

Whisper automatic mode starts with pre-emphasis for bass-heavy input or spectral suppression otherwise. On misses it cycles through clarity, noise suppression, direct audio and weighted prediction error plus filtering. Whisper · Ses netleştirme selects the fixed clarity path. After an automatic lock near the end of Al-Fatihah, two consecutive advancing matches in another surah can move the tracker there. The worker predicts delayed energy from 16 frames starting 48 ms in the past, using three iterations. Select Whisper · Yankı azaltma to test this path directly on windows of at least three seconds. When the first pass takes less than 1.35 seconds and there is no pending window, it can retry a window of at least three seconds once. Choose a fixed mode for comparison. The level in dBFS reflects microphone signal energy including noise. The test clip captures the 16 kHz input after the 85 Hz high-pass and before window gain and spectral filtering.

## Features

- Choose an exact occurrence of repeated passages, including the 31 repetitions in Surah Ar-Rahman.
- Turkish surah names and locally saved translation visibility and font size.

- All 114 surahs and 6,236 ayahs bundled with the app.
- Browser microphone recognition in Arabic, including interim results.
- Automatic listening restart after normal recognition sessions end.
- Passage matching across ayah boundaries with ambiguity handling.
- Once a passage is found, matching is restricted to the current ayah and the next five ayahs.
- Recognized words are highlighted in the Arabic text; the latest caught word has a darker highlight.
- **Başka bir bölüm bul** clears the tracking lock to search the whole Quran again.
- Manual surah and ayah navigation, larger Arabic text, and text matching.
- Responsive layout for phones and desktops.

## Run locally

Requires Python 3. In this folder, run:

```sh
python3 -m http.server 8000
```

Open http://localhost:8000 in a browser. Do not open index.html directly as a file: the Quran data is loaded with fetch.

Click **Mikrofonu aç** and allow microphone access. Chrome is a practical first browser to try; availability of Arabic speech recognition depends on the browser, operating system, and speech service.

No installation, build step, API key, or application server is required. A local server is only needed to serve the files.

## Upload to GitHub

1. Create a GitHub repository.
2. Extract this ZIP and upload the contents of the `ayet-quran-tracker` folder to the repository root. Upload the extracted files, not the ZIP itself.
3. Include README.md and the hidden `.gitignore` and `.nojekyll` files when using Git.

Or, from this folder:

```sh
git init -b main
git add .
git commit -m "Add Quran tracker app"
git remote add origin YOUR_GITHUB_REPOSITORY_URL
git push -u origin main
```

Replace YOUR_GITHUB_REPOSITORY_URL with the URL of your empty repository.

## Hosting

Serve the repository root using a static hosting service. The package uses relative asset paths, so it can also run under a repository subdirectory, as on GitHub Pages. For GitHub Pages configuration, see the [official documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site).

Use HTTPS for a hosted app; microphone access generally requires a secure context. Localhost is suitable for development. Original private Sites hosting identifiers, credentials, and Git history are intentionally not part of this standalone package.

## Files

- `index.html`: application interface and metadata.
- `style.css`: responsive styling; loads Amiri and DM Sans through Google Fonts.
- `app.js`: display, navigation, microphone lifecycle, and state handling.
- `matcher.js`: Arabic normalization and approximate passage matching.
- `quran.json`: Arabic, matching text, and Turkish translation, grouped by surah.
- `favicon.svg`: app icon.

## How recognition works

The selected recognition engine transcribes Arabic microphone input. The matcher first compares recent recognized words against the full bundled Quran. After a match, it searches only the current ayah and the next five; preceding words are retained solely as transcript context. Short one- or two-word phrases can advance from an established word position. Use **Başka bir bölüm bul** to release the lock when recitation jumps elsewhere. Selecting an ayah manually also narrows the search around that selection.

Recognized words are mapped to the unchanged Uthmani text, accounting for joined words and pause signs. Pale highlights show caught words in the recent phrase; the darker highlight marks the latest word. Unmatched words are not highlighted. Highlights clear when matching is lost, after ten seconds without a new transcript, or when listening stops. This is transcript-based highlighting with speech-service latency, not acoustic word timestamps.

## Limitations and privacy

- The optional browser engine uses general Arabic speech recognition.
- Recognition of every passage is not guaranteed. Melodic recitation, noise, short phrases, and repeated passages can cause missed or incorrect matches.
- A previous browser-mode [real-time test with three Al-Fatihah recordings](recitation-test.md) found 12 of 21 ayahs and 12 of 87 word positions during their reference intervals. The test used direct audio input. Physical microphone accuracy remains unverified.
- A working network connection may be required by the browser speech service. Continuous operation in the background or with the screen locked is not guaranteed.
- The optional 20-second test keeps a mono WAV in memory until deleted or the page closes. Downloading saves a separate file. Samples are never uploaded by the app. The browser may send audio to its own speech-recognition provider.
- Quran text is bundled locally; Google Fonts is an external font request.
- This is a reading aid, not a recitation-correctness assessment or authoritative tafsir.

## Quran text sources

Downloaded from [Al Quran Cloud](https://alquran.cloud/api):

- `quran-uthmani`: displayed Arabic text.
- `quran-simple-clean`: Arabic matching text.
- `tr.diyanet`: Diyanet İşleri Turkish translation.

The data retains the upstream text, including the basmala where included in the first ayah. Translation is sourced text, not AI-generated.

No license for third-party Quran editions, translations, or fonts is granted by this package. Review their applicable terms before redistribution. No software license has been selected for this repository; add your preferred license if you intend to grant reuse permissions.

## Tracking regression checks

With a current Node.js version installed, run:

```sh
node tests/tracking.mjs
node tests/sequence.mjs
node tests/mosque.mjs
```

Checks cover restricted search, global reacquisition, short following words, progressive word positions, repeated phrases, ayah boundaries, and Uthmani display mappings. These checks do not validate real microphone transcription accuracy.
