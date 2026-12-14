/* Shared generated episode/video landing player. Metadata exists before this runs. */
(function(){
 'use strict';
 const node=document.getElementById('episode-page-data');if(!node)return;
 const data=JSON.parse(node.textContent),episodes=data.episodes||[],root=document.getElementById('watch-shell'),detail=document.getElementById('detail-content');
 let current=episodes.find(ep=>ep.path===location.pathname)||episodes[0]||null;
 const title=()=>current?.title||data.title;
 const canonical=()=>data.site+(current?.path||data.path);
 const setMeta=(selector,value)=>{const el=document.querySelector(selector);if(el&&value)el.setAttribute('content',value);};
 function sync(){
  document.querySelector('link[rel=canonical]').href=canonical();document.getElementById('episode-heading').textContent=title();document.title=(current?title()+' — '+data.title:title())+' | DocStream';
  const desc=current?(current.description||current.title+' — '+data.title+', სეზონი '+current.season+', ეპიზოდი '+current.episode+'.'):data.description;document.getElementById('episode-description').textContent=desc;
  const art=document.getElementById('episode-page-art');art.src=current?.thumbnail_url||data.artwork;art.style.objectFit='contain';
  art.alt=title();
  const facts=document.getElementById('episode-facts');if(facts&&current)facts.textContent=[current.duration,...(current.audio_languages||[])].filter(Boolean).join(' · ');
  const related=document.getElementById('episode-related');if(related&&current)DocStreamEpisodes.wheel(related,episodes.filter(ep=>ep.season===current.season).map(ep=>({...ep,href:ep.path})),{current,fallback:data.artwork});
  const crumb=document.querySelector('.seo-crumbs [aria-current=page]');if(crumb)crumb.textContent=title();const seasonCrumb=document.querySelector('.seo-crumbs a[href*="season-"]');if(seasonCrumb&&current){seasonCrumb.href=data.path+'season-'+current.season+'/';seasonCrumb.textContent='სეზონი '+current.season;}
  const kicker=document.getElementById('episode-position');kicker.textContent=current?'სეზონი '+current.season+' · ეპიზოდი '+current.episode:'ვიდეო';
  setMeta('meta[property="og:image:alt"]',title()+' — '+data.title);setMeta('meta[property="og:url"]',canonical());setMeta('meta[property="og:title"]',document.title);setMeta('meta[property="og:description"]',desc);setMeta('meta[property="og:image"]',current?.socialImage||data.socialImage);setMeta('meta[property="og:image:secure_url"]',current?.socialImage||data.socialImage);
  setMeta('meta[name="twitter:title"]',document.title);setMeta('meta[name="twitter:description"]',desc);setMeta('meta[name="twitter:image"]',current?.socialImage||data.socialImage);
 }
 function show(push=false){
  if(!(current?.video_url||data.source))return;
  if(push)history.pushState({watch:true},'',(current?.path||data.path)+'?play=1');
  detail.hidden=true;root.hidden=false;document.body.classList.add('is-watching');
  player.show({title:data.title,heading:title(),position:current?'სეზონი '+current.season+' · ეპიზოდი '+current.episode:'',facts:current?.duration||data.duration||'',art:data.titleArt||'',backdrop:current?.thumbnail_url||data.artwork,description:current?.description||data.description,source:current?.video_url||data.source,items:episodes,current,shareUrl:canonical()});
 }
 function close(){player.clear();root.hidden=true;detail.hidden=false;document.body.classList.remove('is-watching');history.replaceState({},'',current?.path||data.path);document.getElementById('episode-play').focus({preventScroll:true});}
 const player=createWatchPlayer(root,{onBack:close,onEpisodeSelect(ep){if(DocStreamEpisodes.key(ep)===DocStreamEpisodes.key(current))return;current=ep;sync();show(true);}});
 document.getElementById('episode-play').onclick=()=>show(true);
 document.getElementById('episode-share').onclick=async()=>{try{if(navigator.share)await navigator.share({title:title(),url:canonical()});else{await navigator.clipboard.writeText(canonical());document.getElementById('episode-share-status').textContent='ბმული დაკოპირდა';}}catch{}};
 addEventListener('popstate',()=>{current=episodes.find(ep=>ep.path===location.pathname)||current;sync();// Preserve the legacy short-video view counter using the existing public anon RPC.
 if(data.viewId&&data.publicCounter)fetch(data.publicCounter.url+'/rest/v1/rpc/increment_short_views',{method:'POST',credentials:'omit',headers:{apikey:data.publicCounter.key,authorization:'Bearer '+data.publicCounter.key,'content-type':'application/json'},body:JSON.stringify({video_id:data.viewId})}).catch(()=>{});
 if(new URLSearchParams(location.search).get('play')==='1')show();else close();});
 // Preserve the legacy short-video view counter using the existing public anon RPC.
 if(data.viewId&&data.publicCounter)fetch(data.publicCounter.url+'/rest/v1/rpc/increment_short_views',{method:'POST',credentials:'omit',headers:{apikey:data.publicCounter.key,authorization:'Bearer '+data.publicCounter.key,'content-type':'application/json'},body:JSON.stringify({video_id:data.viewId})}).catch(()=>{});
 if(new URLSearchParams(location.search).get('play')==='1')show();
})();
