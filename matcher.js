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

export function createMatcher(surahs) {
  const words = [], refs = [], index = new Map(), ranges = new Map();
  for (const s of surahs) for (const a of s.ayahs) {
    const start = words.length;
    normalize(a.plain).split(' ').filter(Boolean).forEach((word, wordIndex) => {
      const p = words.length; words.push(word); refs.push({surah:s.id, ayah:a.n, id:a.id, wordIndex});
      if (!index.has(word)) index.set(word, []);
      index.get(word).push(p);
    });
    ranges.set(a.id, {start, end:words.length-1});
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
  return (text, anchor=null) => {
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
  return result;
}
