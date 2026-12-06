import { ART_SECTION, SECTIONS } from '@/content/ids';
import { HOME_PATHS } from '@/lib/home';
import { restoreReadableState } from './restore';

type Manifest = { engine: string; chunks: Record<'router' | 'hero-three' | 'glyphs', string> };

/** JSON safe inside an inline <script>: no `<` can close the element. */
const inlineJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

/** The failsafe's delay, timed from the head script (§9.1 rule 4, boot patch r4). */
const FAILSAFE_MS = 2500;

/**
 * Home (§9.1 rules 1 and 4), on `/` (or `/index.html`, the same file served directly). The failsafe timer is armed on
 * Home whether or not motion is allowed, before `beats` is added, so nothing is ever hidden without it. When it fires,
 * in one task, if the engine is not on, the inlined restore shows everything; under reduced motion nothing was hidden,
 * so it only marks the page written: the hero keeps its full screen and the chrome waits below it until the hero is
 * passed (globals.css; the offset layout applies only as the `@supports not` fallback).
 * With motion allowed, it also sets the landing: a known section hash, or `a-<art>` through ART_SECTION; with no hash,
 * a reload or back/forward with a stored `v3.land` for this path and y > 0 gives its section; else `top` (an unknown
 * hash is `top`).
 */
const landing = () =>
  `if(${inlineJson(HOME_PATHS)}.indexOf(location.pathname)>=0){` +
  `var R=${restoreReadableState.toString()};` +
  `setTimeout(function(){try{if(document.documentElement.getAttribute('data-engine')!=='on')R(document);}catch(e){}},${FAILSAFE_MS});` +
  `if(!matchMedia('(prefers-reduced-motion: reduce)').matches){` +
  `var S=${inlineJson(SECTIONS)},A=${inlineJson(ART_SECTION)},h=location.hash.slice(1),L='top';` +
  `if(h){if(S.indexOf(h)>=0)L=h;else if(h.slice(0,2)==='a-'&&Object.prototype.hasOwnProperty.call(A,h.slice(2)))L=A[h.slice(2)];}` +
  `else{try{var n=performance.getEntriesByType('navigation')[0];if(n&&(n.type==='reload'||n.type==='back_forward')){` +
  `var v=JSON.parse(sessionStorage.getItem('v3.land')||'null');` +
  `if(v&&v.path===location.pathname&&v.y>0&&S.indexOf(v.sec)>=0)L=v.sec;}}catch(e){}}` +
  `d.setAttribute('data-land',L);d.classList.add('beats');}}`;

/**
 * Deferred images (§3.2, Task 26b), on every route and with no engine. On `load`, once every loaded image is decoded,
 * and every image in view still loading (a lazy one can start after `load`) has loaded and decoded (at most 2 s in
 * all), and two more frames have run, so the LCP image has painted, each `img[data-defer-src]` with no `src` gets
 * its `sizes`, `srcset` and then `src` from the `data-defer-*` copies, so no deferred file is requested before the LCP.
 * An image in a `<picture>` whose source matches now already has its file, and a swap would load it again as a new
 * paint (a later LCP), so it is swapped only if that query stops matching (a window narrowed below bp-drawer). An image
 * mounted later (a detail the board opens) is swapped as it is added. Each image is swapped in its own try, so one that
 * throws never stops the rest. Nothing else ever sets or clears these, so the failsafe, `degrade`, a hard failure and
 * an engine 404 all leave them working.
 */
const deferred = () =>
  `var W=function(i){try{if(i.getAttribute('src'))return;` +
  `var p=i.parentNode,c=p&&p.tagName==='PICTURE'&&p.querySelector('source[media]'),m=c&&matchMedia(c.media);` +
  `if(m&&m.matches){var h=function(){if(!m.matches){m.removeEventListener('change',h);W(i);}};m.addEventListener('change',h);return;}` +
  `var z=i.getAttribute('data-defer-sizes'),t=i.getAttribute('data-defer-srcset');` +
  `if(z)i.setAttribute('sizes',z);if(t)i.setAttribute('srcset',t);i.setAttribute('src',i.getAttribute('data-defer-src'));}catch(e){}};` +
  `var F=function(n){if(n.nodeType!==1)return;if(n.matches('img[data-defer-src]'))W(n);n.querySelectorAll('img[data-defer-src]').forEach(W);};` +
  `var G=function(){try{F(document.documentElement);new MutationObserver(function(r){` +
  `r.forEach(function(x){x.addedNodes.forEach(F);});}).observe(document.documentElement,{childList:true,subtree:true});}catch(e){}};` +
  `addEventListener('load',function(){var k=0,go=function(){if(k++)return;` +
  `requestAnimationFrame(function(){requestAnimationFrame(function(){setTimeout(G,0);});});};` +
  `try{var P=[];document.querySelectorAll('img').forEach(function(i){` +
  `var p=i.parentNode,c=p&&p.tagName==='PICTURE'&&p.querySelector('source[media]');` +
  `if(i.hasAttribute('data-defer-src')&&!i.getAttribute('src')&&!(c&&matchMedia(c.media).matches))return;` +
  `var b=i.getBoundingClientRect();if(!i.complete&&b.bottom>0&&b.right>0&&b.top<innerHeight&&b.left<innerWidth)` +
  `P.push(new Promise(function(y){i.addEventListener('load',y);i.addEventListener('error',y);}).then(function(){return i.decode&&i.decode();}).catch(function(){}));` +
  `else if(i.complete&&i.naturalWidth&&i.decode)P.push(i.decode().catch(function(){}));});` +
  `Promise.all(P).then(go);}catch(e){go();}setTimeout(go,2000);});`;

/**
 * The inline head script (§9.1 rule 1, boot patch r4). It marks JS on (the `.js-only` / `.nojs-only` switch), records
 * the boot's time origin `v3-head`, starts the failsafe on Home (and, with motion allowed, sets the landing), arms the deferred-image swap, and injects the engine as an
 * async module, which never delays the parser or DOMContentLoaded. Never throws, and defines no globals.
 */
export function headScript(m: Manifest | null): string {
  const load = m
    ? `try{var s=document.createElement('script');s.type='module';s.async=true;s.src=${inlineJson(m.engine)};` +
      `s.setAttribute('data-v3-chunks',${inlineJson(JSON.stringify(m.chunks))});document.head.appendChild(s);}catch(e){}`
    : '';
  // One IIFE: no variable leaks into the page's globals, so no later script can break the failsafe.
  const js =
    `(function(){try{var d=document.documentElement;d.classList.add('js');performance.mark('v3-head');}catch(e){}` +
    `try{var d=document.documentElement;${landing()}}catch(e){}try{${deferred()}}catch(e){}${load}})();`;
  if (/<\/script|<!--/i.test(js)) throw new Error('headScript: the inline script would close its own element');
  return js;
}
