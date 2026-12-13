const CACHE='agro-colheita-v1';
const ASSETS=['./lancamentos.html','./resumo.html','./relatorios.html','./configurar_faixas.html','./mapa_calor.html','./colheita.css','./colheita.js','../modulo_qualidade.html'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('agro-colheita-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==self.location.origin)return;e.respondWith(fetch(r).then(res=>{if(res&&res.ok)caches.open(CACHE).then(c=>c.put(r,res.clone()));return res;}).catch(async()=>{const c=await caches.match(r);if(c)return c;if(r.mode==='navigate')return caches.match('./lancamentos.html');return new Response('Arquivo indisponível offline.',{status:503});}));});
