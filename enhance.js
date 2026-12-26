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

// Single-channel weighted prediction error. Delayed STFT frames approximate
// the late reverberant tail. Keep the first 48 ms out of the predictor.
function predictTail(r,i,x,y,floor){
  const n=r.length,k=16,d=3,offset=k+d-1;

  const stride=k+1,A=new Float64Array(stride*k),B=A.slice();
  const w=new Float64Array(n);
  {
    for(let t=0;t<n;t++){
      w[t]=r[t]*r[t]+i[t]*i[t];

    }

    for(let t=0;t<n;t++)w[t]=1/Math.max(floor,w[t]);
    A.fill(0);B.fill(0);
    // Upper triangle and right-hand side of the complex normal equations.
    for(let a=0;a<k;a++){
      for(let b=a;b<=k;b++){
        const shift=b===k?offset:b;
        let re=0,im=0;
        for(let t=0;t<n;t++){
          const ar=x[t+a],ai=y[t+a],br=x[t+shift],bi=y[t+shift];
          re+=w[t]*(ar*br+ai*bi);
          im+=w[t]*(ar*bi-ai*br);
        }
        A[a*stride+b]=re;B[a*stride+b]=im;
      }
      A[a*stride+a]+=.0005;
    }
    // Hermitian positive definite after diagonal loading.
    for(let a=0;a<k;a++){
      const row=a*stride,pivot=A[row+a];
      if(!(pivot>0))return;
      for(let j=a+1;j<=k;j++){A[row+j]/=pivot;B[row+j]/=pivot;}
      for(let b=a+1;b<k;b++){
        const re=A[row+b]*pivot,im=-B[row+b]*pivot;
        for(let j=b;j<=k;j++){
          A[b*stride+j]-=re*A[row+j]-im*B[row+j];
          B[b*stride+j]-=im*A[row+j]+re*B[row+j];
        }
      }
    }
    for(let a=k-1;a>=0;a--){
      const h=a*stride+k;
      for(let b=a+1;b<k;b++){
        const u=a*stride+b,v=b*stride+k;
        A[h]-=A[u]*A[v]-B[u]*B[v];B[h]-=B[u]*A[v]+A[u]*B[v];
      }
    }
    for(let t=0;t<n;t++){
      let re=x[t+offset],im=y[t+offset];
      for(let j=0;j<k;j++){
        const h=j*stride+k;
        re-=A[h]*x[t+j]-B[h]*y[t+j];im-=A[h]*y[t+j]+B[h]*x[t+j];
      }
      r[t]=re;i[t]=im;
    }
  }
}
export function dereverb(audio){
  if(audio.length<48000)return audio;
  const n=Math.ceil(audio.length/H)+1;
  const R=Array.from({length:H+1},()=>new Float64Array(n)),I=R.map(a=>a.slice());
  const r=new Float64Array(N),i=r.slice(),out=new Float32Array(audio.length);
  for(let t=0;t<n;t++){
    for(let j=0;j<N;j++)r[j]=(audio[(t-1)*H+j]||0)*Math.sin(Math.PI*j/N);
    i.fill(0);fft(r,i,-1);
    for(let f=0;f<=H;f++){R[f][t]=r[f];I[f][t]=i[f];}
  }
  function delayed(row){
    const copy=new Float64Array(n+18);
    copy.set(row,18);return copy;
  }
  const X=R.map(delayed),Y=I.map(delayed);
  for(let pass=0;pass<3;pass++){
    let peak=0;
    for(let f=0;f<=H;f++)for(let t=0;t<n;t++)peak=Math.max(peak,R[f][t]**2+I[f][t]**2);
    if(peak<1e-14)return audio;
    for(let f=0;f<=H;f++)predictTail(R[f],I[f],X[f],Y[f],.0005*peak+1.06242e-7);
  }
  for(let t=0;t<n;t++){
    for(let j=0;j<N;j++){
      const f=Math.min(j,N-j);
      r[j]=R[f][t];i[j]=(j>H?-1:1)*I[f][t];
    }
    fft(r,i,1);
    for(let j=0;j<N;j++){
      const p=(t-1)*H+j;
      if(p>=0&&p<out.length)out[p]+=r[j]*Math.sin(Math.PI*j/N)/N;
    }
  }
  return out;
}

// Two short pre-emphasis stages counter bass-heavy phone and PA audio.
export function clarity(x){
  const y=new Float32Array(x.length);
  let last=x[0],prev=0;
  for(let i=0;i<x.length;i++){
    const t=x[i]-.98*last;
    y[i]=t-.66*prev;
    prev=t;last=x[i];
  }
  return y;
}

// 16 kHz Kaldi-compatible log filterbank for Quran ASR Small.
const povey=Float64Array.from({length:400},(_,i)=>(.5-.5*Math.cos(2*Math.PI*i/399))**.85);
const melBanks=Array.from({length:80},(_,b)=>{
  const bins=[];
  const low=Math.log1p(20/700),high=Math.log1p(7600/700);
  for(let k=1;k<256;k++){
    const pos=(Math.log1p(k*31.25/700)-low)*81/(high-low);
    const weight=1-Math.abs(pos-b-1);
    if(weight>0)bins.push([k,weight]);
  }
  return bins;
});
export function logMel(audio){
  const n=audio.length,frames=Math.floor((n+80)/160);
  if(n<400)throw Error('Short audio');
  const values=new Float32Array(frames*80);
  const re=new Float64Array(512),im=new Float64Array(512);
  for(let t=0;t<frames;t++){
    let mean=0;
    for(let i=0;i<400;i++){
      const j=t*160+i-120;
      re[i]=audio[j<0?-1-j:j>=n?2*n-1-j:j];
      mean+=re[i];
    }
    mean/=400;
    let last=re[0]-mean;
    for(let i=0;i<400;i++){
      const x=re[i]-mean;
      re[i]=(x-.97*last)*povey[i];last=x;
    }
    re.fill(0,400);im.fill(0);fft(re,im,-1);
    for(let k=1;k<256;k++)re[k]=re[k]**2+im[k]**2;
    for(let b=0;b<80;b++){
      let power=0;
      for(const [k,w] of melBanks[b])power+=w*re[k];
      values[t*80+b]=Math.log(Math.max(2**-23,power));
    }
  }
  return values;
}

export function decodeLetters(scores){
  const tokens='_ءابتثجحخدذرزسشصضطظعغفقكلمنهوي ';
  let previous=-1,text='';
  for(let i=0;i<scores.length;i+=31){
    let id=0;
    for(let j=1;j<31;j++)if(scores[i+j]>scores[i+id])id=j;
    if(id&&id!==previous)text+=tokens[id];
    previous=id;
  }
  return text.replace(/ +/g,' ').trim();
}
