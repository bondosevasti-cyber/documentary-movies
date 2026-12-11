import { mobileHeroImages } from './hero-images';
import { featuredItems } from '../src/lib/featured';
import {build} from 'esbuild';
import {mkdirSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

/** Build-time rendering of the SAME React UI. No server runtime or second app. */
export async function homeSnapshot(projectDir: string, rows: Record<string,any>[], paths: Record<string,string>, outDir?: string) {
  const file=path.join(projectDir,'node_modules/.cache/docstream-home.mjs');
  mkdirSync(path.dirname(file),{recursive:true});
  await build({entryPoints:[path.join(projectDir,'seo/home-render.tsx')],outfile:file,bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',loader:{'.css':'empty'},plugins:[{name:'public-raw-config',setup(builder){
    builder.onResolve({filter:/\?raw$/},args=>({path:path.resolve(args.resolveDir,args.path.slice(0,-4)),namespace:'raw'}));
    builder.onLoad({filter:/.*/,namespace:'raw'},args=>({contents:readFileSync(args.path,'utf8'),loader:'text'}));
  }}]});
  const {mapCatalogRows,renderHome}=await import(pathToFileURL(file).href+'?v='+Date.now());
  const items=mapCatalogRows([...rows].sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||''))),'Movies').map((item:any)=>({...item,href:paths[item.id.slice('Movies:'.length)]||item.href}));
  const mobileBackdrops = outDir && !process.env.SEO_FIXTURE_FILE
    ? await mobileHeroImages(items.map(item => item.backdropUrl).filter(Boolean), outDir) : {};
  const hero = featuredItems(items)[0];
  const data={items,mobileBackdrops,categories:[...new Set(items.flatMap((item:any)=>item.categories))]};
  return {hero, mobileBackdrops, html:renderHome(data),bootstrap:JSON.stringify(data).replace(/</g,'\\u003c')};
}
