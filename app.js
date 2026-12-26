import {wave,meter} from './signal.js';
import {listenLocal} from './mosque.js?v=57';
import {verseWindow} from './sequence.js';
import {prayerMatcher,createMatcher, mapDisplayWords, normalize} from './matcher.js?v=57';
const $ = id => document.getElementById(id);
let data, find, s=1, v=1, anchor=null, running=false, recognition=null;
let restart=null, stale=null, tail='', matched=false, retries=0, highlight=null, lastProcessed='';
const names="Fâtiha|Bakara|Âl-i İmrân|Nisâ|Mâide|En‘âm|A‘râf|Enfâl|Tevbe|Yûnus|Hûd|Yûsuf|Ra‘d|İbrâhim|Hicr|Nahl|İsrâ|Kehf|Meryem|Tâhâ|Enbiyâ|Hac|Mü’minûn|Nûr|Furkân|Şuarâ|Neml|Kasas|Ankebût|Rûm|Lokmân|Secde|Ahzâb|Sebe’|Fâtır|Yâsîn|Sâffât|Sâd|Zümer|Mü’min|Fussilet|Şûrâ|Zuhruf|Duhân|Câsiye|Ahkâf|Muhammed|Fetih|Hucurât|Kâf|Zâriyât|Tûr|Necm|Kamer|Rahmân|Vâkıa|Hadîd|Mücâdele|Haşr|Mümtehine|Saf|Cum‘a|Münâfikûn|Tegâbün|Talâk|Tahrîm|Mülk|Kalem|Hâkka|Meâric|Nûh|Cin|Müzzemmil|Müddessir|Kıyâmet|İnsan|Mürselât|Nebe’|Nâziât|Abese|Tekvîr|İnfitâr|Mutaffifîn|İnşikâk|Bürûc|Târık|A‘lâ|Gâşiye|Fecr|Beled|Şems|Leyl|Duhâ|İnşirâh|Tîn|Alak|Kadir|Beyyine|Zilzâl|Âdiyât|Kâria|Tekâsür|Asr|Hümeze|Fîl|Kureyş|Mâûn|Kevser|Kâfirûn|Nasr|Tebbet|İhlâs|Felak|Nâs".split("|");
const displayMaps = new Map();
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
function message(title, body) { $('status').textContent=title; $('statusText').textContent=body; }
function scopeLabel() {
  $('trackingScope').textContent=anchor ? 'Arama: bu ayet ve sonraki 5 ayet' : 'Arama: tüm Kur’an';
  $('resetTrack').disabled=!anchor;
}
function draw() {
  const surah=data[s-1];
  v=Math.max(1,Math.min(surah.ayahs.length,v));
  $('surah').value=s; $('verse').value=v; $('verse').max=surah.ayahs.length;
  $('position').textContent=`${s}:${v}`; $('counter').textContent=`${v} / ${surah.ayahs.length}`;
  $('prev').disabled=s===1&&v===1; $('next').disabled=s===114&&v===surah.ayahs.length;
  $('verses').replaceChildren(); scopeLabel();
  for(const [slot,{chapter,verse:a,label:title}] of verseWindow(data,s,v).entries()) {
    if(!a) {
      const edge=document.createElement('div');
      edge.className='boundary';
      edge.textContent=slot===0?'Kur’an’ın başlangıcı':'Kur’an’ın sonu';
      $('verses').append(edge);
      continue;
    }
    const el=document.createElement('article');
    el.className=slot===1?'ayah current':'ayah context';
    if(slot===1) el.setAttribute('aria-current','true');
    const label=document.createElement('div'); label.className='ayah-label';
    label.textContent=title+' · '+chapter.name+' '+chapter.id+':'+a.n;
    const ar=document.createElement('p'); ar.className='ar'; ar.lang='ar'; ar.dir='rtl';
    if(highlight?.id===a.id) {
      if(!displayMaps.has(a.id)) displayMaps.set(a.id,mapDisplayWords(a));
      const map=displayMaps.get(a.id), caught=new Set();
      for(const w of highlight.matchedWords) if(w.id===a.id)
        for(const p of map.wordParts[w.wordIndex]||[]) caught.add(p);
      const current=new Set(map.wordParts[highlight.wordIndex]||[]);
      map.parts.forEach((part,p)=>{
        if(!caught.has(p)) {ar.append(document.createTextNode(part));return;}
        const word=document.createElement('mark'); word.textContent=part;
        word.className=current.has(p)?'caught-word current-word':'caught-word';
        if(current.has(p)) {word.setAttribute('aria-current','true');word.title='Son yakalanan kelime';}
        ar.append(word);
      });
    } else ar.textContent=a.ar;
    const tr=document.createElement('p'); tr.className='tr'; tr.textContent=a.tr;
    el.append(label,ar,tr); $('verses').append(el);
  }
}
// Move once per verse. On long verses track the current line only as it
// leaves the central reading area, so individual words do not shake the view.
function follow(changed) {
  const id=data[s-1].ayahs[v-1].id;
  requestAnimationFrame(()=>{
    if(data[s-1].ayahs[v-1].id!==id) return;
    const card=$('verses').querySelector('.current');
    const box=card.getBoundingClientRect();
    const height=running && matchMedia('(max-width:800px)').matches
      ? $('listen').getBoundingClientRect().top-8 : window.innerHeight;
    const line=card.querySelector('.current-word')?.getBoundingClientRect();
    let delta=box.top+box.height/2-height/2;
    if(box.height>height*.8) {
      if(!changed && (!line || (line.top>height*.25 && line.bottom<height*.75))) return;
      delta=line ? line.top+line.height/2-height/2 : box.top-height*.12;
    } else if(!changed && Math.abs(delta)<32) return;
    if(Math.abs(delta)>2) window.scrollBy({top:delta,behavior:'instant'});
  });
}
function clearHighlight() { document.body.classList.remove('waiting'); highlight=null; if(data) draw(); }
let choices=[];
function offer(matches=[],suggested=false) {
  choices=matches;
  $('choices').hidden=!matches.length;
  $('candidate').replaceChildren();
  if(!matches.length) return;
  const placeholder=new Option(suggested?'Olası ayet · Seçerek doğrulayın':matches.length+' eşleşme · Ayet seçin','');
  placeholder.disabled=true;
  $('candidate').append(placeholder);
  matches.forEach((m,i)=>$('candidate').append(new Option(
    names[m.surah-1]+' · '+m.surah+':'+m.ayah+' · '+(m.wordIndex+1)+'. kelime',String(i))));
  $('candidate').value='';
}
$('candidate').onchange=()=>{
  const selected=choices[$('candidate').value];
  if(!selected) return;
  freshTranscript();
  process('',running,selected);
};
function process(text, live, selected=null, evaluated=null) {
  $('transcript').textContent=text||'—';
  const normalized=normalize(text);
  if(!selected && live && !evaluated && normalized===lastProcessed) return;
  lastProcessed=normalized;
  const result=selected ? {match:selected} : evaluated??find(text,anchor);
  offer(result.choices,result.suggested);
  if(result.match) {
    document.body.classList.remove('waiting');
    const m=result.match;
    const changed=!live || !highlight || highlight.id!==m.id;
    s=m.surah; v=m.ayah; anchor=m; highlight=m; matched=true; draw();
    follow(changed);
    $('readingState').textContent=live?'KELİME TAKİBİ':'METİNLE EŞLEŞTİ';
    message('Ayet takip ediliyor',`${data[s-1].name} · ${v}. ayet — Koyu renk: son yakalanan kelime.`);
    clearTimeout(stale);
    if(live) stale=setTimeout(()=>{
      clearHighlight(); $('readingState').textContent='SON EŞLEŞEN AYET';
      message('Dinlemeye devam ediyor','Yeni bir kelime bekleniyor. Başka bölüme geçtiyseniz tüm Kur’an’da yeniden arayın.');
    },10000);
  } else {
    if(live && highlight) {
      if(!document.body.classList.contains('waiting')) {
        clearTimeout(stale); document.body.classList.add('waiting');
        stale=setTimeout(clearHighlight,1600);
      }
    } else { clearTimeout(stale); clearHighlight(); }
    if(result.suggested){
      const m=choices[0];
      message('Olası ayet · '+names[m.surah-1]+' '+m.surah+':'+m.ayah,'İki kelime uyuşuyor. Takip için listeden doğrulayın veya dinlemeye devam edin.');
    }else message(choices.length?'Birden fazla ayet bulundu':live?'Tilavet dinleniyor':'Biraz daha metin gerekli',
      choices.length?'Listeden ayeti seçin veya birkaç kelime daha okuyun.':
      result.reason==='short'?'Birkaç belirgin Arapça kelime bekleniyor.':
      result.reason==='ambiguous'?'Bu sözler birden fazla yerde geçiyor. Birkaç kelime daha okuyun.':
      anchor?'Yakındaki ayetlerde eşleşme bekleniyor. Bölüm değiştirdiyseniz “Başka bir bölüm bul” seçeneğini kullanın.':
      'Henüz güvenilir bir eşleşme yok. Daha uzun ve net bir bölüm deneyin.');
    $('readingState').textContent=matched?'SON EŞLEŞEN AYET':'AYET ARANIYOR';
  }
}
let closeLocal;
const localMode=()=>$('mode').value!=='browser';
let recording=null,clipURL=null;
function cancelSample(){
  recording=null;
  $('sample').textContent='Örnek al';
}
function eraseSample(){
  cancelSample();
  $('player').pause();
  $('player').removeAttribute('src');
  $('player').load();
  $('saveClip').removeAttribute('href');
  if(clipURL)URL.revokeObjectURL(clipURL);
  clipURL=null;
  $('clip').hidden=true;
  $('diagnostics').hidden=!running||!localMode();
}
$('erase').onclick=eraseSample;
$('sample').onclick=()=>{
  if(recording){cancelSample();return;}
  if(!running||!localMode())return;
  eraseSample();
  recording=[];
  $('sample').textContent='İptal · 20 sn';
};
function sampleBlock(block){
  if(!recording)return;
  recording.push(block);
  if(recording.length%10===0)$('sample').textContent='İptal · '+(20-recording.length/10)+' sn';
  if(recording.length===200){
    const pcm=new Float32Array(320000);
    recording.forEach((b,i)=>pcm.set(b,1600*i));
    clipURL=URL.createObjectURL(wave(pcm));
    $('player').src=clipURL;
    $('saveClip').href=clipURL;
    $('clip').hidden=false;
    cancelSample();
    stop();
    message('Ses örneği hazır','Mikrofon kapandı. Örneği dinleyebilir, indirebilir veya silebilirsiniz.');
  }
}
window.addEventListener('pagehide',eraseSample);

const sizeMB=()=>$('mode').value==='small'?47:130;
function explainMode(){
  $('notice').textContent=localMode()?'Ses cihazda işlenir. İlk indirme yaklaşık '+sizeMB()+' MB. Wi-Fi önerilir.':'Ses tarayıcınızın konuşma hizmetine gönderilebilir.';
  message('Tilaveti dinlemeye hazır',localMode()?'Mikrofonu açın. İlk eşleşme birkaç saniye sürebilir.':'Arapça konuşma tanıma için mikrofonu açın.');
}
$('mode').onchange=explainMode;
function beginLocal(){
  $('pill').textContent='Hazırlanıyor';
  message('Tilavet modeli hazırlanıyor','İlk kullanımda yaklaşık '+sizeMB()+' MB indirilir. Mikrofon henüz kapalı.');
  const readMeter=meter();
  const engine=$('mode').value==='small'?createMatcher(data,true):find;
  const evaluatePrayer=prayerMatcher(engine);
  let misses=0,rounds=0;
  $('quality').textContent='';
  $('transcript').textContent='—';
  closeLocal=listenLocal({
    progress(mb){$('pill').textContent=mb+' MB';},
    permission(){message('Model hazır','Mikrofon erişimine izin verin.');},
    ready(){
      $('sample').disabled=false;
      $('diagnostics').hidden=false;
      $('signal').hidden=false; $('orbit').classList.add('active');
      $('pill').textContent='Dinliyor';
      message('Tilavet dinleniyor','Birkaç saniyelik ses parçaları cihazda işleniyor.');
    },
    sampleBlock,
    level(rms,clip){
      const {label,db}=readMeter(rms,clip);
      $('level').value=Math.max(0,1+db/70);
      $('signalText').textContent=label+' · '+db+' dBFS';
    },
    busy(){$('pill').textContent='İşleniyor';},
    result(text,path,ms,retry,duration){
      $('pill').textContent='Dinliyor';
      const norm=normalize(text);
      const result=evaluatePrayer(text,anchor,retry);
      const hit=Boolean(result.match||result.choices?.length);
      if(!hit&&!anchor&&result.reason!=='sparse'){
        const option=engine.suggest(text);
        if(option){result.choices=[option];result.suggested=true;}
      }
      misses=hit?0:misses+1;
      $('quality').textContent='Deneme '+(++rounds)+' · '+({clarity:'Netleştirme',echo:'Yankı azaltma',filtered:'Filtreli',raw:'Doğrudan'}[path])+' · '+duration.toFixed(1)+' sn ses · '+(ms/1000).toFixed(1)+' sn · '+(result.match?'Ayet bulundu':result.suggested?'Olası ayet':result.choices?.length?'Birden çok ayet':norm?'Eşleşmedi':'Kelime yok');
      if(norm)process(text,true,null,result);
      else {$('transcript').textContent='—';lastProcessed='';offer();message('Ses var, kelime bulunamadı','Yeni ses parçası bekleniyor.');}
      if(misses>=3&&!result.suggested)message('Ses var, ayet doğrulanamadı','Ses çubuğu yalnızca seviyeyi gösterir. 20 saniyelik ses testiyle mikrofonun ne aldığını dinleyebilirsiniz.');
      return hit;
    },
    fail(msg){stop();message('Dinleme durdu',msg);}
  },$('mode').value);
}
function stop() {
  cancelSample();
  $('sample').disabled=true;
  $('diagnostics').hidden=!clipURL;
  closeLocal?.(); closeLocal=null; $('mode').disabled=false; $('signal').hidden=true;
  offer(); running=false; document.body.classList.remove('listening'); clearTimeout(restart); clearTimeout(stale);
  if(recognition) {recognition.onend=null; recognition.abort(); recognition=null;}
  $('listen').textContent='Mikrofonu aç'; $('orbit').classList.remove('active'); $('pill').textContent='Durdu';
  clearHighlight(); $('readingState').textContent=matched?'SON EŞLEŞEN AYET':'OKUMA GÖRÜNÜMÜ';
}
function begin() {
  if(!running) return;
  if(localMode()){beginLocal();return;}
  const rec=new Speech(); recognition=rec;
  rec.lang='ar-SA'; rec.continuous=true; rec.interimResults=true; rec.maxAlternatives=1;
  let committed=0;
  rec.onstart=()=>{
    if(recognition!==rec||!running) return;
    $('pill').textContent='Dinliyor'; $('orbit').classList.add('active');
    message('Tilavet dinleniyor',anchor?'Bulunan ayetten okumaya devam edebilirsiniz.':'Herhangi bir sureden birkaç ayet okuyun veya dinletin.');
  };
  rec.onresult=e=>{
    if(!running||recognition!==rec) return;
    retries=0; let final='',interim='';
    // Rebuild this session so revised interim results never duplicate old text.
    for(let i=committed;i<e.results.length;i++) {
      if(e.results[i].isFinal) {final+=' '+e.results[i][0].transcript; committed=i+1;}
      else interim+=' '+e.results[i][0].transcript;
    }
    tail=(tail+' '+final).trim().split(/\s+/).slice(-18).join(' ');
    process((tail+' '+interim).trim().split(/\s+/).slice(-18).join(' '),true);
  };
  rec.onerror=e=>{
    if(!running||recognition!==rec) return;
    if(e.error==='no-speech') {retries=0;message('Ses bekleniyor','Mikrofon açık. Okumaya başladığınızda takip devam eder.');return;}
    stop();
    const msgs={'not-allowed':'Mikrofon izni verilmedi. Tarayıcı ayarlarından izin verip yeniden deneyin.','service-not-allowed':'Tarayıcınızın konuşma hizmeti kullanılamıyor. Chrome ile açmayı deneyin.','audio-capture':'Mikrofon bulunamadı veya başka bir uygulama tarafından kullanılıyor.','network':'Konuşma hizmetine bağlanılamadı. İnternet bağlantınızı kontrol edip yeniden deneyin.','language-not-supported':'Bu tarayıcı Arapça tanımayı desteklemiyor. Chrome ile deneyin.'};
    message('Dinleme durdu',msgs[e.error]||'Ses tanıma kesildi. Yeniden başlatmayı deneyin.');
  };
  rec.onend=()=>{
    if(running&&recognition===rec) {
      $('orbit').classList.remove('active'); $('pill').textContent='Bağlanıyor';
      if(++retries>6) {stop();message('Dinleme kesildi','Konuşma hizmeti yanıt vermiyor. Yeniden başlatmayı deneyin.');return;}
      restart=setTimeout(begin,Math.min(600*retries,3000));
    }
  };
  try {rec.start();} catch {stop();message('Mikrofon başlatılamadı','Tarayıcınızda mikrofon iznini kontrol edip tekrar deneyin.');}
}
function freshTranscript() {
  offer();
  tail=''; lastProcessed=''; retries=0; clearTimeout(stale); clearHighlight();
  $('transcript').textContent='—';
  if(running) {
    if(localMode()){closeLocal?.reset();return;}
    clearTimeout(restart);
    if(recognition) {recognition.onend=null;recognition.abort();recognition=null;}
    restart=setTimeout(begin,250);
  }
}
$('listen').onclick=()=>{
  if(running) {stop();message('Dinleme duraklatıldı','Devam etmek için mikrofonu yeniden açın.');return;}
  if(!localMode()&&!Speech) {message('Tarayıcı desteklemiyor','Canlı dinleme için bu sayfayı Chrome ile açın. Metinle eşleştirme ve okuma kullanılabilir.');return;}
  offer(); $('mode').disabled=true; running=true; document.body.classList.add('listening'); tail=''; lastProcessed=''; retries=0;
  $('listen').textContent='Dinlemeyi durdur'; $('pill').textContent='Bağlanıyor'; begin();
};
$('resetTrack').onclick=()=>{
  anchor=null; matched=false; freshTranscript(); scopeLabel();
  $('readingState').textContent='TÜM KUR’AN’DA ARANIYOR';
  message('Yeni bölüm aranıyor','Herhangi bir sureden birkaç belirgin kelime okuyun.');
};
function manual() {
  anchor={id:data[s-1].ayahs[v-1].id}; matched=false; freshTranscript();
  $('readingState').textContent='OKUMA GÖRÜNÜMÜ'; draw(); follow(true);
}
$('surah').onchange=e=>{s=Number(e.target.value);v=1;manual();};
$('verse').onchange=e=>{if(!data)return;v=Math.max(1,Math.min(data[s-1].ayahs.length,parseInt(e.target.value)||1));manual();};
function step(d) {
  if(!data) return;
  v+=d; if(v<1) {s--;v=data[s-1].ayahs.length;}
  if(v>data[s-1].ayahs.length) {s++;v=1;} manual();
}
$('prev').onclick=()=>step(-1); $('next').onclick=()=>step(1);
function preference(key,value) {
  try {
    if(value===undefined) return localStorage.getItem('ayet.'+key)==='1';
    localStorage.setItem('ayet.'+key,value?'1':'0');
  } catch {return false;}
}
function readerStyle() {
  const hidden=preference('hideMeal'), large=preference('large');
  document.body.classList.toggle('arabic-only',hidden);
  document.body.classList.toggle('large',large);
  $('meal').setAttribute('aria-pressed',String(!hidden));
  $('font').textContent=large?'A−':'A+';
  $('font').setAttribute('aria-label',large?'Arapça yazıyı küçült':'Arapça yazıyı büyüt');
}
readerStyle();
$('meal').onclick=()=>{
  const hidden=document.body.classList.toggle('arabic-only');
  $('meal').setAttribute('aria-pressed',String(!hidden));
  preference('hideMeal',hidden);
};
$('font').onclick=()=>{const large=document.body.classList.toggle('large');preference('large',large);$('font').setAttribute('aria-label',large?'Arapça yazıyı küçült':'Arapça yazıyı büyüt');$('font').textContent=large?'A−':'A+';};
$('info').onclick=()=>{$('help').hidden=!$('help').hidden;$('info').setAttribute('aria-expanded',!$('help').hidden);};
$('match').onclick=()=>{if(find){if(running)stop();process($('textInput').value,false);}};
window.addEventListener('pagehide',stop);
async function load() {
  try {
    const response=await fetch('./quran.json'); if(!response.ok) throw Error();
    data=await response.json(); data.forEach(x=>x.name=names[x.id-1]); find=createMatcher(data);
    $('surah').replaceChildren(...data.map(x=>{const o=document.createElement('option');o.value=x.id;o.textContent=`${x.id}. ${x.name}`;return o;}));
    $('surah').disabled=false; $('listen').disabled=false; draw();
    explainMode();
  } catch {
    message('Metinler yüklenemedi','Bağlantınızı kontrol edin ve tekrar deneyin.');
    $('verses').textContent='Kur’an metni yüklenemedi.'; $('listen').textContent='Yeniden yükle';
    $('listen').disabled=false; $('listen').onclick=()=>location.reload();
  }
}
load();
