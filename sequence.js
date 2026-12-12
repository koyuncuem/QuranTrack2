// Keep the current verse in slot 1, even at the two ends of the Quran.
export function verseWindow(data, s, v) {
  const chapter=data[s-1];
  const previous=v>1 ? chapter : data[s-2];
  const next=v<chapter.ayahs.length ? chapter : data[s];
  return [
    {chapter:previous, verse:v>1 ? chapter.ayahs[v-2] : previous?.ayahs.at(-1), label:'ÖNCEKİ AYET'},
    {chapter, verse:chapter.ayahs[v-1], label:'MEVCUT AYET'},
    {chapter:next, verse:v<chapter.ayahs.length ? chapter.ayahs[v] : next?.ayahs[0], label:'SONRAKİ AYET'}
  ];
}
