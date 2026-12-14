/* Shared episode artwork/cards/season controls; no credentials or remote fetching. */
(function () {
  'use strict';
  function imageURL(value) {
    if(!String(value || '').trim())return '';
    try { var u = new URL(String(value), location.origin);if(u.username||u.password||u.pathname.includes('/object/sign/')||[...u.searchParams.keys()].some(k=>/token|key|signature|auth/i.test(k)))return ''; return u.protocol === 'https:' || (u.origin === location.origin && u.pathname.indexOf('/images/') === 0) ? u.href : ''; } catch (_) { return ''; }
  }
  function key(item) { return item ? String(item.season) + ':' + String(item.episode || item.number) : ''; }
  function duration(item) {
    if (typeof item.duration === 'string' && item.duration.trim()) return item.duration.trim();
    var seconds = Number(item.duration_seconds || item.duration);
    return Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0') : '';
  }
  function publicItem(row){return row && row.is_published!==false && row.is_draft!==true && row.is_private!==true && row.visibility!=='private' && !['draft','private','unpublished','archived'].includes(String(row.status||'').toLowerCase());}
  function playlist(row, prepare) {
    if (!Array.isArray(row.seasons)) return [];
    return row.seasons.filter(publicItem).slice().sort(function(a,b){return Number(a.number)-Number(b.number);}).flatMap(function(season){
      return (season.episodes || []).filter(publicItem).slice().sort(function(a,b){return Number(a.number)-Number(b.number);}).map(function(ep){
        return Object.assign({}, ep, {season:Number(season.number),seasonTitle:season.title || '',artwork_aspect:season.artwork_aspect==='9:16'?'9:16':'16:9',episode:Number(ep.number),title:ep.title || 'ეპიზოდი ' + ep.number,
          description:ep.description || '',video_url:prepare(ep.video_url),thumbnail_url:imageURL(ep.thumbnail_url || ep.poster_url || ep.image_url),
          thumbnail_small_url:imageURL(ep.thumbnail_small_url),duration:duration(ep),fallback:imageURL(row.cover_url || row.poster_url || row.card_url)});
      });
    });
  }
  function card(item, options) {
    options = options || {};
    var button=document.createElement(options.href?'a':'button');if(options.href)button.href=options.href;else button.type='button';button.className='ds-episode-card';
    button.dataset.episodeKey=key(item);button.setAttribute('aria-label',item.title+' — '+(item.video_url?'ყურება':'მალე დაემატება'));
    if (!item.video_url) {button.classList.add('is-pending');if(!options.href)button.setAttribute('aria-disabled','true');}
    if (key(options.current)===key(item)) {button.classList.add('is-current');button.setAttribute('aria-current','true');}
    var art=document.createElement('span');art.className='ds-episode-art';art.style.aspectRatio=item.artwork_aspect==='9:16'?'9 / 16':'16 / 9';
    var src=imageURL(item.thumbnail_url || item.poster_url || item.image_url || item.fallback || options.fallback);
    if(src){var img=document.createElement('img');img.src=src;img.alt='';img.loading='lazy';img.decoding='async';img.width=Number(item.artwork_width)||1600;img.height=Number(item.artwork_height)||900;
      if(item.thumbnail_small_url && item.thumbnail_small_url!==src && imageURL(item.thumbnail_small_url)) {img.srcset=imageURL(item.thumbnail_small_url)+' '+(Number(item.thumbnail_small_width)||480)+'w, '+src+' '+(Number(item.artwork_width)||1600)+'w';img.sizes='(max-width: 600px) 90vw, (max-width: 1100px) 45vw, 360px';}
      img.onerror=function(){img.remove();art.classList.add('is-empty');};art.append(img);
    } else art.classList.add('is-empty');
    var play=document.createElement('span');play.className='ds-episode-play';play.setAttribute('aria-hidden','true');play.textContent=item.video_url?'▶':'◷';art.append(play);
    var number=document.createElement('span');number.className='ds-episode-number';number.textContent='ეპიზოდი '+(item.episode || item.number);art.append(number);button.append(art);
    var copy=document.createElement('span');copy.className='ds-episode-copy';
    var meta=document.createElement('span');meta.className='ds-episode-meta';meta.textContent=[duration(item),key(options.current)===key(item)?'მიმდინარე ეპიზოდი':item.video_url?'ხელმისაწვდომია':'მალე დაემატება'].filter(Boolean).join(' · ');copy.append(meta);
    var title=document.createElement('strong');title.textContent=item.title;copy.append(title);
    if(item.description){var desc=document.createElement('span');desc.className='ds-episode-description';desc.textContent=item.description;copy.append(desc);}
    button.append(copy);
    if(Number.isFinite(options.progress) && options.progress>0){var progress=document.createElement('progress');progress.max=1;progress.value=Math.min(1,options.progress);progress.setAttribute('aria-label','ყურების პროგრესი');button.append(progress);}
    button.onclick=function(event){if(options.href&&(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey))return;if(item.video_url&&options.onSelect){event.preventDefault();options.onSelect(item);}};
    return button;
  }
  var wheelRequested=false;
  function loadWheel(){if(wheelRequested||customElements.get('docstream-episode-wheel'))return;wheelRequested=true;import('/episode-wheel.js').catch(function(){wheelRequested=false;});}
  if(document.querySelector('docstream-episode-wheel'))loadWheel();
  function wheel(container, items, options) {
    options=options||{};var host=document.createElement('docstream-episode-wheel');host.className='ds-wheel-host';
    host.episodeModel=Object.assign({},options,{items:items});
    var fallback=document.createElement('div');fallback.className='ds-episode-grid ds-wheel-fallback';
    items.forEach(function(item){fallback.append(card(item,options));});host.append(fallback);container.replaceChildren(host);loadWheel();
  }
  /**
   * Episodes as wide artwork rows: thumbnail left, number, duration, title,
   * facts, description and one action on the right. This is the arrangement
   * the reference series page uses; card() stays for compact dialogs.
   */
  function list(container, items, options) {
    options = options || {};
    var wrap = document.createElement('div');
    wrap.className = 'ds-episode-list';
    items.forEach(function (item, index) {
      var href = options.href ? options.href(item) : '';
      var row = document.createElement(href ? 'a' : 'button');
      if (href) row.href = href; else row.type = 'button';
      row.className = 'ds-episode-row' + (item.video_url ? '' : ' is-pending') + (key(options.current) === key(item) ? ' is-current' : '');
      row.setAttribute('aria-label', item.title + ' — ' + (item.video_url ? 'ყურება' : 'მალე დაემატება'));
      if (!href && !item.video_url) row.setAttribute('aria-disabled', 'true');
      var art = document.createElement('span'); art.className = 'ds-episode-row-art';
      // Reference rows keep one landscape frame, even when the artwork is portrait.
      art.style.aspectRatio = '16 / 9';
      var src = imageURL(item.thumbnail_url || item.poster_url || item.image_url || item.fallback || options.fallback);
      if (src) {
        var img = document.createElement('img');
        img.src = src; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
        img.width = Number(item.artwork_width) || 480; img.height = Number(item.artwork_height) || 270;
        // Episodes without their own still reuse the title artwork; moving the
        // crop keeps neighbouring rows from looking like the same picture.
        if (!(item.thumbnail_url || item.poster_url || item.image_url)) {
          var crops = ['50% 30%', '32% 45%', '68% 35%', '50% 65%', '24% 55%', '76% 52%'];
          img.style.objectPosition = crops[index % crops.length];
        }
        img.onerror = function () { img.remove(); art.classList.add('is-empty'); };
        art.append(img);
      } else art.classList.add('is-empty');
      var chip = document.createElement('span'); chip.className = 'ds-episode-row-chip'; chip.textContent = 'E' + (item.episode || item.number); art.append(chip);
      if (duration(item)) { var time = document.createElement('span'); time.className = 'ds-episode-row-time'; time.textContent = duration(item); art.append(time); }
      var play = document.createElement('span'); play.className = 'ds-episode-row-play'; play.setAttribute('aria-hidden', 'true'); play.textContent = item.video_url ? '▶' : '◷'; art.append(play);
      row.append(art);
      var body = document.createElement('span'); body.className = 'ds-episode-row-body';
      var kicker = document.createElement('span'); kicker.className = 'ds-episode-row-kicker'; kicker.textContent = 'ეპიზოდი ' + (item.episode || item.number); body.append(kicker);
      var title = document.createElement('strong'); title.textContent = item.title; body.append(title);
      var facts = document.createElement('span'); facts.className = 'ds-episode-row-facts';
      facts.textContent = ['სეზონი ' + item.season, item.duration, item.video_url ? 'ხელმისაწვდომია' : 'მალე დაემატება'].filter(Boolean).join(' · ');
      body.append(facts);
      if (item.description) { var desc = document.createElement('span'); desc.className = 'ds-episode-row-desc'; desc.textContent = item.description; body.append(desc); }
      var cta = document.createElement('span'); cta.className = 'ds-episode-row-cta'; cta.textContent = item.video_url ? '▶ ყურება' : 'ვიდეო მალე დაემატება'; body.append(cta);
      row.append(body);
      if (key(options.current) === key(item)) row.setAttribute('aria-current', 'true');
      row.onclick = function (event) {
        if (href && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)) return;
        if (item.video_url && options.onSelect) { event.preventDefault(); options.onSelect(item); }
        else if (!href && !item.video_url) event.preventDefault();
      };
      wrap.append(row);
    });
    container.replaceChildren(wrap);
  }
  function seasons(container, items, initial, change) {
    container.replaceChildren();container.className='ds-season-selector';container.setAttribute('role','group');container.setAttribute('aria-label','სეზონის არჩევა');
    var numbers=Array.from(new Set(items.map(function(e){return e.season;})));var buttons=[];
    function select(number, notify){buttons.forEach(function(b){b.setAttribute('aria-pressed',String(Number(b.dataset.season)===number));});if(notify)change(number);}
    numbers.forEach(function(number){var item=items.find(function(e){return e.season===number;});var b=document.createElement('button');b.type='button';b.dataset.season=String(number);b.textContent=item.seasonTitle || 'სეზონი '+number;
      var count=document.createElement('small');count.textContent=items.filter(function(e){return e.season===number;}).length+' ეპიზოდი';b.append(count);b.onclick=function(){select(number,true);};buttons.push(b);container.append(b);
    });
    container.addEventListener('keydown',function(e){if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)||e.defaultPrevented)return;var i=buttons.indexOf(document.activeElement);if(i<0)return;e.preventDefault();var next=e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length;buttons[next].focus();buttons[next].click();});
    select(numbers.includes(initial)?initial:numbers[0],false);return {select:select};
  }
  function shareURL(rowId, current, fallback) {
    var site=window.__SEO_SITE_URL__ || 'https://www.docstream.live';
    var target=current && (window.__SEO_EPISODE_PATHS__ || {})[rowId+':'+current.season+':'+current.episode];
    target=target || (window.__SEO_PATHS__ || {})[rowId];
    if(!target && /^\/watch_(movie|video)\.html/.test(fallback || '')) {var legacy=new URL(fallback,site);legacy.search='';legacy.searchParams.set('id',rowId);if(current){legacy.searchParams.set('season',current.season);legacy.searchParams.set('episode',current.episode);}return legacy.href;}
    target=target || fallback;
    try {var u=new URL(target,site);u.search='';u.hash='';return u.href;} catch (_) {return site+'/';}
  }
  document.addEventListener('click',async function(event){var button=event.target.closest('[data-share-canonical]');if(!button)return;var url=document.querySelector('link[rel=canonical]')?.href;if(!url)return;try{if(navigator.share)await navigator.share({title:document.title,url:url});else{await navigator.clipboard.writeText(url);var status=document.querySelector('[data-share-status]');if(status)status.textContent='ბმული დაკოპირდა';}}catch(_){}});
  window.DocStreamEpisodes={wheel:wheel,list:list,card:card,seasons:seasons,playlist:playlist,key:key,duration:duration,imageURL:imageURL,shareURL:shareURL};
})();
