import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createMatcher,matchWindow,normalize} from '../matcher.js';
const q=JSON.parse(fs.readFileSync(new URL('../quran.json',import.meta.url)));
const find=createMatcher(q);
const plain=(text,anchor)=>find(text,anchor);
const refs=q.flatMap(s=>s.ayahs.map(a=>({...a,words:normalize(a.plain).split(' ')})))
let count=0,wrong=0,newWrong=0,good=0,baseGood=0,falseMatch=0
for(let [i,r] of refs.entries()){
 if(r.words.length<4)continue;
 const w=r.words.slice(-5);
 const m=w.findIndex((s,j)=>s.length>=4&&j>0&&j<w.length-1)
 if(m<0)continue;
 w[m]=w[m].slice(0,2)+'ظ'+w[m].slice(3);
 const t=w.join(' '),a=matchWindow(plain,t,null).match,b=matchWindow(find,t,null).match;
 count++;
 if(a?.id===r.id)baseGood++;
 if(b?.id===r.id)good++;
 if(b&&b.id!==r.id){wrong++;if(!a){newWrong++;if(newWrong<6)console.log(t,r.id,b.id)}}
 const mixed=w.map((x,j)=>refs[(i+j*87)%refs.length].words.at(-1)).join(' ');
 if(!matchWindow(plain,mixed,null).match&&matchWindow(find,mixed,null).match)falseMatch++;
}
console.log({count,baseGood,good,wrong,newWrong,falseMatch});
assert.equal(newWrong,0);
assert.equal(falseMatch,0);
assert.ok(good>baseGood);
const example='فأواهم فهم غافلون لقد حق القول على أكثر';
assert.equal(matchWindow(find,example,null).match?.surah,36);
assert.equal(matchWindow(find,example,{id:2}).match,undefined);
assert.equal(matchWindow(find,'فباي الاء ربكما تكذبان',null).reason,'ambiguous');

import {prayerMatcher} from '../matcher.js';
const prayer=prayerMatcher(find);
const last=find('صراط الذين انعمت عليهم غير المغضوب عليهم ولا الضالين').match;
assert.equal(last.id,7);
const chapter='يا ايها الناس اتقوا ربكم ان زلزلة الساعة شيء عظيم';
const continuation='يوم ترونها تذهل كل مرضعة عما ارضعت';
assert.equal(prayer(chapter,last).match,undefined);
assert.equal(prayer(chapter,last).match,undefined);
assert.equal(prayer(continuation,last).match?.id,2597);
const manual={id:7};
assert.equal(prayer(chapter,manual).match,undefined);
assert.equal(prayer(continuation,manual).match,undefined);
assert.equal(matchWindow(find,'الكافرين تعقلون المومنين عليما محيطا',null).match,undefined);
const partial='اقترب للناس حسابهم وهم في عفس قالوا هم ما ياتين';
assert.equal(matchWindow(find,partial,null).match?.id,2484);
assert.equal(matchWindow(find,partial,{id:100}).match,undefined);
