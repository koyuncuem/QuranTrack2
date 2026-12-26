# Çamlıca mosque model check · v5.7

This is a small development set with overlapping clips, not an estimate of accuracy across mosques. No recordings or user transcripts are included.

## Fixed-window comparison

All five engines received the same 16 kHz mono samples (85 Hz high-pass, peak target 0.85 with gain capped at 18). Each transcript was tested independently against the v5.6 matcher with no location hint. A correct hit ends on the expected ayah. A missing or ambiguous result gets no credit. WER counts normalized word edits over 68 reference words. CER counts normalized letter edits over 325 letters excluding spaces. Both include insertions, so rates can exceed 100%. Spelling differences between Uthmani and plain Arabic and words cut at window boundaries affect these figures. The two sermon controls are excluded from error rates.

| Engine | Fussilet / 4 | Bakara / 7 | False locks / 2 controls | Word edits | Letter edits |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Quran ASR Small int8](https://huggingface.co/Abdou/quran-asr-small) | 3 | 3 | 0 | 26 | 76 |
| [FastConformer CTC int8](https://huggingface.co/mrmuminov/quran-fastconformer-ctc-ar) | 3 | 0 | 0 | 50 | 148 |
| [Whisper Base q8](https://huggingface.co/Mustanad/whisper-base-ar-quran-onnx) | 2 | 0 | 0 | 58 | 181 |
| [Whisper Tiny q8](https://huggingface.co/omartariq612/tarteel-ai-whisper-tiny-ar-quran-onnx) | 1 | 0 | 0 | 70 | 224 |
| [Wav2Vec2 CTC q4](https://huggingface.co/mostafanewir70/quran-recitation-ctc-onnx) | 0 | 0 | 1 | 60 | 152 |

Whisper used Transformers.js in Chromium with a 64-token cap. Tiny used Arabic transcription, Base used the app settings. CTC models used single-threaded ONNX Runtime CPU and greedy decoding. Timings across those runtimes are not directly comparable.

- Phone recording, Fussilet 41:30. Windows in seconds and reference word positions (1-based): 4–20 (1–7), 16–32 (7–12), 40–54 (8–14), 51–67 (13–19).
- [Bakara 2:1–5](https://www.yenisafak.com/video/gundem/cumhurbaskani-erdogandan-kuran-tilaveti-4818089). 0–16 (including basmala), 16–28, 25–39 (includes final word of verse 2), 45–60 (verse 4 words 1–9), 58–68 (verse 4 words 10–12), 69–80 (verse 5 words 1–5), 78–91 (verse 5 words 6–8).
- [Multilingual sermon](https://www.yenisafak.com/video/gundem/buyuk-camlica-camiinde-tarihi-anlar-333-hafiz-icazet-aldi-hutbe-4-dilde-yankilandi-4819178). Controls 0–18 and 20–40 seconds.

## Browser integration

Replaying the recordings as microphone input in Linux Chromium with cached runtime and model files, Small first located Fussilet 30 at about 23 seconds and reached its last word. Bakara first matched at verse 2 at about 21 seconds and progressed through verses 3, 4 and 5. The opening was missed. Repeated window hits, early predictions and pauses make per-window hit counts unsuitable as word accuracy. No physical Android device was tested.

During development a sermon quotation triggered a false lock. The final matcher requires more context for partial phrases of three words or fewer and restricts fuzzy two-word advances to the same verse. Tests include both cases. Run all regression checks with the following command.

```sh
for file in tests/*.mjs; do node "$file" || exit 1; done
```
