import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';

const css=readFileSync(new URL('../public/assets/fcr-atmosphere.css',import.meta.url),'utf8');
const welcome=readFileSync(new URL('../public/welcome.html',import.meta.url),'utf8');
const motion=readFileSync(new URL('../public/assets/fcr-atmosphere.js',import.meta.url),'utf8');
const rgb=hex=>hex.match(/.{2}/g).map(c=>Number.parseInt(c,16));
const linear=c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;
const luminance=channels=>channels.map(c=>linear(c/255)).reduce((l,c,i)=>l+c*[0.2126,0.7152,0.0722][i],0);
const onWhite=hex=>{const [r,g,b,a]=rgb(hex);return [r,g,b].map(c=>Math.round(c*a/255+255*(1-a/255)))};

test('Welcome keeps the scenic glass translucent and has readable contrast even over white',()=>{
  const door=css.match(/body\[data-fcr-atmosphere="entry"\] #door\s*\{([^}]+)\}/)?.[1]??'';
  const paint=door.match(/background:linear-gradient\([^;]+\);/)?.[0]??'';
  const stops=[...paint.matchAll(/#([a-f\d]{8})\b/gi)].map(m=>m[1]);
  assert.equal(stops.length,3);
  for(const stop of stops){
    const alpha=rgb(stop)[3]/255;
    assert.ok(alpha>=.70&&alpha<=.75,'allow real scene detail through the panel');
    for(const text of ['e8ebff','e2e8fa','ffd9df','e0eaff','bcf4ff','f5f8ff']){
      const ratio=(luminance(rgb(text))+.05)/(luminance(onWhite(stop))+.05);
      assert.ok(ratio>=4.5,`contrast ${text} against worst-case white behind ${stop}: ${ratio}`);
    }
  }
  assert.match(css,/--muted:#e8ebff;--muted-2:#e2e8fa;--error:#ffd9df/);
  assert.match(css,/backdrop-filter:blur\(5px\)/);
  assert.match(css,/prefers-reduced-transparency:reduce\)\{\s*body\[data-fcr-atmosphere="entry"\] #door\{background:#131b36;backdrop-filter:none\}/);
});

test('the mobile scene spans the viewport behind signed-out and degraded content',()=>{
  assert.match(css,/\.fcr-entry-vista\s*\{\s*position:fixed;inset:0/);
  assert.match(css,/@media\(max-width:809px\)\{[\s\S]*?\.fcr-entry-vista\{[^}]*background-size:cover\}/);
  const narrow=css.match(/\.fcr-entry-vista::after\{background:linear-gradient\(180deg,([^}]+)\)\}/)?.[1]??'';
  const stops=[...narrow.matchAll(/#([a-f\d]{8})\b/gi)].map(m=>m[1]);
  assert.ok(stops.length>=2);
  assert.ok(stops.every(stop=>rgb(stop)[3]/255<.5),'no fully opaque mobile cutoff');
  assert.match(welcome,/<main class="card" id="door"/);
  assert.match(welcome,/<section data-for="signed_out"(?: hidden)?>/);
  assert.match(welcome,/<section data-for="degraded" hidden>/);
});

test('existing scene controls and reduced motion remain intact, without altering sign-in wiring',()=>{
  assert.match(css,/@keyframes fcr-landscape-depth\\{0%\\{transform:translate3d\\(0,0,0\\) scale\\(1\\.012\\)\\}50%\\{transform:translate3d\\(-\\.2%,-\\.12%,0\\) scale\\(1\\.032\\)\\}100%\\{transform:translate3d\\(-\\.45%,\\.08%,0\\) scale\\(1\\.048\\)\\}\\}/);
  assert.match(css,/animation:fcr-landscape-depth 30s cubic-bezier\\(\\.45,0,\\.55,1\\) infinite alternate/);
  assert.match(css,/animation:fcr-sunbreath 14s/);
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.match(css,/body\[data-fcr-motion="paused"\] \.fcr-entry-landscape\{animation-play-state:paused\}/);
  assert.match(welcome,/data-fcr-scene-motion hidden/);
  assert.match(welcome,/data-fcr-open-vista hidden/);
  assert.match(welcome,/data-magic-url="\/auth\/magic-link"/);
  assert.match(welcome,/data-member-magic-url="\/auth\/member\/magic-link"/);
  assert.match(motion,/reduced\.addEventListener\('change', render\)/);
  assert.match(motion,/panorama\.showModal\(\)/);
});
