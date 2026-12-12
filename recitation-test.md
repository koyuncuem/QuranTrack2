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
