import {createHash} from 'node:crypto';
import {copyFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';

if(process.env.NEXT_PUBLIC_JOBMATCH_CLOUD==='1'||process.env.NEXT_PUBLIC_JOBMATCH_MINILM==='1'){
  const output='.next/static/jm-minilm-v1';
  const manifest=JSON.parse(await readFile(new URL('./minilm-sha256.json',import.meta.url),'utf8'));
  const model='https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2/resolve/2c4055b12046f11709e9df2c122e59ffbdc2f900/';
  const runtime='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/';
  const cache=process.env.JOBMATCH_MINILM_DIR;
  for(const [file,expected] of Object.entries(manifest)){
    const url=file.startsWith('models/')?model+file.split('/').slice(3).join('/'):runtime+file;
    let bytes;
    if(cache)bytes=await readFile(join(cache,file));
    else{
      const response=await fetch(url,{signal:AbortSignal.timeout(180000)});
      if(!response.ok)throw Error('MiniLM download failed: '+file+' '+response.status);
      bytes=Buffer.from(await response.arrayBuffer());
    }
    if(createHash('sha256').update(bytes).digest('hex')!==expected)throw Error('MiniLM checksum mismatch: '+file);
    const target=join(output,file);
    await mkdir(dirname(target),{recursive:true});
    await writeFile(target,bytes);
  }
  await copyFile('browser/model-worker.mjs',join(output,'model-worker.js'));
}
