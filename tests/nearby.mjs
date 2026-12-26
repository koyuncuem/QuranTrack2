import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createMatcher,normalize,prayerMatcher} from '../matcher.js';
const q=JSON.parse(fs.readFileSync(new URL('../quran.json',import.meta.url)));
const find=createMatcher(q);
const listen=prayerMatcher(find);
const first=listen('الله ثم استقاموا تتنزل',null).match;
assert.equal(first.surah,41);
const second=listen('تتنزل عليهم كلام غير معروف',first).match;
assert.equal(second.wordIndex,8);
const next=listen('كلام تخافوا ولا تعجلوا',second).match;
assert.equal(next.wordIndex,12);
assert.equal(listen('تخافوا ولا تعجلوا',next).match,undefined);
assert.equal(find.advance('تنزل عليهم',first)?.matchedWords.length,1);
assert.equal(find.advance('تنزل عليهم',null),undefined);
assert.equal(find.advance('تنزل عليهم',{id:first.id}),undefined);
assert.equal(find.advance('تنزل عليه',first),undefined);
assert.equal(find.advance('تخافوا ولا',next),undefined);
assert.equal(find.advance('عليهم الملائكة',next),undefined);
assert.equal(find.advance('عليهم الملائكة',first)?.wordIndex,9);
let cursor=0,correct=0,wrong=0;
for(const chapter of q)for(const verse of chapter.ayahs){
  const tokens=normalize(verse.plain).split(' ');
  if(tokens.length>=4){
    const anchor={end:cursor,id:verse.id,surah:chapter.id};
    const m=find.advance('ضجيج '+tokens.slice(1,3).join(' ')+' ضجيج',anchor);
    if(m){
      if(m.end===cursor+2)correct++;else wrong++;
    }
  }
  cursor+=tokens.length;
}
console.log({correct,wrong});
assert.equal(wrong,0);
assert.ok(correct>500);
const suggestion=find.suggest('التي يؤمنون بالغيب والصبر والصبر');
assert.equal(suggestion.surah,2);
assert.equal(suggestion.ayah,3);
assert.equal(suggestion.matchedWords.length,2);
assert.equal(prayerMatcher(find)('يؤمنون بالغيب',null).match,undefined);
assert.equal(find.suggest('الرحمن الرحيم'),undefined);
assert.equal(find.suggest('يؤمنون بالغيب تتنزل عليهم الملائكة'),undefined);
