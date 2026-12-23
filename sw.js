/* Moonsilver: offline cache. After one online visit the game (engine, fonts, models, scanner) runs with no internet. */
const VERSION='son-v6';
const CORE=['./','./index.html','./manifest.webmanifest','./style.css','./pwa.js','./qr.js','./boot.js','./main.js','./icon-192.png','./icon-512.png','./icon-maskable-512.png'];
const LOCAL_LIBS=[   // present when the game is published with the GitHub Action; skipped quietly otherwise
  './lib/three/build/three.module.js','./lib/peerjs.min.js','./lib/jsQR.js',
  './lib/three/examples/jsm/postprocessing/EffectComposer.js','./lib/three/examples/jsm/postprocessing/RenderPass.js',
  './lib/three/examples/jsm/postprocessing/UnrealBloomPass.js','./lib/three/examples/jsm/postprocessing/OutputPass.js',
  './lib/three/examples/jsm/postprocessing/ShaderPass.js','./lib/three/examples/jsm/postprocessing/MaskPass.js','./lib/three/examples/jsm/postprocessing/Pass.js',
  './lib/three/examples/jsm/shaders/CopyShader.js','./lib/three/examples/jsm/shaders/LuminosityHighPassShader.js',
  './lib/three/examples/jsm/shaders/OutputShader.js','./lib/three/examples/jsm/shaders/FXAAShader.js',
  './lib/three/examples/jsm/environments/RoomEnvironment.js',
  './lib/fonts/cinzel/latin-500.css','./lib/fonts/cinzel/latin-700.css','./lib/fonts/cinzel/latin-900.css',
  './lib/fonts/barlow-condensed/latin-500.css','./lib/fonts/barlow-condensed/latin-600.css','./lib/fonts/barlow-condensed/latin-700.css'
];
const EXTRA=[   // public copies, fetched best-effort so the first offline start works even without the local libraries
  'https://cdn.jsdelivr.net/npm/three@0.165.0/build/three.module.js',
  'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js',
  'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js',
  'https://fonts.googleapis.com/css2?family=Cinzel:wght@500;700;900&family=Barlow+Condensed:wght@500;600;700&display=swap'
];
const HOSTS=['cdn.jsdelivr.net','unpkg.com','fonts.googleapis.com','fonts.gstatic.com'];

self.addEventListener('install',e=>{
  e.waitUntil((async()=>{
    const c=await caches.open(VERSION);
    await c.addAll(CORE).catch(()=>{});
    await Promise.allSettled(LOCAL_LIBS.concat(EXTRA).map(u=>c.add(u)));
    self.skipWaiting();
  })());
});
self.addEventListener('activate',e=>{
  e.waitUntil((async()=>{
    for(const k of await caches.keys())if(k!==VERSION)await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  const same=url.origin===location.origin;
  if(!same&&!HOSTS.includes(url.hostname))return;     // live game traffic (PeerJS rooms etc.) is never touched
  const isPage=req.mode==='navigate'||(same&&/\/(index\.html)?$/.test(url.pathname));
  e.respondWith((async()=>{
    const c=await caches.open(VERSION);
    if(isPage){                                       // pages: network first so updates arrive, saved copy when offline
      try{const r=await fetch(req);if(r&&r.ok)c.put('./index.html',r.clone());return r}
      catch(_){return (await c.match(req))||(await c.match('./index.html'))||(await c.match('./'))||Response.error()}
    }
    if(same&&/\.(js|css)$/.test(url.pathname)&&!url.pathname.includes('/lib/')){   // game code: newest first, so it matches the page
      try{const r=await fetch(req,{cache:'no-cache'});if(r&&r.ok){c.put(req,r.clone());return r}}catch(_){}
      return (await c.match(req))||Response.error();
    }
    const hit=await c.match(req);
    if(same){                                         // your own files: show the saved copy now, refresh it in the background
      const fresh=fetch(req).then(r=>{if(r&&r.ok)c.put(req,r.clone());return r}).catch(()=>null);
      if(hit){e.waitUntil(fresh);return hit}
      return (await fresh)||Response.error();
    }
    if(hit)return hit;                                // pinned CDN files never change: saved copy first
    try{const r=await fetch(req);if(r&&(r.ok||r.type==='opaque'))c.put(req,r.clone());return r}
    catch(_){return Response.error()}
  })());
});
