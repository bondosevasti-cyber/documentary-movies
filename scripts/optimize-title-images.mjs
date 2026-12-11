#!/usr/bin/env node
// Local-only conversion. No upload, database write, server secret or URL replacement.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const sharp=createRequire(path.join(root,'studio-prisma-web/package.json'))('sharp');
const args=process.argv.slice(2),options={};
for(let i=0;i<args.length;i++){const key=args[i];if(!['--manifest','--output','--quality','--only'].includes(key)||!args[i+1]||args[i+1].startsWith('--'))throw Error('Usage: node scripts/optimize-title-images.mjs [--manifest file] [--output directory] [--quality 1..100] [--only name.png]');options[key]=args[++i];}
const quality=Number(options['--quality']||90);if(!Number.isInteger(quality)||quality<1||quality>100)throw Error('Invalid quality');
const source=JSON.parse(await readFile(path.resolve(root,options['--manifest']||'release/title-image-sources.json'),'utf8'));
const out=path.resolve(root,options['--output']||'.image-optimization/review');
const originals=path.join(out,'originals'),converted=path.join(out,'webp');
await mkdir(originals,{recursive:true});await mkdir(converted,{recursive:true});
const hash=b=>createHash('sha256').update(b).digest('hex');
const results=[],failures=[];
for(const entry of source.images){
 const u=new URL(entry.url),name=path.basename(u.pathname);
 if(options['--only']&&name!==options['--only'])continue;
 if(u.origin!=='https://azrthnztbdenebqygcmp.supabase.co'||!u.pathname.startsWith('/storage/v1/object/public/movie-images/')||u.search||u.hash||u.username||!/^[-\w]+\.png$/.test(name))throw Error('Unapproved image source');
 try{
  const response=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(30000)});if(!response.ok)throw Error('HTTP '+response.status);
  const chunks=[];let size=0;for await(const chunk of response.body){size+=chunk.length;if(size>32*1024*1024)throw Error('Image exceeds 32 MiB');chunks.push(chunk);}
  const before=Buffer.concat(chunks),meta=await sharp(before,{limitInputPixels:32000000}).metadata();if(meta.format!=='png')throw Error('Expected PNG');
  const after=await sharp(before,{limitInputPixels:32000000}).webp({quality,alphaQuality:100,effort:6,smartSubsample:true}).toBuffer();
  const next=await sharp(after).metadata();if(meta.width!==next.width||meta.height!==next.height||Boolean(meta.hasAlpha)!==Boolean(next.hasAlpha))throw Error('Dimensions/transparency changed');
  if(meta.hasAlpha){const a=await sharp(before).ensureAlpha().extractChannel('alpha').raw().toBuffer();const b=await sharp(after).ensureAlpha().extractChannel('alpha').raw().toBuffer();if(!a.equals(b))throw Error('Alpha pixels changed');}
  await writeFile(path.join(originals,name),before,{flag:'wx'}).catch(async e=>{if(e.code!=='EEXIST'||hash(await readFile(path.join(originals,name)))!==hash(before))throw e;});
  const output=name.replace(/\.png$/,'.webp');await writeFile(path.join(converted,output),after);
  const row={sourceUrl:u.href,original:'originals/'+name,output:'webp/'+output,bytesBefore:before.length,bytesAfter:after.length,savedPercent:Number((100*(1-after.length/before.length)).toFixed(2)),width:meta.width,height:meta.height,hasAlpha:Boolean(meta.hasAlpha),alphaExact:true,sourceSha256:hash(before),outputSha256:hash(after),quality,reviewRequired:true,usedBy:entry.usedBy};results.push(row);
  console.log(`${name}: ${row.bytesBefore} → ${row.bytesAfter} bytes (${row.savedPercent}% saved), ${meta.width}×${meta.height}, alpha exact`);
 }catch(e){failures.push({sourceUrl:u.href,error:e.message});console.error(name+': '+e.message);}
}
if(!results.length&&!failures.length)throw Error('No matching source');
const report={generatedAt:new Date().toISOString(),productionChanged:false,quality,images:results,failures};
await writeFile(path.join(out,'manifest.json'),JSON.stringify(report,null,2)+'\n');
await writeFile(path.join(out,'review.html'),'<!doctype html><meta charset="utf-8"><title>PNG / WebP review</title><style>body{font:16px sans-serif;background:#222;color:white}section{border-bottom:1px solid #aaa;padding:20px}img{width:45%;height:240px;object-fit:contain;background:repeating-conic-gradient(#666 0% 25%,#aaa 0% 50%) 0/20px 20px}</style><h1>Original PNG / WebP — visual review required</h1>'+results.map(x=>`<section><p>${path.basename(x.original)}: ${x.bytesBefore} → ${x.bytesAfter} bytes, ${x.savedPercent}%</p><img src="${x.original}" alt="Original PNG"><img src="${x.output}" alt="WebP candidate"></section>`).join(''));
console.log(`TOTAL: ${results.length} converted; ${failures.length} failed. Review: ${path.join(out,'review.html')}. Nothing uploaded; public URLs unchanged.`);
if(failures.length)process.exitCode=1;
