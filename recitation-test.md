# Ayet live tracking test

Chrome Arabic speech recognition, direct audio stream at normal speed. Each Al-Fatihah recording starts with no selected passage. The current matcher receives interim and final transcripts. Times are measured on the audio clock at the recognition callback, before screen rendering. No physical microphone, room noise, or manual corrections.

Reference intervals are Quran.com chapter timestamps and valid word segments. A hit requires the matcher to identify the position during its reference interval for at least one 20 ms sample. The last matched ayah remains selected when a word is missed. Unmatched word updates count as blank. Word highlights expire after 10 seconds. No delay correction.

## Mishary Alafasy

[Recording](https://download.quranicaudio.com/qdc/mishari_al_afasy/murattal/1.mp3) · [Timing data](https://api.quran.com/api/v4/chapter_recitations/7/1?segments=true)

|Ayah|Time on correct ayah|Words highlighted during their interval|
|---|---|---|
|1|0.0%|0/4|
|2|54.3%|1/4|
|3|70.6%|1/2|
|4|79.8%|1/3|
|5|81.0%|1/4|
|6|77.9%|1/3|
|7|91.2%|1/9|

First matching callback at 8.64 seconds. 23 distinct word positions returned, including 17 first returned after the word ended.

## Mahmoud Khalil Al-Husary

[Recording](https://download.quranicaudio.com/qdc/khalil_al_husary/murattal/1.mp3) · [Timing data](https://api.quran.com/api/v4/chapter_recitations/6/1?segments=true)

|Ayah|Time on correct ayah|Words highlighted during their interval|
|---|---|---|
|1|0.0%|0/4|
|2|51.3%|1/4|
|3|66.4%|1/2|
|4|71.1%|1/3|
|5|75.7%|1/4|
|6|71.3%|1/3|
|7|88.3%|1/9|

First matching callback at 8.32 seconds. 23 distinct word positions returned, including 17 first returned after the word ended.

## Abdur-Rahman as-Sudais

[Recording](https://download.quranicaudio.com/qdc/abdurrahmaan_as_sudais/murattal/1.mp3) · [Timing data](https://api.quran.com/api/v4/chapter_recitations/3/1?segments=true)

|Ayah|Time on correct ayah|Words highlighted during their interval|
|---|---|---|
|1|0.0%|0/4|
|2|0.0%|0/4|
|3|0.0%|0/2|
|4|0.0%|0/3|
|5|0.0%|0/4|
|6|0.0%|0/3|
|7|0.0%|0/9|

First matching callback at 0.00 seconds. 0 distinct word positions returned, including 0 first returned after the word ended.

## v5 local mode smoke test

Chromium 138, simulated microphone, actual q8 ONNX inference. Serve cached copies of the model and runtime locally for repeatability. Concatenate EveryAyah Alafasy_128kbps files 112001.mp3 through 112004.mp3 in order, decode to mono 48 kHz WAV. Test again after this FFmpeg filter:

```
aecho=0.8:0.75:65|143|280|530:0.5|0.35|0.25|0.15,volume=0.10
```

With 2.8-second updates, both runs displayed 112:1, 112:2, 112:3, 112:4 in order. Some individual words differed, especially near window edges. Timings lagged playback. This small integration check measures verse progression only. It cannot establish word accuracy or performance in a real mosque.

## v5.1 stress test

Direct, independent 8.5 s windows at 3, 14 and 24 seconds in chapter recordings of Sudais, Alafasy and Husary (QuranicAudio QDC murattal as above). 16 kHz mono. Simulated reverberation using a 2.7 s exponential decay, a diffuse tail starting after 37.5 ms, low-passed at 3.5 kHz. Add white noise and a 115 Hz tone, high-pass at 85 Hz, then normalize each window. Run q8 WASM in Chromium with no selected verse. Score a window once if its match lands in the source chapter. Repeated wording can legitimately yield no match.

| Chapter | Tail/direct RMS | Noise and tone relative to signal SD | v5 | v5.1 direct | v5.1 filtered |
| --- | --- | --- | --- | --- | --- |
| Al-Mulk | 0.62 | 0.04 and 0.17 | 1/9 | 4/9 | 7/9 |
| Ya-Sin (held out) | 0.62 | 0.04 and 0.17 | 3/9 | 4/9 | 2/9 |
| Al-Fatihah | 1.45 | 0.16 and 0.25 | 0/9 | 0/9 | 0/9 |

These fixed paths isolate the filter and matcher. The automatic mode changes paths on misses. These are small synthetic tests of chapter acquisition, not measurements of live tracking latency, word accuracy or performance in an actual mosque. Al-Mulk was used during development. A separate live simulated microphone test checked automatic switching, stopping capture, playback duration and deletion of the 20-second sample.

## v5.2 test build

YouTube metadata searches identified candidate phone uploads (Sj3Fdyb76uA, eoXYmb2hnA4, qyi_n8MZhPk). Audio was inaccessible. No phone recordings were used in these scores.

Repeat the synthetic v5.1 fixed-window tests with the new echo path. Source chapter retrieved on 8/9 Al-Mulk and 3/9 Ya-Sin windows. In the very heavy Al-Fatihah simulation the reference WPE implementation plus filtering returned 0/9. These results compare fixed paths, not automatic mode. No new model was trained.

Run node tests/field.mjs to compare text recovery against the previous matcher with a deterministic letter substitution in eligible ayah endings. Of 5263 windows, 3965 found the target before recovery and 4269 after. No additional incorrect locks in this sample or the mixed-word controls. This measures text matching only. Run node tests/echo.mjs to check a single delayed copy of a synthetic noise burst.

## v5.3 phone recording evaluation

The [original post](https://www.islamicboard.com/threads/imaams-of-the-haramain-part-xii-ramadhan-1433-ah.134313506/page-3) identifies three Masjid al-Haram recordings from Ramadan 1433. The device labels are from that post. No audio is bundled here.

| Source | v5.1 direct | v5.2 direct | v5.3 direct | v5.3 clarity |
| --- | ---: | ---: | ---: | ---: |
| [Samsung, Al-Anbiya](https://archive.org/download/ShaikhShuraim1433/021-Al-Anbiya_1433.mp3) | 0 | 1 | 7 | 10 |
| [Nokia, first ten rakats](https://archive.org/download/ShaikhShuraim1433/3AugShuraim.mp3) | 0 | 0 | 1 | 3 |
| [Samsung, last ten rakats](https://archive.org/download/MasjidAl-haraamRecordings/16thNightLast10Rakat.mp3) | 2 | 3 | 4 | 5 |
| Later segment of the last recording, starting at 130 s | 0 | 1 | 1 | 1 |

Each row uses 12 independent searches of 8.5 seconds starting every 10 seconds, from 0 through 110 s relative to the segment. Each search starts without a location. Decode mono 16 kHz, apply second-order 85 Hz high-pass, optionally apply the two-stage clarity filter, peak normalize to 0.85 with gain capped at 18, then run browser q8 inference (64 generated tokens). Direct transcripts were reused across matcher versions. Counts reflect windows where the returned position was in a verse consistent with the recited passage. The reference is estimated using a separate Quran CTC model, verse order and source labels. No human word timestamps were available. Some windows cover multiple verses, pauses or non-recitation prayer. The final four later windows mostly cover prayer transitions. Later data was used for checking, not filter selection.

The first two recordings share part of the same recitation at an offset of approximately 58 s (energy envelope correlation). Counts are descriptive. They do not estimate accuracy on new mosques, default mode performance, word error rate or timing. In particular, the later segment is weak. The clarity filter can amplify noise. No acoustic weights changed.

Run node tests/field.mjs for matching and transition checks, and node tests/echo.mjs for signal processing. A 375-pixel Chromium simulated microphone replay of the first source also tested automatic mode with the actual model.
