// Linear PCM for an explicit, user-initiated 20 second diagnostic sample.
export function wave(samples){
  const buf=new ArrayBuffer(44+2*samples.length),v=new DataView(buf);
  function ascii(i,text){for(const c of text)v.setUint8(i++,c.charCodeAt(0));}
  ascii(0,'RIFF');v.setUint32(4,buf.byteLength-8,true);ascii(8,'WAVEfmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,16000,true);v.setUint32(28,32000,true);
  v.setUint16(32,2,true);v.setUint16(34,16,true);ascii(36,'data');
  v.setUint32(40,buf.byteLength-44,true);
  for(let i=0;i<samples.length;i++)v.setInt16(44+i*2,Math.round(32767*Math.max(-1,Math.min(1,samples[i]))),true);
  return new Blob([buf],{type:'audio/wav'});
}
export function meter(){
  const levels=[];
  return (rms,clip)=>{
    const db=Math.round(20*Math.log10(Math.max(rms,.00001)));
    levels.push(db);
    if(levels.length>50)levels.shift();
    const sorted=levels.slice().sort((a,b)=>a-b);
    const low=sorted[Math.floor(.1*levels.length)],high=sorted[Math.floor(.9*levels.length)];
    const label=clip?'Aşırı yük':high<-57?'Çok düşük':
      levels.length>=30&&high-low<7?'Sabit ses baskın olabilir':'Mikrofon';
    return {label,db};
  };
}
