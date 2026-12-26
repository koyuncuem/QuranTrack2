const ortRoot='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const weights='https://huggingface.co/Abdou/quran-asr-small/resolve/89fa27a5f643fe6c565725f7869a7312337d9e3c/model.int8.onnx';
async function loadSmall(){
  importScripts(ortRoot+'ort.wasm.min.js');
  ort.env.wasm.numThreads=1;
  ort.env.wasm.wasmPaths=ortRoot;
  const {logMel,decodeLetters}=await import('./enhance.js?v=57');
  const response=await fetch(weights,{cache:'force-cache'});
  if(!response.ok)throw Error('Model HTTP '+response.status);
  const bytes=new Uint8Array(36081762);
  const reader=response.body.getReader();
  let offset=0,mb=0;
  while(true){
    const {done,value}=await reader.read();
    if(done)break;
    bytes.set(value,offset);offset+=value.length;
    if(offset>=1e6*(mb+1))postMessage({mb:mb=Math.floor(offset/1e6)});
  }
  if(offset!==bytes.length)throw Error('Incomplete model');
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  const hex=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
  if(hex!=='88f9df290d57b8890275d79187b77515aeeb12626a42bc76cbd0f8bfcaff00f0')throw Error('Model checksum');
  const model=await ort.InferenceSession.create(bytes,{executionProviders:['wasm']});
  return async audio=>{
    const values=logMel(audio),frames=values.length/80;
    const outputs=await model.run({
      x:new ort.Tensor('float32',values,[1,frames,80]),
      x_lens:new ort.Tensor('int64',BigInt64Array.of(BigInt(frames)),[1])
    });
    return {text:decodeLetters(outputs.log_probs.data)};
  };
}
const runtime='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js';
let transcribe;
self.onmessage=async ({data})=>{
  try {
    if(data.init){
      if(data.small){transcribe=await loadSmall();postMessage({ready:true});return;}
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
        const {enhance,dereverb,clarity}=await import('./enhance.js?v=57');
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
