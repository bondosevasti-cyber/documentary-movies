import {writeFile} from 'node:fs/promises';
const origin=process.env.CRAWL_ORIGIN||'https://www.docstream.live';
const target=process.argv[2]||'/tmp/docstream-crawl.json';
const decode=s=>s.replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>');
const request=async path=>{const r=await fetch(new URL(path,origin),{headers:{'User-Agent':'Mozilla/5.0 (compatible; DocStream-release-audit/1.0)'},signal:AbortSignal.timeout(30000)});return{status:r.status,url:r.url,type:r.headers.get('content-type'),robots:r.headers.get('x-robots-tag'),html:await r.text()}};
const result={at:new Date().toISOString(),origin,resources:{},pages:[],invalid:[]};
const urls=new Set();
for(const name of ['robots.txt','sitemap.xml','video-sitemap.xml']){const r=await request('/'+name);const locs=[...r.html.matchAll(/<loc>(.*?)<\/loc>/gs)].map(x=>decode(x[1]));result.resources[name]={...r,html:undefined,count:locs.length};if(name==='sitemap.xml')locs.forEach(x=>urls.add(x));await writeFile(target+'.'+name,r.html)}
const queue=[...urls];
await Promise.all(Array.from({length:6},async()=>{while(queue.length){const url=queue.shift();try{const r=await request(new URL(url).pathname);const html=r.html;result.pages.push({url,status:r.status,final:r.url,type:r.type,robots:r.robots,title:html.match(/<title>(.*?)<\/title>/s)?.[1],canonical:html.match(/<link[^>]*rel="canonical"[^>]*href="([^"]+)"/)?.[1],h1:html.match(/<h1[^>]*>(.*?)<\/h1>/s)?.[1]?.replace(/<[^>]+>/g,''),lang:html.match(/<html[^>]*lang="([^"]+)"/)?.[1],anchors:[...html.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(x=>decode(x[1])),oldBrand:/Studio Prisma|სტუდია პრიზმა/i.test(html),schemaTypes:[...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].flatMap(x=>{try{const j=JSON.parse(x[1]);return (j['@graph']||[j]).map(n=>n['@type'])}catch{return ['INVALID']}})});}catch(e){result.pages.push({url,error:e.message})}}}));
for(const path of ['/series/not-a-real-docstream-title/','/film/not-a-real-docstream-title/','/missing-docstream-route-404/']){const r=await request(path);result.invalid.push({path,status:r.status,canonical:r.html.match(/rel="canonical"[^>]*href="([^"]+)"/)?.[1]})}
await writeFile(target,JSON.stringify(result,null,2));
console.log(JSON.stringify({pages:result.pages.length,non200:result.pages.filter(p=>p.status!==200),missingH1:result.pages.filter(p=>!p.h1).map(p=>p.url),oldBrand:result.pages.filter(p=>p.oldBrand).map(p=>p.url),invalid:result.invalid,resources:result.resources},null,2));
