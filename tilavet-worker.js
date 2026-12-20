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
      const {text}=await transcribe(data.audio,{max_new_tokens:64});
      postMessage({text});
    }
  } catch(e){postMessage({error:String(e)});}
};
