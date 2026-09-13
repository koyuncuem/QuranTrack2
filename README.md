# Ayet — Live Quran Tracker

A Turkish-language web app that listens to Arabic Quran recitation, finds the matching ayah, and displays the Arabic text alongside the Diyanet Turkish translation.

## Features

- All 114 surahs and 6,236 ayahs bundled with the app.
- Browser microphone recognition in Arabic, including interim results.
- Automatic listening restart after normal recognition sessions end.
- Passage matching across ayah boundaries with ambiguity handling.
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

The browser speech recognition service transcribes Arabic microphone input. The matcher compares recent recognized words against the bundled Quran text. It uses recent ayah context to help resolve repeated phrases and waits for more words if no sufficiently distinct match is available. The display follows matched ayahs; it does not provide word-by-word audio alignment.

## Limitations and privacy

- This is a browser speech-recognition implementation, not a specialized Quran acoustic model.
- Recognition of every passage is not guaranteed. Melodic recitation, noise, short phrases, and repeated passages can cause missed or incorrect matches.
- Text matching and display were checked during development. Real microphone accuracy has not been validated with recorded or live recitation.
- A working network connection may be required by the browser speech service. Continuous operation in the background or with the screen locked is not guaranteed.
- The app does not store audio recordings. The browser may send audio to its own speech-recognition provider.
- Quran text is bundled locally; Google Fonts is an external font request.
- This is a reading aid, not a recitation-correctness assessment or authoritative tafsir.

## Quran text sources

Downloaded from [Al Quran Cloud](https://alquran.cloud/api):

- `quran-uthmani`: displayed Arabic text.
- `quran-simple-clean`: Arabic matching text.
- `tr.diyanet`: Diyanet İşleri Turkish translation.

The data retains the upstream text, including the basmala where included in the first ayah. Translation is sourced text, not AI-generated.

No license for third-party Quran editions, translations, or fonts is granted by this package. Review their applicable terms before redistribution. No software license has been selected for this repository; add your preferred license if you intend to grant reuse permissions.
