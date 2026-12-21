/* Ações do cabeçalho padrão: voltar à tela anterior, sair, avatar e menu lateral. */
(function(){
'use strict';
const SRC=(document.currentScript&&document.currentScript.src)||'';
const RAIZ=SRC.replace(/agro-topo\.js(\?.*)?$/,'');
const INICIO=RAIZ+'index.html';

window.agroVoltar=function(ev){
    if(ev&&ev.preventDefault) ev.preventDefault();
    if(window.history.length>1) window.history.back();
    else if(document.referrer && new URL(document.referrer).origin===window.location.origin) window.location.href=document.referrer;
    else window.location.href=RAIZ+'dashboard.html';
    return false;
};

/* Sair: usa a função da própria tela quando existir; senão encerra a sessão aqui */
if(typeof window.deslogar!=='function'){
    window.deslogar=async function(){
        try{
            if(window.supabase&&window.AGRO_CONFIG){
                const c=window.supabase.createClient(window.AGRO_CONFIG.SUPABASE_URL,window.AGRO_CONFIG.SUPABASE_ANON_KEY);
                await c.auth.signOut();
            }
        }catch(_){}
        window.location.href=INICIO;
    };
}

/* Botão Sair do cabeçalho padrão */
function ligarSair(){
    const b=document.getElementById('logout');
    if(b&&!b.dataset.ligado){b.dataset.ligado='1';b.addEventListener('click',ev=>{ev.preventDefault();window.deslogar();});}
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',ligarSair); else ligarSair();

/* Avatar com a inicial do usuário logado */
async function preencherAvatar(){
    const el=document.getElementById('user-avatar');
    if(!el||el.textContent.trim()) return;
    try{
        if(!window.supabase||!window.AGRO_CONFIG) return;
        const c=window.supabase.createClient(window.AGRO_CONFIG.SUPABASE_URL,window.AGRO_CONFIG.SUPABASE_ANON_KEY);
        const {data:{session}}=await c.auth.getSession();
        const email=(session&&session.user&&session.user.email)||'';
        const nome=email.replace(/@app\.ndvi$/i,'');
        if(nome) el.textContent=nome.slice(0,1).toUpperCase();
    }catch(_){}
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',preencherAvatar); else preencherAvatar();
})();
