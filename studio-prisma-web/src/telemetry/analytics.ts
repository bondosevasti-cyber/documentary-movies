import {inject, type BeforeSend} from '@vercel/analytics';
import {privacyOptOut, publicRoute} from './privacy';
import {startGA4} from './ga4';

declare global { interface Window { __docstreamAnalytics?: boolean } }
export function startAnalytics() {
  if (window.__docstreamAnalytics || privacyOptOut(navigator,window.doNotTrack)) return;
  window.__docstreamAnalytics=true;
  let initialized=false;
  const permitted=()=>!privacyOptOut(navigator,window.doNotTrack) && publicRoute(location.href)!==null && !document.querySelector('meta[name="robots"][content*="noindex" i]');
  const beforeSend: BeforeSend=event=>{
    const route=publicRoute(event.url);
    if (!permitted() || !route) return null;
    return {...event,url:new URL(route,location.origin).href};
  };
  const update=()=>{
    if (initialized || !permitted()) return;
    initialized=true;
    inject({framework:'vite',debug:false,beforeSend,scriptSrc:'/_vercel/insights/script.js'});
  };
  update();
  for (const method of ['pushState','replaceState'] as const) {
    const original=history[method];
    history[method]=function(...args: Parameters<History[typeof method]>) { const result=original.apply(this,args); update(); return result; };
  }
  window.addEventListener('popstate',update);
}
// Keep the existing Cloudflare integration, with its supported SPA opt-out so
// entering a private library never creates a Cloudflare soft-navigation view.
function startExistingCloudflare() {
  const config=document.getElementById('docstream-cloudflare-config');
  if (!config || privacyOptOut(navigator,window.doNotTrack) || publicRoute(location.href)===null || location.hash) return;
  const query=new URLSearchParams(location.search);
  if ([...query.keys()].some(key=>!['tv','section'].includes(key))) return;
  if (document.querySelector('script[src="https://static.cloudflareinsights.com/beacon.min.js"]')) return;
  try {
    const token=JSON.parse(config.textContent || '{}').token;
    if (typeof token!=='string' || !/^[a-f0-9]{32}$/.test(token)) return;
    const script=document.createElement('script');
    script.type='module'; script.src='https://static.cloudflareinsights.com/beacon.min.js';
    script.dataset.cfBeacon=JSON.stringify({token,spa:false});
    document.head.append(script);
  } catch { /* Analytics must never prevent rendering. */ }
}
startExistingCloudflare();
startAnalytics();
startGA4();
