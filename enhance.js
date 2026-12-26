// 32 ms sine window, 50% overlap. Estimate stationary noise per frequency
// from a lower quantile and late energy from delayed smoothed power.
const N=512,H=N/2;
const win=Float32Array.from({length:N},(_,i)=>Math.sin(Math.PI*(i+.5)/N));
function fft(re,im,sign){
  for(let i=1,j=0;i<N;i++){
    let bit=H;
    for(;j&bit;bit>>=1)j^=bit;
    j^=bit;
    if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}
  }
  for(let step=1;step<N;step*=2){
    const c=Math.cos(Math.PI/step),s=sign*Math.sin(Math.PI/step);
    for(let a=0;a<N;a+=2*step){
      let x=1,y=0;
      for(let j=a;j<a+step;j++){
        const b=j+step,r=re[b]*x-im[b]*y,i=re[b]*y+im[b]*x;
        re[b]=re[j]-r;im[b]=im[j]-i;re[j]+=r;im[j]+=i;
        const next=x*c-y*s;y=x*s+y*c;x=next;
      }
    }
  }
}
export function enhance(audio){
  const out=new Float32Array(audio.length),frames=Math.ceil(audio.length/H)+1;
  const re=new Float32Array(N),im=new Float32Array(N);
  const power=Array.from({length:H+1},()=>new Float32Array(frames));
  function load(t){
    for(let i=0;i<N;i++)re[i]=(audio[(t-1)*H+i]||0)*win[i];
    im.fill(0);fft(re,im,-1);
  }
  for(let t=0;t<frames;t++){
    load(t);
    for(let k=0;k<=H;k++)power[k][t]=re[k]**2+im[k]**2;
  }
  const floor=power.map(p=>p.slice().sort()[Math.floor(frames*.16)]*5);
  const late=new Float32Array(H+1),gain=new Float32Array(H+1);
  for(let t=0;t<frames;t++){
    load(t);
    for(let k=0;k<=H;k++){
      const p=power[k];
      if(t>=4)late[k]=.89*late[k]+.11*Math.max(0,p[t-4]-floor[k]);
      const g=Math.max(.09,1-(1.3*floor[k]+.85*late[k])/(p[t]+1e-12));
      gain[k]=k<5?.03: .25*gain[k]+.75*g;
    }
    for(let i=0;i<N;i++){
      const k=Math.min(i,N-i);
      const g=(gain[k]+.25*(gain[Math.max(0,k-1)]+gain[Math.min(H,k+1)]))/1.5;
      re[i]*=g;im[i]*=g;
    }
    fft(re,im,1);
    for(let i=0;i<N;i++){
      const j=(t-1)*H+i;
      if(j>=0&&j<out.length)out[j]+=re[i]*win[i]/N;
    }
  }
  return out;
}
