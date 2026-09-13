export const normalize=s=>s.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ؤ/g,'و').replace(/ئ/g,'ي').replace(/ة/g,'ه').replace(/[^\u0621-\u063A\u0641-\u064A\s]/g,' ').replace(/\s+/g,' ').trim();
export function createMatcher(surahs){
 const words=[], refs=[],index=new Map();
 for(const s of surahs)for(const a of s.ayahs)for(const w of normalize(a.plain).split(' ')){let p=words.length; words.push(w); refs.push({surah:s.id,ayah:a.n,id:a.id});if(!index.has(w))index.set(w,[]);index.get(w).push(p);}
 return (text,anchor=null)=>{
 const ts=normalize(text).split(' ').filter(Boolean).slice(-14);if(ts.length<3)return {reason:'short'};
 // Align the most recent spoken words against overlapping Quran windows.
 const n=ts.length, starts=new Set();
 ts.forEach((w,i)=>(index.get(w)||[]).forEach(p=>{for(let d=-1;d<=1;d++)if(p-i+d>=0)starts.add(p-i+d)}));
 const best=new Map();
 for(const start of starts){
 const len=Math.min(n+2,words.length-start);let prev=Array.from({length:len+1},(_,i)=>i);
 for(let i=1;i<=n;i++){const row=[i];for(let j=1;j<=len;j++)row[j]=Math.min(prev[j]+1,row[j-1]+1,prev[j-1]+(ts[i-1]===words[start+j-1]?0:1));prev=row;}
 for(let j=Math.max(3,n-2);j<=len;j++){
 const raw=1-prev[j]/Math.max(n,j);if(raw<.72)continue;
 const ref=refs[start+j-1];const local=anchor&&ref.id>=anchor&&ref.id<=anchor+2;const score=raw+(local?.055:0);const old=best.get(ref.id);
 if(!old||old.score<score)best.set(ref.id,{...ref,score,raw});
 }
 }
 const ranked=[...best.values()].sort((a,b)=>b.score-a.score);
 if(!ranked.length||ranked[0].raw<.78)return {reason:'none'};
 if(ranked[1]&&ranked[0].score-ranked[1].score<.04)return {reason:'ambiguous'};
 return {match:ranked[0]};
 };
}
