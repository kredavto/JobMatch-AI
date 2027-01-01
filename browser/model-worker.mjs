import {env,pipeline} from './transformers.min.js';
env.allowRemoteModels=false;env.allowLocalModels=true;
env.useBrowserCache=true;
env.localModelPath='/_next/static/jm-minilm-v1/models/';
env.backends.onnx.wasm.wasmPaths=location.origin+'/_next/static/jm-minilm-v1/';
env.backends.onnx.wasm.numThreads=1;
let encoder;
const rank=async(label,facts)=>{
  encoder??=pipeline('feature-extraction','Xenova/paraphrase-multilingual-MiniLM-L12-v2',{device:'wasm',dtype:'q8',local_files_only:true});
  const extract=await encoder;
  const [query,...rows]=(await extract([label,...facts],{pooling:'mean',normalize:true})).tolist();
  const scores=rows.map(row=>row.reduce((sum,n,i)=>sum+n*query[i],0));
  return scores.indexOf(Math.max(...scores));
};
self.onmessage=async e=>{
  try{self.postMessage({index:await rank(e.data.label,e.data.facts)});}
  catch(err){self.postMessage({error:String(err).slice(0,200)});}
};
