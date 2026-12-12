import assert from 'node:assert/strict';
import fs from 'node:fs';
import {verseWindow} from '../sequence.js';
const data=JSON.parse(fs.readFileSync(new URL('../quran.json',import.meta.url)));
const all=data.flatMap(chapter=>chapter.ayahs.map(verse=>({chapter,verse})));
all.forEach(({chapter,verse},i)=>{
  const slots=verseWindow(data,chapter.id,verse.n);
  assert.equal(slots.length,3);
  slots.forEach((slot,k)=>{
    const expected=all[i+k-1];
    assert.equal(slot.chapter,expected?.chapter);
    assert.equal(slot.verse,expected?.verse);
  });
});
console.log(all.length,'verse windows passed');
