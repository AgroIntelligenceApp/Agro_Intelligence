/* Cabeçalho padrão do Agro Intelligence.
   - Logo e nome centralizados no topo de todas as telas.
   - Clicar no logo/nome volta à tela anterior (history.back).
   - Só vai para a página inicial quando não há tela anterior no histórico. */
(function(){
'use strict';
const SRC=(document.currentScript&&document.currentScript.src)||'';
const RAIZ=SRC.replace(/agro-header\.js(\?.*)?$/,'');
const LOGO=RAIZ+'logo.png';
const INICIO=RAIZ+'dashboard.html';

function voltar(ev){
    if(ev) ev.preventDefault();
    if(window.history.length>1) window.history.back();
    else window.location.href=INICIO;
    return false;
}
function estilo(){
    if(document.getElementById('agro-hdr-style')) return;
    const s=document.createElement('style'); s.id='agro-hdr-style';
    s.textContent=`
.agro-brand{display:flex;justify-content:center;align-items:center;gap:10px;margin:0 auto;padding:8px 0;
  color:#ffffff;text-decoration:none;font-weight:800;letter-spacing:.04em;cursor:pointer;font-size:1.05rem;text-align:center}
.agro-brand img{height:44px;width:auto;object-fit:contain}
.agro-hdr{display:block;width:100%;padding:10px 16px;border-bottom:1px solid rgba(120,160,130,.25);background:rgba(7,19,12,.92)}
`;
    document.head.appendChild(s);
}
function bloco(){
    return `<img src="${LOGO}" alt="" onerror="this.style.display='none'"><span class="agro-nome">Agro Intelligence</span>`;
}
function achaMarca(){
    const cands=[...document.querySelectorAll('body *')].filter(el=>
        /agro\s*intelligence/i.test(el.textContent||'') && (el.textContent||'').trim().length<60 &&
        !el.closest('aside,#sidebar') && ![...el.children].some(c=>/agro\s*intelligence/i.test(c.textContent||'')));
    return cands[0]||null;
}
function aplicar(){
    estilo();
    const achado=achaMarca();
    if(achado){
        const cont=achado.closest('.ai-top,.top-center,.topbar-simple')||achado.closest('a,.brand,.ai-brand,.agro-brand')||achado;
        const img=cont.querySelector('img');
        if(img){
            /* só logo e nome voltam à tela anterior; os demais links do cabeçalho continuam normais */
            [img,achado].forEach(el=>{el.style.cursor='pointer';el.addEventListener('click',voltar);});
            if(cont.tagName==='A'){cont.setAttribute('href','#');cont.addEventListener('click',voltar);}
            if(cont.matches('.top-center,.ai-top')===false) cont.classList.add('agro-brand');
        }else{
            const a=document.createElement('a');
            a.className='agro-brand'; a.href='#'; a.innerHTML=bloco();
            a.addEventListener('click',voltar);
            cont.replaceWith(a);
        }
        return;
    }
    const topo=document.querySelector('header')||document.body;
    const h=document.createElement('header'); h.className='agro-hdr';
    h.innerHTML=`<a class="agro-brand" href="#">${bloco()}</a>`;
    h.querySelector('a').addEventListener('click',voltar);
    if(topo===document.body) document.body.insertBefore(h,document.body.firstChild);
    else topo.insertBefore(h,topo.firstChild);
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',aplicar); else aplicar();
})();
