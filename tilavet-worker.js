const runtime='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js';
let transcribe;
self.onmessage=async ({data})=>{
  try {
    if(data.init){
      const {pipeline,env}=await import(runtime);
      env.allowLocalModels=false;
      env.backends.onnx.wasm.numThreads=1;
      const progress=new Map();
      transcribe=await pipeline('automatic-speech-recognition','Mustanad/whisper-base-ar-quran-onnx',{
        device:'wasm',dtype:'q8',progress_callback:event=>{
          if(event.status!=='progress') return;
          progress.set(event.file,event.loaded);
          postMessage({mb:Math.floor([...progress.values()].reduce((a,b)=>a+b,0)/1e6)});
        }
      });
      postMessage({ready:true});
    } else {
      let {audio,path}=data;
      if(path!=='raw'){
        const {enhance,dereverb,clarity}=await import('./enhance.js?v=54');
        if(path==='echo'&&audio.length<48000)path='filtered';
        audio=path==='clarity'?clarity(audio):enhance(path==='echo'?dereverb(audio):audio);
        let peak=.85/18;
        for(const v of audio)peak=Math.max(peak,Math.abs(v));
        for(let i=0;i<audio.length;i++)audio[i]*=.85/peak;
      }
      const {text}=await transcribe(audio,{max_new_tokens:64});
      postMessage({text,path});
    }
  } catch(e){postMessage({error:String(e)});}
};
