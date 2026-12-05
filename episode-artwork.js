/* Browser-only editor. No storage write until the existing Save action. */
(function(){
 'use strict';
 const MAX_BYTES=5*1024*1024,BUCKET='episode-images';
 const escape=v=>String(v||'').replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 function safeURL(raw){if(!raw)return '';try{const u=new URL(raw);if(u.protocol!=='https:'||u.username||u.password||u.pathname.includes('/object/sign/')||[...u.searchParams.keys()].some(k=>/token|key|signature|auth/i.test(k)))throw Error();return u.href;}catch{throw Error('სურათის URL უნდა იყოს საჯარო HTTPS ბმული, token-ის გარეშე.');}}
 function markup(ep,kind){const social=kind==='social',key=social?'social_image_url':'thumbnail_url',draft=ep[social?'_draftSocial':'_draftArt'];const source=draft?.preview || ep[key] || (!social?ep.poster_url:'');
  return `<div class="episode-art-editor" data-episode-artwork="${kind}"><label>${social?'გაზიარების ცალკე სურათი (არჩევითი)':'ეპიზოდის სურათი / პოსტერი'}<input data-episode-${social?'social':'image'} type="url" value="${escape(ep[key]||'')}" placeholder="https://…"></label><div class="episode-art-preview">${source?`<img src="${escape(source)}" alt="ეპიზოდის სურათის წინასწარი ხედი" width="320" height="180">`:'<span>სურათი არ არის დამატებული</span>'}</div><div class="episode-art-actions"><label class="admin-secondary">${source?'შეცვლა':'ატვირთვა'}<input data-art-file type="file" accept="image/jpeg,image/png,image/webp" hidden></label><button type="button" data-art-remove>ამოღება</button></div><small>JPEG, PNG ან WebP · მაქს. 5 MB · პროპორციები უცვლელია. გაზიარების სურათისთვის გამოიყენეთ ატვირთვა ან DocStream-ის საჯარო Supabase URL.</small><p data-art-status role="status"></p></div>`;
 }
 async function prepare(file){
  if(!file||file.size>MAX_BYTES||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('აირჩიეთ JPEG/PNG/WebP სურათი, მაქსიმუმ 5 MB.');
  const h=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const valid=file.type==='image/jpeg'?h[0]===255&&h[1]===216&&h[2]===255:file.type==='image/png'?h[0]===137&&h[1]===80&&h[2]===78&&h[3]===71:String.fromCharCode(...h.slice(0,4))==='RIFF'&&String.fromCharCode(...h.slice(8,12))==='WEBP';
  if(!valid)throw Error('ფაილის შიგთავსი სურათის მითითებულ ტიპს არ ემთხვევა.');
  const preview=URL.createObjectURL(file);const img=new Image();img.src=preview;
  try{await img.decode();if(!img.naturalWidth||img.naturalWidth>8192||img.naturalHeight>8192||img.naturalWidth*img.naturalHeight>32000000)throw Error('სურათი ზედმეტად დიდია (მაქს. 32 MP).');
   const scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight)),width=Math.max(1,Math.round(img.naturalWidth*scale)),height=Math.max(1,Math.round(img.naturalHeight*scale));
   const encode=async(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(img,0,0,w,h);const blob=await new Promise(resolve=>c.toBlob(resolve,'image/webp',.86));if(!blob||blob.type!=='image/webp')throw Error('ამ ბრაუზერში WebP ექსპორტი მიუწვდომელია.');return blob;};
   const blob=await encode(width,height),smallScale=Math.min(1,480/width),small=await encode(Math.max(1,Math.round(width*smallScale)),Math.max(1,Math.round(height*smallScale)));
   URL.revokeObjectURL(preview);return {blob,small,width,height,smallWidth:Math.min(width,480),preview:URL.createObjectURL(blob)};
  }catch(error){URL.revokeObjectURL(preview);throw error;}
 }
 function bind(root,read){root.querySelectorAll('[data-episode-artwork]').forEach(editor=>{
  const episodeElement=editor.closest('[data-series-episode]'),seasonElement=editor.closest('[data-series-season]');
  const get=()=>read()[Number(seasonElement.dataset.seriesSeason)].episodes[Number(episodeElement.dataset.seriesEpisode)];
  const social=editor.dataset.episodeArtwork==='social',draftKey=social?'_draftSocial':'_draftArt',urlKey=social?'social_image_url':'thumbnail_url',input=editor.querySelector('input[type=url]'),status=editor.querySelector('[data-art-status]');
  const clearDraft=ep=>{if(ep[draftKey]?.preview)URL.revokeObjectURL(ep[draftKey].preview);delete ep[draftKey];};
  const show=src=>{const box=editor.querySelector('.episode-art-preview');box.replaceChildren();if(src){const img=document.createElement('img');img.src=src;img.alt='წინასწარი ხედი';img.width=320;img.height=180;box.append(img);}else box.textContent='სურათი არ არის დამატებული';};
  editor.querySelector('[data-art-file]').onchange=async event=>{status.textContent='სურათი მუშავდება…';try{const draft=await prepare(event.target.files[0]);if(!editor.isConnected){URL.revokeObjectURL(draft.preview);return;}const ep=get();clearDraft(ep);ep[draftKey]=draft;show(draft.preview);status.textContent='მზადაა — აიტვირთება სერიალის შენახვისას.';}catch(error){status.textContent=error.message;}finally{event.target.value='';}};
  input.addEventListener('change',()=>{try{const ep=get();clearDraft(ep);ep[urlKey]=safeURL(input.value.trim());if(!social){delete ep.thumbnail_small_url;delete ep.artwork_width;delete ep.artwork_height;}show(ep[urlKey]);status.textContent='';}catch(error){input.setCustomValidity(error.message);input.reportValidity();status.textContent=error.message;}});
  input.addEventListener('input',()=>input.setCustomValidity(''));
  editor.querySelector('[data-art-remove]').onclick=()=>{const ep=get();clearDraft(ep);ep[urlKey]='';input.value='';if(!social){ep.poster_url='';delete ep.thumbnail_small_url;delete ep.artwork_width;delete ep.artwork_height;}show('');status.textContent='ბმული ამოიშლება შენახვისას. არსებული storage ფაილი არ იშლება.';};
 });}
 async function commit(seasons,client){
  const seen=new Set();for(const season of seasons){if(!Number.isSafeInteger(season.number)||season.number<1||seen.has(season.number))throw Error('სეზონის ნომრები უნდა იყოს დადებითი და განსხვავებული.');seen.add(season.number);const eps=new Set();for(const ep of season.episodes||[]){if(!Number.isSafeInteger(ep.number)||ep.number<1||eps.has(ep.number))throw Error('ეპიზოდის ნომრები სეზონში უნდა იყოს დადებითი და განსხვავებული.');eps.add(ep.number);}}
  const pending=seasons.some(s=>(s.episodes||[]).some(e=>e._draftArt||e._draftSocial));let user;
  if(pending){const result=await client.auth.getUser();user=result.data?.user;if(result.error||!user)throw Error('სურათის ასატვირთად ავტორიზაციაა საჭირო.');}
  const upload=async blob=>{const name=user.id+'/'+crypto.randomUUID()+'.webp';const result=await client.storage.from(BUCKET).upload(name,blob,{contentType:'image/webp',cacheControl:'31536000',upsert:false});if(result.error)throw Error('ეპიზოდის ატვირთვა ვერ მოხერხდა: '+result.error.message+'. episode-images bucket-ის აქტივაცია ცალკე დამტკიცებას საჭიროებს.');return client.storage.from(BUCKET).getPublicUrl(name).data.publicUrl;};
  const result=[];for(const season of seasons){const episodes=[];for(const original of season.episodes||[]){const {_draftArt,_draftSocial,...ep}=original;
   ep.thumbnail_url=safeURL(ep.thumbnail_url||'');ep.social_image_url=safeURL(ep.social_image_url||'');
   if(_draftArt){_draftArt.uploaded ||= await upload(_draftArt.blob);if(_draftArt.width>480)_draftArt.uploadedSmall ||= await upload(_draftArt.small);ep.thumbnail_url=_draftArt.uploaded;ep.thumbnail_small_url=_draftArt.uploadedSmall||ep.thumbnail_url;ep.thumbnail_small_width=_draftArt.smallWidth;ep.artwork_width=_draftArt.width;ep.artwork_height=_draftArt.height;}
   if(_draftSocial){_draftSocial.uploaded ||= await upload(_draftSocial.blob);ep.social_image_url=_draftSocial.uploaded;}
   episodes.push(ep);
  }result.push({...season,episodes});}return result;
 }
 function dispose(seasons){for(const s of seasons||[])for(const e of s.episodes||[])for(const k of ['_draftArt','_draftSocial'])if(e[k]?.preview)URL.revokeObjectURL(e[k].preview);}
 window.EpisodeArtwork={dispose,markup,bind,commit,prepare,safeURL,MAX_BYTES};
})();
