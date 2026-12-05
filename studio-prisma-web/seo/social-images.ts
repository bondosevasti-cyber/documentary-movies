import sharp, {type OverlayOptions} from 'sharp';
import {createHash} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import path from 'node:path';

const HOST='azrthnztbdenebqygcmp.supabase.co';
const MAX_BYTES=8*1024*1024;
const escape=(value:string)=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function allowedSocialURL(value:string,site:string):URL|null {
 try{const u=new URL(value,site);if(u.protocol!=='https:'||u.username||u.password||(u.port&&u.port!=='443')||u.search||u.hash)return null;
  if(u.origin===site && u.pathname.startsWith('/images/'))return u;
  if(u.hostname!==HOST||!/^\/storage\/v1\/object\/public\/(movie-images|episode-images)\//.test(u.pathname))return null;
  return u;
 }catch{return null;}
}
function publicAddress(ip:string):boolean{
 if(ip.includes(':'))return !/^(::|fc|fd|fe[89ab])/i.test(ip);
 const [a,b]=ip.split('.').map(Number);return a>0&&a<224&&a!==127&&a!==10&&!(a===172&&b>=16&&b<=31)&&!(a===192&&b===168)&&!(a===169&&b===254)&&!(a===100&&b>=64&&b<=127)&&!(a===198&&(b===18||b===19));
}
function raster(bytes:Buffer){return bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff||bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';}
export interface SocialSpec{key:string;title:string;subtitle:string;artwork:string[];dedicated?:string;}
export function socialImages(projectDir:string,outDir:string,site:string){
 const fontfile=path.join(projectDir,'seo/fonts/NotoSansGeorgian.ttf');
 const cache=new Map<string,Promise<Buffer|null>>();let dns:Promise<boolean>|undefined;
 async function load(value:string):Promise<Buffer|null>{
  if(cache.has(value))return cache.get(value)!;
  const task=(async()=>{try{
   const u=allowedSocialURL(value,site);if(!u)return null;let bytes:Buffer;
   if(u.origin===site){const root=path.resolve(projectDir,'..','images');const file=path.resolve(root,decodeURIComponent(u.pathname.slice('/images/'.length)));if(!file.startsWith(root+path.sep)||(await stat(file)).size>MAX_BYTES)return null;bytes=await readFile(file);}
   else{
    dns ||= lookup(HOST,{all:true}).then(all=>all.length>0&&all.every(a=>publicAddress(a.address))).catch(()=>false);if(!await dns)return null;
    const response=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(6000),cache:'no-store'});
    if(!response.ok||!['image/jpeg','image/png','image/webp'].includes((response.headers.get('content-type')||'').split(';')[0])||Number(response.headers.get('content-length'))>MAX_BYTES)return null;
    const reader=response.body?.getReader();if(!reader)return null;let size=0;const chunks:Buffer[]=[];
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BYTES)throw Error('image limit');chunks.push(Buffer.from(value));}}finally{void reader.cancel().catch(()=>{});}bytes=Buffer.concat(chunks);
   }
   if(!raster(bytes))return null;const meta=await sharp(bytes,{limitInputPixels:32000000,failOn:'error'}).metadata();if(!['jpeg','png','webp'].includes(meta.format||''))return null;
   return bytes;
  }catch{return null;}})();cache.set(value,task);return task;
 }
 async function text(value:string,width:number,height:number,size:number,color:string){
  return sharp({text:{text:`<span foreground="${color}">${escape(value)}</span>`,font:'Noto Sans Georgian '+size,fontfile,width,height,rgba:true,wrap:'word',align:'left'}}).png().toBuffer();
 }
 return async function make(spec:SocialSpec){
  let art:Buffer|null=null,dedicated=false;
  for(const url of [spec.dedicated,...spec.artwork].filter(Boolean) as string[]){art=await load(url);if(art){dedicated=url===spec.dedicated;break;}}
  let output:Buffer;
  if(dedicated&&art)output=await sharp(art,{limitInputPixels:32000000}).rotate().resize(1200,630,{fit:'contain',background:'#101119'}).jpeg({quality:84,mozjpeg:true}).toBuffer();
  else{
   const layers:OverlayOptions[]=[];
   if(art)layers.push({input:await sharp(art,{limitInputPixels:32000000}).rotate().resize(510,566,{fit:'contain',background:'#15151e'}).png().toBuffer(),left:30,top:32});
   else layers.push({input:await text('DOCSTREAM',480,200,46,'#666477'),left:50,top:230});
   layers.push({input:await text('DOCSTREAM',560,48,24,'#dba77e'),left:588,top:45});
   layers.push({input:await text(spec.title.slice(0,220),560,310,50,'#f7f4f8'),left:588,top:130});
   if(spec.subtitle)layers.push({input:await text(spec.subtitle.slice(0,190),560,105,23,'#b8b1c2'),left:588,top:477});
   output=await sharp({create:{width:1200,height:630,channels:3,background:'#101119'}}).composite(layers).jpeg({quality:84,mozjpeg:true}).toBuffer();
  }
  const digest=createHash('sha256').update('docstream-social-v1\0'+spec.key+'\0'+spec.title+'\0'+spec.subtitle).update(output).digest('hex').slice(0,24);
  const relative='/social/'+digest+'.jpg';await mkdir(path.join(outDir,'social'),{recursive:true});await writeFile(path.join(outDir,relative.slice(1)),output);return site+relative;
 };
}
