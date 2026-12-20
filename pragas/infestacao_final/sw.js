/* Infestação Final: abre sem internet depois da primeira visita. Escopo: pragas/infestacao_final/ */
const CACHE='agro-infestacao-v1';
const ARQUIVOS=['./lancamento.html','./relatorio.html','./infestacao.js','./manifest.webmanifest','../supabase.min.js','../../config.js'];
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await Promise.all(ARQUIVOS.map(a=>fetch(a,{cache:'reload'}).then(r=>r.ok&&c.put(a,r)).catch(()=>{})));await self.skipWaiting();})()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
    const r=e.request;
    if(r.method!=='GET'||new URL(r.url).origin!==self.location.origin) return;
    e.respondWith((async()=>{try{const res=await fetch(r);if(res.ok){(await caches.open(CACHE)).put(r,res.clone());}return res;}
        catch(_){const hit=await caches.match(r,{ignoreSearch:true});return hit||new Response('Indisponível offline.',{status:503});}})());
});
