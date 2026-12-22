/* Menu lateral padrão do módulo Sphenophorus (mesmo da tela do painel).
   Injeta o menu em qualquer tela do módulo, marca a tela atual e mantém o comportamento de recolher. */
(function(){
'use strict';
if(document.getElementById('sidebar')) return;   /* a tela já tem o menu */

const ITENS=[
    {t:'Lançamento',h:'lancamento_sphenophorus.html'},
    {t:'Relatório',h:'relatorio_sphenophorus.html'},
    {t:'Mapa',h:'mapa_sphenophorus.html'},
    {t:'Controle',h:'controle_sphenophorus.html'}
];
const CSS=`
.shell{position:relative;z-index:1;display:flex;flex:1;min-height:calc(100vh - 64px)}
#sidebar{width:252px;flex:none;position:sticky;top:64px;height:calc(100vh - 64px);overflow-y:auto;padding:18px 14px;border-right:1px solid rgba(120,160,130,.25);background:#0a1a10;box-sizing:border-box}
#sidebar .cat{font-size:.7rem;letter-spacing:.06em;color:#7c9a88;text-transform:uppercase;margin:14px 10px 6px}
#sidebar .mi{width:100%;display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:12px;font-size:.9rem;color:#c5dacd;text-align:left;background:transparent;border:0;cursor:pointer;text-decoration:none;box-sizing:border-box}
#sidebar .mi:hover{background:rgba(255,255,255,.07);color:#fff}
#sidebar .mi.active{background:rgba(74,222,128,.16);color:#4ade80;font-weight:700;box-shadow:inset 3px 0 0 #4ade80}
#sidebar .mi .tx{flex:1;white-space:nowrap}
#sidebar .pest-chevron{margin-left:auto;color:#7c9a88}
#sidebar .pest-submenu{margin:0 0 8px 26px;padding-left:10px;border-left:1px solid rgba(255,255,255,.12)}
#sidebar .sub-mi{display:flex;align-items:center;gap:8px;min-height:34px;padding:7px 9px;border-radius:8px;color:#b0c9ba;font-size:.82rem;text-decoration:none}
#sidebar .sub-mi:hover{background:rgba(255,255,255,.06);color:#fff}
#sidebar .sub-mi.active{color:#4ade80;font-weight:700}
body.mini #sidebar{width:76px}
body.mini #sidebar .tx,body.mini #sidebar .cat,body.mini #sidebar .pest-submenu,body.mini #sidebar .pest-chevron{display:none!important}
.shell>div.conteudo{padding:18px 22px 40px;box-sizing:border-box;min-width:0;flex:1}
.shell>div.conteudo>main{padding:0!important;margin:0 auto;max-width:none!important}
#overlay{display:none;position:fixed;inset:64px 0 0 0;background:rgba(0,0,0,.55);z-index:35}
@media (max-width:860px){
  #sidebar{position:fixed;left:0;top:64px;bottom:0;height:auto;z-index:40;width:280px;transform:translateX(-100%);transition:transform .25s}
  #sidebar.open{transform:none}
  #overlay.open{display:block}
}`;

function atual(){ return (location.pathname.split('/').pop()||'').toLowerCase(); }

function montar(){
    const st=document.createElement('style'); st.textContent=CSS; document.head.appendChild(st);
    const aside=document.createElement('aside'); aside.id='sidebar';
    const itens=ITENS.map(i=>`<a class="sub-mi${atual()===i.h.toLowerCase()?' active':''}" href="${i.h}">${i.t}</a>`).join('');
    aside.innerHTML=`<a class="sub-mi" href="../modulo_pragas.html" style="margin:6px 0 10px;display:flex">‹ Menu de pragas</a>
        <div class="cat">Pragas monitoradas</div>
        <div class="pest-submenu-wrap">
            <a class="mi${atual().startsWith('painel')||ITENS.some(i=>i.h===atual())||atual()==='talhoes_aptos_sphenophorus.html'?' active':''}" href="painel_sphenophorus.html"><span class="tx">Sphenophorus</span></a>
            <div class="pest-submenu">${itens}</div>
        </div>`;
    const overlay=document.createElement('div'); overlay.id='overlay';
    overlay.addEventListener('click',()=>{aside.classList.remove('open');overlay.classList.remove('open');});

    const header=document.querySelector('header.top');
    if(!header) return;
    /* cabeçalho no topo do corpo da página, com o menu e o conteúdo logo abaixo */
    if(header.parentNode!==document.body) document.body.insertBefore(header,document.body.firstChild);
    const shell=document.createElement('div'); shell.className='shell';
    shell.appendChild(aside);
    const conteudo=document.createElement('div'); conteudo.className='conteudo';
    shell.appendChild(conteudo);
    const depois=[];
    for(let el=header.nextSibling;el;el=el.nextSibling) depois.push(el);
    depois.forEach(el=>{ if(el.nodeType===1&&(el.tagName==='SCRIPT'||el.tagName==='STYLE'||el.tagName==='LINK')) return; if(el.nodeType===1||(el.nodeType===3&&el.textContent.trim())) conteudo.appendChild(el); });
    document.body.insertBefore(shell,header.nextSibling);
    document.body.appendChild(overlay);

    /* botão de menu no cabeçalho padrão */
    const esq=document.querySelector('.top-left');
    if(esq&&!esq.querySelector('button')){
        const b=document.createElement('button'); b.className='ib'; b.setAttribute('aria-label','Abrir ou fechar o menu');
        b.innerHTML='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg>';
        b.addEventListener('click',()=>{
            if(window.innerWidth<=860){aside.classList.toggle('open');overlay.classList.toggle('open');}
            else document.body.classList.toggle('mini');
        });
        esq.appendChild(b);
    }
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',montar); else montar();
})();
