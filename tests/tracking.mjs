import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createMatcher,normalize,mapDisplayWords} from '../matcher.js';
const q=JSON.parse(fs.readFileSync(new URL('../quran.json',import.meta.url)));
const find=createMatcher(q);
let first=find('قل هو الله احد');
assert.equal(first.match?.id,6222,'locate an arbitrary passage');
assert.equal(first.scope,'all');
assert.equal(find('فباي الاء ربكما تكذبان').reason,'ambiguous');
assert.equal(find('قل اعوذ برب الناس',first.match).match,undefined,'do not jump beyond the five-ayah window');
let next=find('الله الصمد',first.match);
assert.equal(next.match?.id,6223,'track short following ayah');
assert.equal(next.scope,'nearby');
assert.equal(find('لم',next.match).match?.id,6224,'one word immediately after known position');
assert.equal(find('الناس',next.match).match,undefined,'a lone word cannot jump ahead');
assert.equal(find('قل اعوذ برب الناس').match?.surah,114,'reset permits global reacquisition');
let cross=find('مالك يوم الدين اياك نعبد واياك نستعين');
assert.equal(cross.match?.ayah,5);assert.equal(cross.match?.wordIndex,3);
assert.ok(cross.match.matchedWords.some(w=>w.ayah===4));
const a=q[1].ayahs[20], map=mapDisplayWords(a);
assert.equal(map.parts.join(''),a.ar,'retain Arabic source exactly');
assert.deepEqual(map.wordParts[0],map.wordParts[1],'joined ya ayyuha words share displayed token');
assert.ok(map.parts[map.wordParts[2][0]].includes('ٱلنَّاسُ'),'highlight after joined Uthmani words');
const fatiha=q[0].ayahs[1], fm=mapDisplayWords(fatiha);
assert.equal(normalize(fm.parts[fm.wordParts[0][0]]),'الحمد');
let sequence='قل هو الله احد الله الصمد لم يلد ولم يولد ولم يكن له كفوا احد'.split(' '), anchor=null;
for(let i=4;i<=sequence.length;i++) {
 const r=find(sequence.slice(0,i).join(' '),anchor);
 assert.ok(r.match,`incremental transcript length ${i}`);
 assert.ok(!anchor || r.match.end>=anchor.end,'forward word tracking');
 anchor=r.match;
}
assert.equal(anchor.id,6225);
const imperfect=find('مالك يوم الدين اياك كلام واياك نستعين');
assert.equal(imperfect.match?.ayah,5);
assert.ok(!imperfect.match.matchedWords.some(w=>w.id===5&&w.wordIndex===1),'do not highlight a substituted word');
const erroneous=find('قل هو الله كلام',first.match);
assert.equal(erroneous.match,undefined,'never highlight an unmatched final word');
let mappings=0;
for(const s of q)for(const a of s.ayahs)if(a.id%37===0){
 const m=mapDisplayWords(a);assert.equal(m.parts.join(''),a.ar);
 for(const inds of m.wordParts)for(const i of inds)assert.ok(normalize(m.parts[i]),'never highlight pause signs');
 mappings++;
}
console.log(`Tracking tests passed: lock, reset, short next words, boundaries, repeated phrases, progressive positions, and ${mappings} display mappings.`);
const repeated=find('فباي الاء ربكما تكذبان');
assert.equal(repeated.choices.length,31);
assert.ok(repeated.choices.every(m=>m.surah===55 && m.raw===1));
assert.equal(repeated.choices[0].ayah,13);
assert.equal(find('خلق الانسان',repeated.choices[0]).match?.ayah,14);
let checked=0;
for(const s of q) for(const a of s.ayahs) {
 const tokens=normalize(a.plain).split(' ');
 if(tokens.length<3) continue;
 const result=find(a.plain);
 assert.ok((result.choices??[result.match]).some(m=>m?.id===a.id && m.wordIndex===tokens.length-1),a.id+' missing');
 checked++;
}
console.log(checked,'full ayah lookups passed, including repeated passages.');
