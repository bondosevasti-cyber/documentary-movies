// Populated by the existing complete-catalogue build; no DB/key access at runtime.
import routes from '../seo/legacy-routes.json' with {type:'json'};
export function legacyRedirect(request,manifest=routes){
 const query=new URL(request.url).searchParams,kind=query.get('kind');
 const group=kind==='movie'?manifest.movies:kind==='video'?manifest.videos:kind==='article'?manifest.articles:null;
 const key=query.get(kind==='article'?'slug':'id')||'';
 const seriesPath=kind==='movie'&&query.get('series')?'/series/'+query.get('series')+'/':null;
 const item=seriesPath?Object.values(manifest.movies||{}).find(row=>row.path===seriesPath):group&&Object.hasOwn(group,key)?group[key]:null;
 if(!item)return new Response('Content not found',{status:404,headers:{'X-Robots-Tag':'noindex, nofollow'}});
 let destination=item.path;
 const season=query.get('season'),episode=query.get('episode');
 if(kind==='movie'&&season&&episode){if(!/^[1-9]\d*$/.test(season)||!/^[1-9]\d*$/.test(episode)||!item.episodes?.[season+':'+episode])return new Response('Episode not found',{status:404});destination=item.episodes[season+':'+episode];}
 else if(kind==='movie'&&season){if(!/^[1-9]\d*$/.test(season)||!item.seasons?.[season])return new Response('Season not found',{status:404});destination=item.seasons[season];}
 // Only build-generated, same-site paths; never reflect arbitrary redirect URLs.
 if(!/^\/(film|series|video|article)\/[a-z0-9/-]+\/$/.test(destination))return new Response('Invalid content route',{status:404});
 const extra=new URLSearchParams();if(query.get('play')==='1')extra.set('play','1');if(['0','1'].includes(query.get('tv')))extra.set('tv',query.get('tv'));
 return new Response(null,{status:308,headers:{Location:destination+(extra.size?'?'+extra:''),'Cache-Control':'public, max-age=0, s-maxage=300'}});
}
export const GET=request=>legacyRedirect(request);

export const HEAD=request=>legacyRedirect(request);
