// 100 ms blocks, short overlapping windows and early flush on a pause.
export function segment(report,emit){
  let blocks=[],quiet=0,active=0,since=0,peak=0;
  return block=>{
    let sum=0,clip=0;
    for(const x of block){sum+=x*x;if(Math.abs(x)>.985)clip++;}
    const rms=Math.sqrt(sum/block.length);
    peak=Math.max(rms,peak*.94);
    const voice=rms>Math.max(.001,peak*.10);
    report(rms,clip>4,block);
    blocks.push(block);
    if(blocks.length>85) blocks.shift();
    if(voice){active++;quiet=0;}else quiet++;
    since++;
    if(quiet>8){peak=rms;blocks=blocks.slice(-3);since=active=0;return;}
    if(active<7 || (since<28 && quiet!==4)) return;
    const audio=new Float32Array(blocks.length*1600);
    let max=0;
    blocks.forEach((b,i)=>{
      audio.set(b,i*1600);
      for(const x of b) max=Math.max(max,Math.abs(x));
    });
    const gain=Math.min(18,.85/max);
    for(let i=0;i<audio.length;i++) audio[i]*=gain;
    emit(audio);
    since=active=0;
  };
}

export function listenLocal(ui,mode='local'){
  let paths=['clarity','filtered','raw','echo'],first=true;
  let path=mode==='local'?paths[0]:mode,started,original=null,retry=false;
  function report(rms,clip,block){
    ui.level(rms,clip);
    ui.sampleBlock(block);
  }
  let feed,discard=false;
  let ctx,stream,worker,node,busy=false,pending,closed=false,timer,ready=false;
  function close(){
    closed=true;
    clearTimeout(timer);
    worker?.terminate();
    node?.disconnect();
    stream?.getTracks().forEach(t=>t.stop());
    ctx?.close().catch(()=>{});
    pending=null;
  }
  function fail(msg){
    if(!closed) ui.fail(msg);
  }
  function send(audio,second=false){
    if(closed)return;
    if(busy){pending=audio;return;}
    if(first&&mode==='local'){
      first=false;
      let diff=0,energy=0;
      for(let j=1;j<audio.length;j++){
        diff+=(audio[j]-audio[j-1])**2;
        energy+=audio[j]**2;
      }
      if(diff>.32**2*energy)paths=['filtered','raw','clarity','echo'];
      path=paths[0];
    }
    busy=true;
    started=performance.now();
    retry=second;
    original=mode==='local'&&!retry?audio.slice():null;
    ui.busy();
    clearTimeout(timer);
    timer=setTimeout(()=>fail('Cihaz modeli zamanında çalıştıramadı. Tarayıcı modunu deneyin.'),60000);
    worker.postMessage({audio,path},[audio.buffer]);
  }
  async function start(){
    ctx=new AudioContext({sampleRate:16000});
    await ctx.resume();
    if(closed)return;
    if(ctx.sampleRate!==16000) throw Error('AudioWorklet');
    worker=new Worker(new URL('./tilavet-worker.js?v=54',import.meta.url));
    const loadError='Model yüklenemedi. İnternet bağlantısını ve cihaz belleğini kontrol edin veya tarayıcı modunu seçin.';
    worker.onerror=()=>fail(ready?'Tilavet modeli durdu. Yeniden deneyin.':loadError);
    const watch=()=>{
      clearTimeout(timer);
      timer=setTimeout(()=>fail(loadError),120000);
    };
    watch();
    worker.onmessage=async ({data})=>{
      if(closed)return;
      if(data.error){console.warn(data.error);fail(ready?'Ses çözümlenemedi. Tarayıcı modunu deneyin.':loadError);return;}
      if(data.mb!=null){watch();ui.progress(data.mb);return;}
      clearTimeout(timer);
      if(data.ready){
        ready=true;
        ui.permission();
        try{
          let worklet=false;
          if(ctx.audioWorklet)try{
            await ctx.audioWorklet.addModule(new URL('./capture.js',import.meta.url));
            worklet=true;
          }catch(e){console.warn('AudioWorklet unavailable',e);}
          if(closed)return;
          stream=await navigator.mediaDevices.getUserMedia({audio:{
            channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false
          }});
          if(closed){stream.getTracks().forEach(t=>t.stop());return;}
          stream.getAudioTracks()[0].onended=()=>fail('Mikrofon bağlantısı kesildi.');
          await ctx.resume();
          if(closed)return;
          feed=segment(report,send);
          if(worklet){
            node=new AudioWorkletNode(ctx,'mono-capture');
            node.port.onmessage=e=>{if(!closed)feed(e.data);};
          }else{
            // Some browsers block module worklets on downloaded file URLs.
            node=ctx.createScriptProcessor(2048,1,1);
            let block=new Float32Array(1600),pos=0;
            node.onaudioprocess=e=>{
              if(closed)return;
              for(const x of e.inputBuffer.getChannelData(0)){
                block[pos++]=x;
                if(pos===1600){feed(block);block=new Float32Array(1600);pos=0;}
              }
            };
          }
          const high=ctx.createBiquadFilter();
          high.type='highpass'; high.frequency.value=85;
          ctx.createMediaStreamSource(stream).connect(high).connect(node).connect(ctx.destination);

          ui.ready();
        }catch(e){console.warn(e);fail(e.name==='NotAllowedError'?'Mikrofon izni gerekli.':'Mikrofon başlatılamadı. HTTPS veya localhost üzerinden deneyin.');}
        return;
      }
      busy=false;
      if(!discard){
        const ms=performance.now()-started;
        const hit=ui.result(data.text,data.path,ms,retry);
        if(mode==='local'&&!hit){
          path=paths[(paths.indexOf(path)+1)%paths.length];
          // A fast device can retry the same window. On slower devices,
          // alternate on the latest available audio instead of backing up.
          if(!retry&&!pending&&ms<1350&&original?.length>=48000){
            send(original,true);
            return;
          }
        }
      }
      original=null;
      discard=false;
      if(pending){const next=pending;pending=null;send(next);}
    };
    worker.postMessage({init:true});
  }
  start().catch(()=>fail('Bu cihazda ses işleme başlatılamadı. Tarayıcı modunu deneyin.'));
  close.reset=()=>{
    discard=busy;
    original=null;path=mode==='local'?paths[0]:mode;
    pending=null;
    feed=segment(report,send);
  };
  return close;
}
