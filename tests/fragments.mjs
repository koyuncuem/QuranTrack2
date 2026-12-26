import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createMatcher,prayerMatcher,normalize} from '../matcher.js';
const q=JSON.parse(fs.readFileSync(new URL('../quran.json',import.meta.url)));
const find=createMatcher(q);
const common='إن الذين قالوا ربنا الله ثم استقاموا';
for(const [suffix,surah,ayah] of [['تتنزل عليهم',41,30],['فلا خوف',46,13]]){
  const listen=prayerMatcher(find);
  assert.equal(listen(common,null).match,undefined);
  assert.equal(listen(common,null).match,undefined);
  const m=listen(suffix,null).match;
  assert.deepEqual([m.surah,m.ayah,m.matchedWords.length],[surah,ayah,2]);
}
const listen=prayerMatcher(find);
listen(common,null);
listen('',null);
assert.equal(listen('تتنزل عليهم',null).match,undefined);
assert.equal(listen('تتنزل عليهم',{id:2}).match,undefined);
const selected={id:q[40].ayahs[29].id};
assert.equal(listen('تتنزل عليهم',selected).match?.id,selected.id);
assert.equal(listen('تتنزل عليهم',null).match,undefined);
const repeated=prayerMatcher(find);
repeated('فبأي آلاء',null);
assert.equal(repeated('ربكما تكذبان',null).match,undefined);
let total=0,success=0,field=0;
for(const chapter of q)for(const a of chapter.ayahs){
  const w=normalize(a.plain).split(' ');
  for(let i=0;i+4<=w.length;i++){
    const pair=w.slice(i,i+2).join(' '),next=w.slice(i+2,i+4).join(' ');
    const check=prayerMatcher(find);
    check(pair,null);
    const m=check(next,null).match;
    total++;
    if(!m)continue;
    assert.equal(m.id,a.id);
    assert.equal(m.wordIndex,i+3);
    success++;
    if(chapter.id===41&&a.n>=30&&a.n<=36)field++;
  }
}
console.log({total,success,field});
const retry=prayerMatcher(find);
retry(common,null);
assert.equal(retry('تتنزل عليهم',null,true).match,undefined);
