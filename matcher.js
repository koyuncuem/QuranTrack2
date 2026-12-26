export const normalize = s => s.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ة/g, 'ه').replace(/[^\u0621-\u063A\u0641-\u064A\s]/g, ' ').replace(/\s+/g, ' ').trim();

// Map lexical words to the unchanged Uthmani display, including joined words
// and standalone pause signs. Character alignment avoids assuming equal counts.
export function mapDisplayWords(ayah) {
  const plain = normalize(ayah.plain).split(' ').filter(Boolean);
  const parts = ayah.ar.split(/(\s+)/);
  const source = [], target = [], sourceWord = [], targetPart = [];
  plain.forEach((word, i) => [...word].forEach(c => { source.push(c); sourceWord.push(i); }));
  parts.forEach((part, i) => [...normalize(part.replace(/\u0670/g, 'ا'))].filter(c => c !== ' ').forEach(c => { target.push(c); targetPart.push(i); }));
  const rows = Array.from({length: source.length + 1}, () => new Uint16Array(target.length + 1));
  for (let i = 0; i <= source.length; i++) rows[i][0] = i;
  for (let j = 0; j <= target.length; j++) rows[0][j] = j;
  for (let i = 1; i <= source.length; i++) for (let j = 1; j <= target.length; j++)
    rows[i][j] = Math.min(rows[i-1][j]+1, rows[i][j-1]+1, rows[i-1][j-1]+(source[i-1] === target[j-1] ? 0 : 1));
  const counts = plain.map(() => new Map());
  let i = source.length, j = target.length;
  while (i || j) {
    if (i && j && rows[i][j] === rows[i-1][j-1] + (source[i-1] === target[j-1] ? 0 : 1)) {
      if (source[i-1] === target[j-1]) { const c = counts[sourceWord[i-1]], p = targetPart[j-1]; c.set(p, (c.get(p)||0)+1); }
      i--; j--;
    } else if (i && rows[i][j] === rows[i-1][j]+1) i--;
    else j--;
  }
  return {parts, wordParts: counts.map((c, k) => {
    const entries = [...c.entries()];
    if (entries.reduce((n, [,v]) => n+v, 0) < plain[k].length * .5) return [];
    return entries.filter(([,v]) => v >= Math.min(2, plain[k].length)).map(([p]) => p);
  })};
}

export function createMatcher(surahs,uthmani=false) {
  const words = [], refs = [], index = new Map(), ranges = new Map();
  for (const s of surahs) for (const a of s.ayahs) {
    const start = words.length;
    const plain=normalize(a.plain).split(' ').filter(Boolean);
    // Small emits unvocalized Uthmani spelling. Maintain identical offsets
    // across engines where the printed text joins or splits lexical words.
    const printed=uthmani&&a.ar?normalize(a.ar.replace(/[\u0610-\u061a\u06d6-\u06ed]/g,'')).split(' '):[];
    const tokens=printed.length===plain.length?printed:plain;
    tokens.forEach((word, wordIndex) => {
      const p = words.length; words.push(word); refs.push({surah:s.id, ayah:a.n, id:a.id, wordIndex});
      if (!index.has(word)) index.set(word, []);
      index.get(word).push(p);
    });
    ranges.set(a.id, {start, end:words.length-1});
  }
  // The ASR can miss a single consonant, split a clitic or truncate the
  // window. Only exact words can vote for a location or be highlighted.
  function recover(tokens,anchor){
    const ts=tokens.slice(-14);
    if(ts.length<3||ts.join('').length>175)return;
    const locked=typeof anchor==='number'?anchor:anchor?.id;
    const cursor=anchor?.end;
    const candidates=new Map();
    for(let i=0;i<ts.length;i++){
      const postings=index.get(ts[i]);
      if(!postings||ts[i].length<3||postings.length>400)continue;
      for(const p of postings){
        if(locked&&(refs[p].id<locked-2||refs[p].id>locked+5))continue;
        for(let j=i+1;j<ts.length;j++){
          if(ts[j].length<2)continue;
          for(let k=Math.max(p+1,p+j-i-1);k<=Math.min(words.length-1,p+j-i+1);k++){
            if(words[k]!==ts[j]||refs[p].surah!==refs[k].surah)continue;
            if(locked&&(refs[k].id<locked||refs[k].id>locked+5))continue;
            if(Number.isInteger(cursor)&&k<=cursor)continue;
            if(ts[i]===ts[j]||ts[i].length+ts[j].length<7)continue;
            for(let left=0;left<=Math.min(i,2,p);left++)for(let right=0;right<=Math.min(2,ts.length-j-1,words.length-1-k);right++){
              if(i-left+ts.length-1-j-right>2)continue;
              const a=ts.slice(i-left,j+right+1).join('');
              if(a.length<13)continue;
              const b=words.slice(p-left,k+right+1).join('');
              const budget=Math.min(3,Math.floor(Math.min(a.length,b.length)*.16));
              if(Math.abs(a.length-b.length)>budget)continue;
              const edits=letterErrors(a,b,budget);
              if(edits>budget)continue;
              const exact=[refs[p]];
              if(k-p===j-i)for(let n=i+1;n<j;n++)if(ts[n]===words[p+n-i])exact.push(refs[p+n-i]);
              exact.push(refs[k]);
              const score=a.length-3*edits+exact.length;
              if(candidates.get(k)?.score>=score)continue;
              candidates.set(k,{...refs[k],end:k,score,raw:1-edits/a.length,matchedWords:exact});
            }
          }
        }
      }
    }
    const ranked=[...candidates.values()].sort((x,y)=>y.score-x.score||y.end-x.end);
    const best=ranked[0];
    if(!best||best.score<10)return;
    if(ranked.some(m=>m.score>=best.score-2&&m.id!==best.id))return;
    return best;
  }
  // Look for a distinctive phrase inside a longer, corrupted transcript.
  // Compare competing occurrences including the ones outside the current
  // chapter before selecting a global position.
  const compact=words.join('');
  const starts=new Uint32Array(words.length+1);
  for(let p=0;p<words.length;p++)starts[p+1]=starts[p]+words[p].length;
  // Fixed-size buckets avoid scanning the entire text on every partial.
  // Check the actual substring at every candidate, including collisions.
  const seedSize=7,heads=new Int32Array(1<<18).fill(-1),links=new Int32Array(compact.length);
  function bucket(s,p){
    let value=0;
    for(let j=0;j<seedSize;j++)value=(value*43+s.charCodeAt(p+j))&(heads.length-1);
    return value;
  }
  for(let p=compact.length-seedSize;p>=0;p--){
    const key=bucket(compact,p);
    links[p]=heads[key];heads[key]=p;
  }
  function locate(offset){
    let a=0,b=words.length;
    while(a+1<b){
      const mid=(a+b)>>1;
      if(starts[mid]<=offset)a=mid;else b=mid;
    }
    return a;
  }
  function phrase(tokens,anchor){
    const recent=tokens.slice(-16),input=recent.join('');
    if(input.length<13||input.length>130)return;
    const lock=typeof anchor==='number'?anchor:anchor?.id;
    const lower=lock?starts[Math.max(0,ranges.get(lock).start-16)]:0;
    const upper=lock?starts[ranges.get(Math.min(6236,lock+5)).end+1]:compact.length;
    const hits=new Map();
    // Each seed is expanded in both directions. Allow up to three letter
    // edits on either side, scoring exact contiguous text most highly.
    function extend(a,b,step){
      let best=0,length=0,edits=0;
      const valid=(x,y)=>x>=0&&x<input.length&&y>=lower&&y<upper;
      const row=new Int16Array(7),prev=new Int16Array(7);
      for(let j=0;j<7;j++)prev[j]=Math.abs(j-3);
      for(let n=1;n<=input.length&&valid(a+step*(n-1),b);n++){
        row.fill(20);
        let min=20;
        for(let j=0;j<7;j++){
          const m=n+j-3;
          if(m<0||m>0&&!valid(a,b+step*(m-1)))continue;
          const cost=m===0?n:Math.min(prev[j]+(input[a+step*(n-1)]===compact[b+step*(m-1)]?0:1),
            j>0?row[j-1]+1:20,j<6?prev[j+1]+1:20);
          row[j]=cost;min=Math.min(min,cost);
          const score=Math.min(n,m)-3*cost;
          if(cost<=3&&score>best){best=score;length=m;edits=cost;}
        }
        if(min>3)break;
        prev.set(row);
      }
      return {best,length,edits};
    }

    for(let i=0;i<=input.length-seedSize;i++){
      const seed=input.slice(i,i+seedSize);
      let count=0;
      for(let p=heads[bucket(input,i)];p>=0&&p+seedSize<=upper;p=links[p]){
        if(p<lower||!compact.startsWith(seed,p))continue;
        if(++count>100)break;
        const l=extend(i-1,p-1,-1),r=extend(i+seedSize,p+seedSize,1);
        const score=seedSize+l.best+r.best;
        if(score<13)continue;
        const start=p-l.length,stop=p+seedSize+r.length;
        let first=locate(start),last=locate(stop-1);
        if(starts[first]<start)first++;
        if(starts[last+1]>stop)last--;
        if(last-first<2||refs[first].surah!==refs[last].surah)continue;
        const matchedWords=[];
        let at=0,end=-1;
        for(let w=first;w<=last;w++){
          const j=recent.indexOf(words[w],at);
          if(j===-1)continue;
          matchedWords.push(refs[w]);at=j+1;end=w;
        }
        if(end<0||lock&&refs[end].id<lock||Number.isInteger(anchor?.end)&&end<=anchor.end)continue;
        if(hits.get(end)?.score>=score)continue;
        hits.set(end,{...refs[end],score,end,raw:1-(l.edits+r.edits)/(stop-start),matchedWords});
      }
    }
    const ranked=[...hits.values()].sort((a,b)=>b.score-a.score||b.end-a.end);
    const best=ranked[0];
    if(!best||best.matchedWords.length<3)return;
    if(ranked.some(m=>m.score>=best.score-2&&(m.id!==best.id||Math.abs(m.end-best.end)>2)))return;
    return best;
  }
  function search(text, anchor = null) {
    const ts = normalize(text).split(' ').filter(Boolean).slice(-14);
    const lockedId = typeof anchor === 'number' ? anchor : anchor?.id;
    const lock = ranges.get(lockedId), cursor = typeof anchor === 'object' ? anchor?.end : null;
    const scope = lock ? 'nearby' : 'all';
    if (!ts.length) return {reason:'short', scope};
    const lower = lock ? Math.max(0, lock.start-16) : 0;
    const upper = lock ? (ranges.get(Math.min(6236, lockedId+5))?.end ?? words.length-1) : words.length-1;
    // A lone new word is only sufficient at the already established position
    // or the immediately following word, never elsewhere in the search window.
    if (ts.length < 3) {
      if (Number.isInteger(cursor)) {
        for (const end of Array.from({length:ts.length+1}, (_,i) => cursor+ts.length-i)) {
          const start = end-ts.length+1;
          if (end <= upper && start >= lower && ts.every((w,i) => w === words[start+i]))
            return {scope, match:{...refs[end], end, raw:1, matchedWords:Array.from({length:ts.length}, (_,i) => refs[start+i])}};
        }
      }
      return {reason:'short', scope};
    }
    // Every accepted alignment ends on the spoken word. Use its postings
    // instead of expanding every occurrence of common words in the prefix.
    const n=ts.length, starts=new Set(), ends=[];
    for(const end of index.get(ts[n-1])||[]) {
      if(end>upper) break;
      if(end<lower+2 || (lock && refs[end].id<lockedId) ||
         (Number.isInteger(cursor) && end<cursor-2)) continue;
      ends.push(end);
    }
    const exact=[];
    for(const end of ends) {
      const start=end-n+1;
      if(start<lower || !ts.every((w,i)=>w===words[start+i])) continue;
      const score=1+(Number.isInteger(cursor) ? .06/(1+Math.abs(end-cursor-1)) : 0);
      exact.push({...refs[end],end,raw:1,score,matchedWords:refs.slice(start,end+1)});
    }
    // Even one edit in the longest window loses more than the proximity bonus.
    if(exact.length) return resolve(exact,scope);
    if(n<4) return {reason:'none',scope};
    for(const end of ends) {
      for(let len=Math.max(3,n-2);len<=n+2;len++) {
        const start=end-len+1;
        if(start<lower) break;
        const budget=Math.floor(.22*Math.max(n,len));
        if(Math.abs(n-len)>budget) continue;
        // Each edit can account for at most one absent input token.
        let missed=0;
        for(let i=0;i<n-1 && missed<=budget;i++) {
          let present=false;
          for(let k=Math.max(start,start+i-budget);k<=Math.min(end,start+i+budget);k++)
            if(words[k]===ts[i]) {present=true;break;}
          if(!present) missed++;
        }
        if(missed<=budget) starts.add(start);
      }
    }
    const best = new Map();
    for (const start of starts) {
      const len = Math.min(n+2, upper-start+1);
      const dp = Array.from({length:n+1}, () => new Uint8Array(len+1));
      for(let j=0;j<=len;j++) dp[0][j]=j;
      for(let i=1;i<=n;i++) { dp[i][0]=i; for(let j=1;j<=len;j++)
        dp[i][j]=Math.min(dp[i-1][j]+1,dp[i][j-1]+1,dp[i-1][j-1]+(ts[i-1]===words[start+j-1]?0:1)); }
      for(let j=Math.max(3,n-2);j<=len;j++) {
        const end=start+j-1, ref=refs[end], raw=1-dp[n][j]/Math.max(n,j);
        if(raw<.78 || ts[n-1]!==words[end] || (lock && ref.id<lockedId)) continue;
        if(Number.isInteger(cursor) && end<cursor-2) continue;
        const score=raw+(Number.isInteger(cursor) ? .06/(1+Math.abs(end-cursor-1)) : 0);
        if(best.get(end)?.score>=score) continue;
        let a=n,b=j; const matchedWords=[];
        while(a&&b) {
          const equal=ts[a-1]===words[start+b-1];
          if(dp[a][b]===dp[a-1][b-1]+(equal?0:1)) {if(equal) matchedWords.push(refs[start+b-1]);a--;b--;}
          else if(dp[a][b]===dp[a-1][b]+1) a--; else b--;
        }
        best.set(end,{...ref,end,raw,score,matchedWords:matchedWords.reverse()});
      }
    }
    return resolve([...best.values()],scope);
  }
  function resolve(ranked,scope) {
    ranked.sort((a,b)=>b.score-a.score);
    if(!ranked.length) return {reason:'none',scope};
    if(ranked[1] && ranked[0].score-ranked[1].score<.025) return {reason:'ambiguous',scope,choices:ranked.filter(m=>m.raw===1 && ranked[0].score-m.score<.025)};
    return {match:ranked[0],scope};
  };
  const find=(text, anchor=null) => {
    // Speech services sometimes separate conjunctions from their word.
    const normalized=normalize(text).replace(/(^| )(و|ف) +(?=[ا-ي])/g,'$1$2');
    const tokens=normalized.split(' ').slice(-14);
    const primary=search(tokens.join(' '),anchor);
    if(primary.match || primary.reason!=='none') return primary;
    // Discard stale context only when the new ending is exact and distinct.
    const minimum=anchor ? 4 : 6;
    for(const size of [8,6,4]){
      if(size<minimum || size>=tokens.length) continue;
      const suffix=search(tokens.slice(-size).join(' '),anchor);
      if(suffix.reason==='ambiguous') break;
      if(suffix.match?.raw===1) return suffix;
    }
    return primary;
  };
  find.recover=(ts,anchor)=>recover(ts,anchor)||phrase(ts,anchor);
  // Preserve all occurrences of a short fragment, including repeated
  // openings. A later fragment must continue it at exactly one location.
  find.fragment=(text,anchor)=>{
    const ts=normalize(text).split(' ').slice(-14);
    if(ts.length<2)return [];
    const lock=ranges.get(anchor?.id);
    const lo=lock?Math.max(lock.start,(anchor.end??lock.start)-1):0;
    const hi=lock?(ranges.get(anchor.id+5)?.end??words.length-1):words.length-1;
    const hits=[];
    for(const start of index.get(ts[0])||[]){
      const end=start+ts.length-1;
      if(end>hi)break;
      if(start<lo||!ts.every((w,i)=>words[start+i]===w))continue;
      hits.push({start,end,letters:ts.join('').length});
    }
    return hits;
  };
  find.continueFragment=(prior,current,anchor)=>{
    if(!current.length)return;
    const hit=({start,end})=>({...refs[end],end,raw:1,matchedWords:refs.slice(start,end+1)});
    // A manually selected verse or established cursor narrows the search.
    if(anchor&&current.length===1){
      const m=current[0];
      if(m.letters>=8&&(Number.isInteger(anchor.end)?
        m.end>anchor.end&&m.start<=anchor.end+5:refs[m.end].id===anchor.id))return hit(m);
    }
    if(!prior.length)return;
    const ends=new Map(prior.map(m=>[m.end,m]));
    const compatible=current.filter(m=>{
      const a=ends.get(m.start-1);
      return a&&refs[a.start].surah===refs[m.end].surah&&
        a.letters+m.letters>=16&&m.end-a.start<14;
    });
    if(compatible.length===1)return hit(compatible[0]);
  };
  // Once positioned, use short runs inside a noisy transcript. Only
  // advance to exact words. An adjacent near miss may corroborate a run.
  find.advance=(text,anchor)=>{
    const cursor=anchor?.end;
    if(!Number.isInteger(cursor)||!refs[cursor]||refs[cursor].id!==anchor.id)return;
    const ts=normalize(text).split(' ').slice(-18);
    const hits=new Map();
    const upper=Math.min(cursor+10,ranges.get(anchor.id+1)?.end??ranges.get(anchor.id).end);
    for(let k=cursor+1;k<=upper&&refs[k].surah===anchor.surah;k++){
      for(let j=1;j<ts.length;j++){
        if(ts[j]!==words[k]||ts[j].length<3)continue;
        const prev=words[k-1],heard=ts[j-1];
        const exact=prev===heard;
        const letters=prev.length+words[k].length;
        if(exact){
          if(letters<8||prev===words[k])continue;
        }else{
          if(refs[k].id!==anchor.id||k>cursor+3||letters<10||prev.length<5||words[k].length<5||
             Math.abs(heard.length-prev.length)>1||letterErrors(heard,prev,1)>1)continue;
        }
        const score=letters+(exact?4:0);
        if((hits.get(k)?.score??0)>=score)continue;
        hits.set(k,{...refs[k],end:k,score,raw:exact?1:1-1/letters,
          matchedWords:refs.slice(exact?k-1:k,k+1),offset:j-k});
      }
    }
    const candidates=[...hits.values()].sort((a,b)=>b.end-a.end);
    const best=candidates[0];
    if(!best||candidates.some(m=>m.offset!==best.offset&&m.score>=best.score-1))return;
    if(best){delete best.offset;return best;}
  };
  // An isolated pair can only be offered for explicit selection.
  find.needsContext=m=>uthmani&&m.matchedWords.length<=3&&
    (m.end!==ranges.get(m.id).end||m.matchedWords.length!==m.wordIndex+1);
  find.suggest=text=>{
    const ts=normalize(text).split(' ').slice(-18);
    let candidate;
    for(let j=1;j<ts.length;j++){
      const a=ts[j-1],b=ts[j];
      if(a===b||Math.min(a.length,b.length)<5||a.length+b.length<12)continue;
      const hits=find.fragment(a+' '+b,null);
      if(hits.length!==1)continue;
      const {start,end}=hits[0];
      if(refs[start].id!==refs[end].id)continue;
      if(candidate&&candidate.id!==refs[end].id)return;
      candidate={...refs[end],end,raw:1,matchedWords:refs.slice(start,end+1)};
    }
    return candidate;
  };
  return find;
}

// A live audio window can cut through the last word. Keep only a unique
// exact prefix, never highlight the incomplete word or resolve a tie.
export function matchWindow(find,text,anchor){
  const result=find(text,anchor);
  if(result.reason!=='none')return result;
  const words=normalize(text).split(' ');
  // Boundaries may be partial. Only trim a small number of edge
  // tokens, retain at least three exact words, and reject conflicting loci.
  const hits=[];
  for(let left=0;left<=2;left++)for(let right=0;right<=2;right++){
    if(!left&&!right || left+right>3)continue;
    const span=words.slice(left,words.length-right);
    if(span.length<3||(span.length===3&&span.join('').length<12))continue;
    const candidate=find(span.join(' '),anchor);
    if(candidate.reason==='ambiguous'&&candidate.choices?.length)continue;
    const m=candidate.match;
    if(!m||m.raw!==1||m.matchedWords.length!==span.length)continue;
    if(Number.isInteger(anchor?.end)&&m.end<=anchor.end)continue;
    hits.push({...m,offset:m.end+right});
  }
  if(hits.length&&hits.every(m=>m.offset===hits[0].offset)){
    hits.sort((a,b)=>b.end-a.end||b.matchedWords.length-a.matchedWords.length);
    return {match:hits[0],scope:result.scope};
  }
  const recovered=!hits.length&&find.recover?.(words,anchor);
  return recovered?{match:recovered,scope:result.scope}:result;
}

function letterErrors(a,b,limit){
  const row=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    let diagonal=row[0],best=i;
    row[0]=i;
    for(let j=1;j<=b.length;j++){
      const old=row[j];
      row[j]=Math.min(old+1,row[j-1]+1,diagonal+(a[i-1]===b[j-1]?0:1));
      diagonal=old;
      best=Math.min(best,row[j]);
    }
    if(best>limit)return best;
  }
  return row[b.length];
}

// In prayer Al-Fatihah may be followed by a passage anywhere in the Quran.
// Require two distinct, advancing positions in the same new chapter.
export function prayerMatcher(find){
  let candidate=null,previous=null,fragments=[],lastText='',lastAt=0;
  return (text,anchor,retry=false)=>{
    const now=performance.now();
    if(previous!==anchor||retry||now-lastAt>15000){candidate=null;fragments=[];}
    previous=anchor;
    lastAt=now;
    const local=matchWindow(find,text,anchor);
    // A short quotation inside ordinary speech is insufficient for a lock.
    if(!anchor&&local.match&&(find.needsContext?.(local.match)||
       (local.match.matchedWords.length<=3&&normalize(text).split(' ').length>8))){
      candidate=null;fragments=[];
      return {scope:'all',reason:'sparse'};
    }
    if(!local.match&&!local.choices?.length){
      const step=find.advance?.(text,anchor);
      if(step){candidate=null;fragments=[];return {match:step,scope:'nearby'};}
    }
    const current=local.match?[]:find.fragment?.(text,anchor)??[];
    const normalized=normalize(text);
    const joined=find.continueFragment?.(normalized===lastText?[]:fragments,current,anchor);
    fragments=current;
    lastText=normalized;
    if(joined){candidate=null;return {match:joined,scope:local.scope};}
    if(local.match||local.choices?.length||anchor?.surah!==1||anchor.ayah<5){
      candidate=null;
      return local;
    }
    const next=matchWindow(find,text,null).match;
    const before=candidate;
    candidate=null;
    if(!next||next.surah===1||next.matchedWords.length<3)return local;
    if(before?.surah===next.surah&&next.end>before.end&&next.end-before.end<=36){
      return {match:next,scope:'all'};
    }
    candidate=next;
    return local;
  };
}
