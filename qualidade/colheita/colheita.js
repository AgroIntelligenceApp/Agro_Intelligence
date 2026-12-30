(function(){
'use strict';

const SB_URL=window.AGRO_CONFIG?.SUPABASE_URL||null;
const SB_KEY=window.AGRO_CONFIG?.SUPABASE_ANON_KEY||null;
const DB='agro_colheita_offline', STORE='dados';

// Materiais medidos em t/ha (amostra fixa de 10 m²: 1 kg na amostra = 1 t/ha) e pisoteio em %
const IND=[
  ['ponteiro','Ponteiro','t/ha'],['soqueira','Soqueira','t/ha'],['inteira','Inteira','t/ha'],
  ['tolete','Tolete','t/ha'],['pedaco','Pedaço','t/ha'],['estilhaco','Estilhaço','t/ha'],
  ['pisoteio','Pisoteio','%'],
  ['perda','Perda total','t/ha']
];
const KS=['ponteiro','soqueira','inteira','tolete','pedaco','estilhaco'];
const NOME={ponteiro:'Ponteiro',soqueira:'Soqueira',inteira:'Inteira',tolete:'Tolete',pedaco:'Pedaço',estilhaco:'Estilhaço',pisoteio:'Pisoteio',perda:'Perda total'};
// Colunas que existem em public.avaliacoes_colheita (nada além disso é enviado ao servidor)
const COLS=['local_id','cliente_id','safra_id','talhao_id','nome_fazenda','codigo_bloco','codigo_talhao','data_avaliacao',
  'porte','turno','colhedora','area_amostrada_m2','ponteiro_kg','soqueira_kg','inteira_kg','tolete_kg','pedaco_kg','estilhaco_kg',
  'total_ton_perda','ruas_avaliadas','ruas_pisadas','latitude','longitude','criado_por'];   // pisoteio_percentual é coluna gerada: não é enviada
const FX_NOMES=['Crítico inferior','Atenção inferior','Ideal','Atenção superior','Crítico superior'];
const FX_CLASSE=['fx0','fx1','fx2','fx1','fx0'];
const FX_COR=['#ef4444','#f59e0b','#22c55e','#f59e0b','#ef4444'];

class Fatal extends Error{}   // erro definitivo (ex.: módulo desabilitado): não adianta usar dados em cache
const comTimeout=(p,ms)=>new Promise((ok,no)=>{
  const t=setTimeout(()=>no(Error('Tempo esgotado: sinal fraco.')),ms);
  p.then(v=>{clearTimeout(t);ok(v);},e=>{clearTimeout(t);no(e);});
});
// Com sinal fraco o navegador pode ficar minutos esperando; limitamos cada requisição a 15 s.
function fetchComTimeout(url,opts={}){
  const c=new AbortController(), t=setTimeout(()=>c.abort(),15000);
  if(opts.signal) opts.signal.addEventListener('abort',()=>c.abort());
  return fetch(url,{...opts,signal:c.signal}).finally(()=>clearTimeout(t));
}
const msgErro=e=>{
  const m=(e&&e.message)||String(e);
  return /jwt|token|expired|unauthor/i.test(m)?'sessão expirada: entre novamente no sistema, com internet, para enviar':m;
};
let sincronizando=false;
let sb=null, ctx=null, registros=[], faixas=[], editando=null;
let mapaInstancia=null;
const filtro={safra:'',fazenda:'',de:'',ate:''};

const $=id=>document.getElementById(id);
const num=v=>v===''||v==null?null:Number(v);
const txt=v=>{const s=String(v??'').trim();return s?s:null;};
const fmt=(v,d=2)=>v==null||v===''||!Number.isFinite(Number(v))?'—':Number(v).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hoje=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};

function status(m,t=''){const e=$('status');if(e){e.textContent=m;e.className='status '+t;}}

/* ---------- IndexedDB (fila offline + cache) ---------- */
let dbp=null;
function db(){
  return dbp||(dbp=new Promise((ok,no)=>{
    const r=indexedDB.open(DB,1);
    r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE,{keyPath:'key'});};
    r.onsuccess=()=>ok(r.result);
    r.onerror=()=>{dbp=null;no(r.error);};
  }));
}
async function tx(mode,fn){
  const d=await db();
  return new Promise((ok,no)=>{
    const t=d.transaction(STORE,mode);
    const r=fn(t.objectStore(STORE));
    t.oncomplete=()=>ok(r&&r.result);
    t.onerror=()=>no(t.error);
    t.onabort=()=>no(t.error);
  });
}
const put=(k,v)=>tx('readwrite',s=>s.put({key:k,value:v}));
const del=k=>tx('readwrite',s=>s.delete(k));
const all=async()=>((await tx('readonly',s=>s.getAll()))||[]).map(x=>x.value);
const get=async k=>{const r=await tx('readonly',s=>s.get(k));return r?.value??null;};

/* ---------- Identificação do cliente ---------- */
async function identificar(session){
  const whatsapp=(session.user.email||'').replace(/@app\.ndvi$/i,'').trim();
  if(!whatsapp) throw Error('Não foi possível identificar o WhatsApp do usuário.');

  const {data:u,error:eu}=await sb.from('usuarios').select('cliente_id,nome').eq('whatsapp',whatsapp).maybeSingle();
  if(eu) throw eu;
  let clienteId=u?.cliente_id, nome=u?.nome||'Cliente';

  if(!clienteId){
    const {data:cd,error:ec}=await sb.from('clientes').select('id,nome').eq('whatsapp',whatsapp).maybeSingle();
    if(ec) throw ec;
    if(cd){clienteId=cd.id;nome=cd.nome||nome;}
  }
  if(!clienteId) throw new Fatal('Cliente não identificado. Verifique o vínculo do WhatsApp.');

  const {data:c,error:ep}=await sb.from('clientes').select('id,nome,mod_colheita').eq('id',clienteId).single();
  if(ep) throw ep;
  if(c.mod_colheita!==true) throw new Fatal('Módulo Qualidade Colheita não habilitado para este cliente.');
  return {cliente_id:c.id,nome:c.nome||nome,user_id:session.user.id};
}

async function carregarContexto(session){
  const c=await identificar(session);
  const {data:tal,error:et}=await sb.from('talhoes').select('id,codigo_talhao,codigo_bloco,nome_fazenda,area_hectares,geom')
    .eq('cliente_id',c.cliente_id).order('nome_fazenda').order('codigo_bloco').order('codigo_talhao');
  if(et) throw et;
  c.talhoes=tal||[];
  const {data:saf,error:es}=await sb.from('safras').select('id,nome,ativa').eq('cliente_id',c.cliente_id).order('nome',{ascending:false});
  const prev=await get('contexto');
  c.safras=es?(prev&&prev.cliente_id===c.cliente_id?prev.safras||[]:[]):(saf||[]);
  const {data:tch,error:etch}=await sb.from('talhao_safra').select('talhao_id,safra_id,tch_realizado').eq('cliente_id',c.cliente_id);
  c.tchs=etch?(prev&&prev.cliente_id===c.cliente_id?prev.tchs||[]:[]):(tch||[]).filter(x=>x.tch_realizado!=null).map(x=>[`${x.talhao_id}|${x.safra_id}`,Number(x.tch_realizado)]);
  return c;
}

/* ---------- Inicialização ---------- */
async function init(){
  if(!SB_URL) throw Error('Arquivo config.js não encontrado na raiz do site. Envie o config.js para a raiz do repositório.');
  const cached=await get('contexto');
  if(!window.supabase) throw Error('Biblioteca Supabase não carregada.');
  sb=window.supabase.createClient(SB_URL,SB_KEY,{
    auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true},
    global:{fetch:fetchComTimeout}
  });

  if(!navigator.onLine){
    // Campo sem sinal: não depende de login nem de rede, usa o que foi salvo no aparelho
    if(!cached) throw Error('Sem internet e sem dados salvos. Abra este módulo uma vez com internet neste aparelho.');
    ctx=cached;
  }else{
    try{
      const {data:{session},error}=await sb.auth.getSession();
      if(error) throw error;
      if(!session){location.href='../../index.html';return;}
      ctx=await comTimeout(carregarContexto(session),12000);
      await put('contexto',ctx);
    }catch(e){
      // "Online" no celular nem sempre significa internet de verdade: com sinal fraco, segue com o cache
      if(e instanceof Fatal||!cached) throw e;
      ctx=cached;
      status('Sinal fraco ou instável: usando os dados salvos no aparelho.','warn');
    }
  }

  if($('cliente-nome')) $('cliente-nome').textContent=ctx.nome||'';
  if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});

  await carregarFaixasDados();

  if($('talhao_id')) preencherTalhoes();
  if($('safra_id')) await preencherSafras();
  // Diagnóstico visível: o usuário sabe se o módulo carregou os dados
  const nT=(ctx.talhoes||[]).length, nS=(ctx.safras||[]).length;
  if(!nT) status('Nenhum talhão encontrado para este cliente. Peça ao administrador para cadastrar os talhões.','warn');
  else if(!nS) status(`${nT} talhão(ões) carregados, mas nenhuma safra ativa. Peça ao administrador para cadastrar a safra.`,'warn');
  else status(`Pronto: ${nT} talhão(ões) e ${nS} safra(s) carregados.`,'ok');
  if($('data_avaliacao')&&!$('data_avaliacao').value) $('data_avaliacao').value=hoje();
  if($('form-colheita')) $('form-colheita').addEventListener('submit',salvar);
  if($('btn-cancelar-edicao')) $('btn-cancelar-edicao').addEventListener('click',()=>{sairEdicao();limparForm();});
  if($('ultimos')) $('ultimos').addEventListener('click',aoClicarAcao);

  const fe=$('filtros');
  if(fe){
    fe.addEventListener('change',ev=>{const k=ev.target.dataset.f;if(k){filtro[k]=ev.target.value;render();}});
    fe.addEventListener('click',ev=>{if(ev.target.id==='filtro-limpar'){Object.keys(filtro).forEach(k=>filtro[k]='');montarFiltros();render();}});
  }
  ['mapa-ind','mapa-modo'].forEach(id=>{if($(id)) $(id).addEventListener('change',mapa);});

  await carregar();

  if(navigator.onLine){
    sincronizar().then(n=>n?carregar():null).catch(e=>status('Sincronização pendente: '+msgErro(e),'warn'));
  }
  window.addEventListener('online',async()=>{
    try{await sincronizar();await carregar();status('Dados sincronizados.','ok');}
    catch(e){status('Falha na sincronização: '+msgErro(e),'warn');}
  });
  window.addEventListener('offline',()=>status('Sem internet: os lançamentos ficam salvos neste aparelho.','warn'));
}

function preencherTalhoes(){
  const s=$('talhao_id');
  s.innerHTML='<option value="">Selecione o talhão</option>'+(ctx.talhoes||[]).map(t=>
    '<option value="'+esc(t.id)+'">'+esc([t.nome_fazenda,t.codigo_bloco,t.codigo_talhao].filter(Boolean).join(' / '))+'</option>').join('');
}

async function preencherSafras(){
  const s=$('safra_id');
  const lista=ctx.safras||[];
  s.innerHTML=(lista.length?'<option value="">Selecione a safra</option>':'<option value="">Nenhuma safra cadastrada</option>')+
    lista.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.nome||'Safra sem nome')+(x.ativa===false?' (inativa)':'')+'</option>').join('');
  s.required=lista.length>0;
  const ult=await get('ultima_safra');
  if(ult&&ult.cliente_id===ctx.cliente_id&&lista.some(x=>x.id===ult.safra_id)) s.value=ult.safra_id;
  else{const a=lista.find(x=>x.ativa!==false);if(a) s.value=a.id;}
}

function limparForm(){
  const f=$('form-colheita');if(!f) return;
  f.reset();
  $('data_avaliacao').value=hoje();
  if($('safra_id')) preencherSafras();
}

/* ---------- GPS ---------- */
function gps(){
  return new Promise((ok,no)=>{
    if(!navigator.geolocation) return no(Error('GPS não disponível.'));
    navigator.geolocation.getCurrentPosition(
      p=>ok({latitude:p.coords.latitude,longitude:p.coords.longitude}),
      e=>no(Error(e.code===1?'Permita o acesso à localização.':'Não foi possível obter GPS.')),
      {enableHighAccuracy:true,timeout:25000,maximumAge:0});
  });
}

/* ---------- Lançamento / edição ---------- */
const perdaTotal=x=>{
  const s=KS.reduce((a,k)=>a+Number(x[k+'_kg']||0),0);
  return Number(x.total_ton_perda)>0?Number(x.total_ton_perda):s;
};
const pisoteioDe=x=>x.pisoteio_percentual!=null&&x.pisoteio_percentual!==''?Number(x.pisoteio_percentual):Number(x.ruas_pisadas)*10;

async function salvar(ev){
  ev.preventDefault();
  const f=ev.currentTarget, fd=new FormData(f);
  const t=(ctx.talhoes||[]).find(x=>x.id===fd.get('talhao_id'));
  if(!t) return status('Selecione o talhão.','error');

  const safraId=fd.get('safra_id')||null;
  if((ctx.safras||[]).length&&!safraId) return status('Selecione a safra.','error');

  const ruas=Number(fd.get('ruas_pisadas'));
  if(!Number.isInteger(ruas)||ruas<0||ruas>10) return status('Informe de 0 a 10 ruas pisadas.','error');

  const pesos={};
  for(const k of KS){
    const v=num(fd.get(k+'_kg'));
    if(v===null||!Number.isFinite(v)||v<0) return status('Informe um peso válido para '+NOME[k]+'.','error');
    pesos[k+'_kg']=v;
  }
  const total=Math.round(KS.reduce((a,k)=>a+pesos[k+'_kg'],0)*1000)/1000;

  const campos={
    talhao_id:t.id,nome_fazenda:t.nome_fazenda||'',codigo_bloco:t.codigo_bloco||'',codigo_talhao:t.codigo_talhao||'',
    data_avaliacao:fd.get('data_avaliacao'),safra_id:safraId,
    porte:txt(fd.get('porte')),turno:txt(fd.get('turno')),colhedora:txt(fd.get('colhedora')),
    area_amostrada_m2:10,...pesos,total_ton_perda:total,
    ruas_avaliadas:10,ruas_pisadas:ruas,pisoteio_percentual:ruas*10
  };

  const b=$('btn-salvar');
  if(b) b.disabled=true;
  let x;
  try{
    if(editando){
      x={...editando,...campos,criado_por:ctx.user_id||null,__pending:true};
    }else{
      status('Obtendo coordenadas GPS…');
      const p=await gps();
      x={local_id:crypto.randomUUID(),cliente_id:ctx.cliente_id,...campos,
         latitude:p.latitude,longitude:p.longitude,criado_por:ctx.user_id||null,__pending:true};
    }
    await put('av:'+x.local_id,x);
    if(safraId) await put('ultima_safra',{cliente_id:ctx.cliente_id,safra_id:safraId});
  }catch(e){
    status('Não foi possível salvar: '+(e.message||e),'error');
    if(b) b.disabled=false;
    return;
  }

  const eraEdicao=!!editando;
  sairEdicao();
  limparForm();
  if(b) b.disabled=false;                       // já pode registrar a próxima amostra
  registros=[x,...registros.filter(r=>r.local_id!==x.local_id)];
  render();                                      // aparece na lista na hora, mesmo sem internet
  await pendentes();

  if(!navigator.onLine){
    status('Avaliação salva offline; será enviada quando houver internet.','ok');
    return;
  }
  status('Avaliação salva. Enviando em segundo plano…','ok');
  sincronizar()
    .then(async n=>{
      await carregar();
      status(n?(eraEdicao?'Avaliação atualizada e sincronizada.':'Avaliação salva e sincronizada.'):'Avaliação salva.','ok');
    })
    .catch(async e=>{
      await carregar().catch(()=>{});
      status('Avaliação salva neste aparelho. Ainda não foi enviada ('+msgErro(e)+'); será reenviada automaticamente.','warn');
    });
}

function entrarEdicao(r){
  editando=r;
  const set=(id,v)=>{const e=$(id);if(e) e.value=v??'';};
  set('talhao_id',r.talhao_id);set('safra_id',r.safra_id);set('data_avaliacao',r.data_avaliacao);
  set('porte',r.porte);set('turno',r.turno);set('colhedora',r.colhedora);
  KS.forEach(k=>set(k+'_kg',r[k+'_kg']));
  set('ruas_pisadas',r.ruas_pisadas);
  if($('edit-banner')){$('edit-banner').hidden=false;$('edit-banner').textContent='Editando a avaliação de '+r.data_avaliacao+' — '+[r.nome_fazenda,r.codigo_bloco,r.codigo_talhao].filter(Boolean).join(' / ')+'. As coordenadas GPS originais são mantidas.';}
  if($('btn-cancelar-edicao')) $('btn-cancelar-edicao').hidden=false;
  if($('btn-salvar')) $('btn-salvar').textContent='Salvar alterações';
  window.scrollTo({top:0,behavior:'smooth'});
}
function sairEdicao(){
  editando=null;
  if($('edit-banner')) $('edit-banner').hidden=true;
  if($('btn-cancelar-edicao')) $('btn-cancelar-edicao').hidden=true;
  if($('btn-salvar')) $('btn-salvar').textContent='Salvar avaliação';
}

async function excluir(id){
  const r=registros.find(x=>x.local_id===id);
  if(!r) return;
  if(!confirm('Excluir a avaliação de '+r.data_avaliacao+' ('+[r.nome_fazenda,r.codigo_bloco,r.codigo_talhao].filter(Boolean).join(' / ')+')? Esta ação não pode ser desfeita.')) return;
  try{
    if(!r.__pending){
      if(!navigator.onLine||!sb) return status('Para excluir uma avaliação já sincronizada é preciso estar online.','warn');
      const {data,error}=await sb.from('avaliacoes_colheita').delete().eq('local_id',id).select('local_id');
      if(error) throw error;
      if(!data||!data.length) status('O servidor não removeu nenhum registro (sem permissão ou já excluído).','warn');
    }
    await del('av:'+id);
    if(editando&&editando.local_id===id){sairEdicao();limparForm();}
    await carregar();
    status('Avaliação excluída.','ok');
  }catch(e){status('Não foi possível excluir: '+(e.message||e),'error');}
}

function aoClicarAcao(ev){
  const b=ev.target.closest('button[data-act]');if(!b) return;
  const id=b.dataset.id;
  if(b.dataset.act==='excluir') return excluir(id);
  if(b.dataset.act==='editar'){const r=registros.find(x=>x.local_id===id);if(r) entrarEdicao(r);}
}

/* ---------- Sincronização ---------- */
async function pendentes(){
  const e=$('sync-count');
  if(e&&ctx) e.textContent=(await all()).filter(x=>x?.local_id&&x.cliente_id===ctx.cliente_id&&x.__pending).length+' pendente(s)';
}

async function sincronizar(){
  if(!sb||!navigator.onLine||!ctx||sincronizando) return 0;
  sincronizando=true;
  try{
    const fila=(await all()).filter(x=>x?.local_id&&x.__pending&&x.cliente_id===ctx.cliente_id);
    const falhas=[];
    let enviados=0;
    for(const x of fila){
      const p={};
      COLS.forEach(c=>{if(x[c]!==undefined) p[c]=x[c];});
      const {error}=await sb.from('avaliacoes_colheita').upsert(p,{onConflict:'local_id'});
      if(error){falhas.push(error.message);continue;}
      x.__pending=false;
      await put('av:'+x.local_id,x);
      enviados++;
    }
    await pendentes();
    if(falhas.length) throw Error(falhas.length+' registro(s) não enviado(s): '+falhas[0]);
    return enviados;
  }finally{sincronizando=false;}
}

async function carregarFaixasDados(){
  if(navigator.onLine&&sb){
    const {data,error}=await sb.from('qualidade_faixas')
      .select('indicador,unidade,limite_critico_inferior,ideal_minimo,ideal_maximo,limite_critico_superior,limite_atencao,ativo')
      .eq('cliente_id',ctx.cliente_id).eq('modulo','colheita').eq('ativo',true);
    if(!error){faixas=data||[];await put('faixas',{cliente_id:ctx.cliente_id,itens:faixas});return;}
    status('Não foi possível carregar as faixas de qualidade: '+error.message,'warn');
  }
  const c=await get('faixas');
  faixas=c&&c.cliente_id===ctx.cliente_id?(c.itens||[]):[];
}

async function carregar(){
  const local=(await all()).filter(x=>x?.local_id&&x.cliente_id===ctx?.cliente_id);
  const cr=await get('remoto');
  let base=cr&&cr.cliente_id===ctx.cliente_id?(cr.itens||[]):[];
  let remotoOk=false;

  if(navigator.onLine&&sb){
    let rem=[],ok=true;
    for(let i=0;;i+=1000){
      const {data,error}=await sb.from('avaliacoes_colheita').select('*').eq('cliente_id',ctx.cliente_id)
        .order('data_avaliacao',{ascending:false}).order('created_at',{ascending:false}).range(i,i+999);
      if(error){status('Exibindo registros salvos no aparelho. '+error.message,'warn');ok=false;break;}
      rem=rem.concat(data||[]);
      if(!data||data.length<1000) break;
    }
    if(ok){base=rem;remotoOk=true;await put('remoto',{cliente_id:ctx.cliente_id,itens:rem});}
  }

  const m=new Map(base.map(x=>[x.local_id,x]));
  for(const x of local){
    if(x.__pending) m.set(x.local_id,x);
    else if(!m.has(x.local_id)){
      if(remotoOk) await del('av:'+x.local_id);   // removido no servidor: some também do aparelho
      else m.set(x.local_id,x);
    }
  }
  registros=[...m.values()];
  await pendentes();
  preencherListas();
  montarFiltros();
  render();
}

function preencherListas(){
  ['porte','turno','colhedora'].forEach(c=>{
    const d=$('lista-'+c);if(!d) return;
    d.innerHTML=[...new Set(registros.map(x=>x[c]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'))
      .map(v=>'<option value="'+esc(v)+'">').join('');
  });
}

/* ---------- Faixas / classificação ---------- */
function faixaDe(ind){
  const f=faixas.find(x=>x.indicador===ind);if(!f) return null;
  const l=[f.limite_critico_inferior,f.ideal_minimo,f.ideal_maximo,f.limite_critico_superior].map(Number);
  if(!l.every(Number.isFinite)) return null;
  const at=f.limite_atencao==null?null:Number(f.limite_atencao);
  return {ci:l[0],imin:l[1],imax:l[2],cs:l[3],at:Number.isFinite(at)?at:null};
}
/* Colheita: 0 = crítico (vermelho, a partir do crítico), 1 = amarelo (entre o bom e o crítico), 2 = bom (verde, até o bom).
   Faixas de 4 limites (plantio/legado): 5 zonas, como antes. */
function classe(ind,v){
  const f=faixaDe(ind);
  if(!f||v==null||v===''||!Number.isFinite(Number(v))) return null;
  v=Number(v);
  if(f.at!=null){ if(v<=f.imax) return 2; if(v<f.cs) return 1; return 0; }   // verde até o bom; amarelo até o crítico; vermelho a partir do crítico
  if(v<f.ci) return 0; if(v<f.imin) return 1; if(v<=f.imax) return 2; if(v<=f.cs) return 3; return 4;
}
const tdFx=(ind,v,d=2,suf='')=>{const c=classe(ind,v);return '<td'+(c==null?'':' class="'+FX_CLASSE[c]+'" title="'+FX_NOMES[c]+'"')+'>'+fmt(v,d)+suf+'</td>';};
function valorInd(x,k){return k==='pisoteio'?pisoteioDe(x):k==='perda'?perdaTotal(x):Number(x[k+'_kg']);}
function legendaFaixas(){
  return '<div class="legenda">'+[['fx0','Crítico'],['fx1','Atenção'],['fx2','Ideal']].map(([c,n])=>'<span class="chip '+c+'">'+n+'</span>').join('')+
    '<span class="muted">Cores conforme as faixas definidas para este cliente.</span></div>';
}

/* ---------- Filtros ---------- */
function filtrados(){
  return registros.filter(x=>{
    if(filtro.safra==='__sem'){if(x.safra_id) return false;}
    else if(filtro.safra&&x.safra_id!==filtro.safra) return false;
    if(filtro.fazenda&&(x.nome_fazenda||'')!==filtro.fazenda) return false;
    if(filtro.de&&String(x.data_avaliacao)<filtro.de) return false;
    if(filtro.ate&&String(x.data_avaliacao)>filtro.ate) return false;
    return true;
  });
}
function montarFiltros(){
  const e=$('filtros');if(!e||!ctx) return;
  const fazs=[...new Set(registros.map(x=>x.nome_fazenda).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const sel=(v,c)=>v===c?' selected':'';
  e.innerHTML='<h2>Filtros</h2><div class="grid filtros-grid">'+
    '<div class="field"><label>Safra</label><select data-f="safra"><option value="">Todas as safras</option>'+
      (ctx.safras||[]).map(s=>'<option value="'+esc(s.id)+'"'+sel(filtro.safra,s.id)+'>'+esc(s.nome||'Safra sem nome')+'</option>').join('')+
      (registros.some(x=>!x.safra_id)?'<option value="__sem"'+sel(filtro.safra,'__sem')+'>Sem safra vinculada</option>':'')+'</select></div>'+
    '<div class="field"><label>Fazenda</label><select data-f="fazenda"><option value="">Todas as fazendas</option>'+
      fazs.map(f=>'<option value="'+esc(f)+'"'+sel(filtro.fazenda,f)+'>'+esc(f)+'</option>').join('')+'</select></div>'+
    '<div class="field"><label>De</label><input type="date" data-f="de" value="'+esc(filtro.de)+'"></div>'+
    '<div class="field"><label>Até</label><input type="date" data-f="ate" value="'+esc(filtro.ate)+'"></div>'+
  '</div><div class="actions"><button class="btn secondary" type="button" id="filtro-limpar">Limpar filtros</button></div>';
}

/* ---------- Visualizações ---------- */
function avg(a){const v=a.filter(x=>x!=null&&x!==''&&Number.isFinite(Number(x)));return v.length?v.reduce((s,n)=>s+Number(n),0)/v.length:null;}
function kpi(a,b){return '<div class="kpi"><span>'+a+'</span><strong>'+b+'</strong></div>';}
const nomeSafra=id=>id?((ctx.safras||[]).find(s=>s.id===id)?.nome||'Safra não identificada'):'—';

function render(){
  const page=document.body.dataset.page;
  if(page==='lancamentos') ultimos();
  if(page==='resumo'){resumo();carregarFaixas();}
  if(page==='relatorios') relatorio();
  if(page==='mapa') mapa();
  if(page==='relatorios'){dashboard();relatorio();}
}

function ultimos(){
  const e=$('ultimos');if(!e) return;
  const a=[...registros].sort((x,y)=>String(y.data_avaliacao).localeCompare(String(x.data_avaliacao))).slice(0,15);
  e.innerHTML=a.length?a.map(x=>
    '<tr><td>'+esc(x.data_avaliacao)+'</td><td>'+esc(x.nome_fazenda)+'</td>'+
    '<td>'+esc((x.codigo_bloco||'')+' / '+(x.codigo_talhao||''))+'</td>'+
    '<td>'+esc(nomeSafra(x.safra_id))+'</td>'+
    tdFx('estilhaco',x.estilhaco_kg,3)+
    '<td>'+fmt(perdaTotal(x),3)+'</td>'+
    tdFx('pisoteio',pisoteioDe(x),0,'%')+
    '<td>'+(x.__pending?'Pendente':'Sincronizado')+'</td>'+
    '<td class="acoes"><button type="button" class="btn secondary sm" data-act="editar" data-id="'+esc(x.local_id)+'">Editar</button> '+
    '<button type="button" class="btn secondary sm" data-act="excluir" data-id="'+esc(x.local_id)+'">Excluir</button></td></tr>').join('')
    :'<tr><td colspan="9" class="empty">Nenhuma avaliação registrada.</td></tr>';
}

function grupos(lista){
  const m=new Map();
  lista.forEach(x=>{const k=[x.nome_fazenda,x.codigo_bloco,x.codigo_talhao].join(' | ');if(!m.has(k)) m.set(k,[]);m.get(k).push(x);});
  return [...m.entries()].sort((a,b)=>a[0].localeCompare(b[0],'pt-BR'));
}

function resumo(){
  const e=$('painel-resumo');if(!e) return;
  const L=filtrados();
  e.innerHTML=
    '<div class="kpis">'+kpi('Avaliações',L.length)+kpi('Fazendas',new Set(L.map(x=>x.nome_fazenda)).size)+
      kpi('Perda total média',fmt(avg(L.map(perdaTotal)))+' t/ha')+kpi('Pisoteio médio',fmt(avg(L.map(pisoteioDe)),1)+'%')+'</div>'+
    legendaFaixas()+
    '<div class="table-wrap"><table><thead><tr><th>Fazenda / Bloco / Talhão</th><th>Avaliações</th>'+
      KS.map(k=>'<th>'+NOME[k]+' (t/ha)</th>').join('')+'<th>Perda total</th><th>Pisoteio</th></tr></thead><tbody>'+
    (L.length?grupos(L).map(([g,a])=>
      '<tr><td>'+esc(g)+'</td><td>'+a.length+'</td>'+
      KS.map(k=>tdFx(k,avg(a.map(x=>x[k+'_kg'])))).join('')+
      '<td>'+fmt(avg(a.map(perdaTotal)))+'</td>'+tdFx('pisoteio',avg(a.map(pisoteioDe)),1,'%')+'</tr>').join('')
      :'<tr><td colspan="10" class="empty">Nenhuma avaliação para os filtros selecionados.</td></tr>')+
    '</tbody></table></div>';
}

function chart(id,items,suffix=''){
  const e=$(id);if(!e) return;
  const max=Math.max(1,...items.map(x=>Number(x.v)||0));
  e.innerHTML='<div class="chart">'+items.map(x=>
    '<div class="chart-col"><b>'+fmt(x.v,1)+suffix+'</b><i style="height:'+Math.max(2,(Number(x.v)||0)/max*135)+'px"></i><small>'+esc(x.l)+'</small></div>').join('')+'</div>';
}

function distribuicao(L){
  const itens=IND.filter(([k])=>faixaDe(k));
  if(!itens.length) return '<p class="muted">Nenhuma faixa de qualidade configurada para este cliente. Peça ao administrador para configurar as faixas.</p>';
  return itens.map(([k,n])=>{
    const cont=[0,0,0,0,0];
    L.forEach(x=>{const c=classe(k,valorInd(x,k));if(c!=null) cont[c]++;});
    const tot=cont.reduce((a,b)=>a+b,0);
    return '<div class="dist"><div class="dist-nome">'+n+' <small class="muted">('+tot+' avaliações)</small></div><div class="stack">'+
      (tot?cont.map((q,i)=>q?'<div class="seg '+FX_CLASSE[i]+'" style="width:'+(q/tot*100)+'%" title="'+FX_NOMES[i]+': '+q+' ('+fmt(q/tot*100,1)+'%)">'+(q/tot>=.08?fmt(q/tot*100,0)+'%':'')+'</div>':'').join(''):'<div class="seg">sem dados</div>')+
      '</div></div>';
  }).join('')+'<div class="legenda">'+FX_NOMES.map((n,i)=>'<span class="chip '+FX_CLASSE[i]+'">'+n+'</span>').join('')+'</div>';
}

function relatorio(){
  const e=$('painel-relatorios');if(!e) return;
  const L=filtrados();
  e.innerHTML=
    '<div class="chart-card" style="margin-bottom:14px"><h3>Distribuição por faixa de qualidade</h3>'+distribuicao(L)+'</div>'+
    '<div class="actions no-print"><button class="btn" id="csv" type="button">Baixar detalhamento CSV</button>'+
      '<button class="btn secondary" type="button" onclick="window.print()">Imprimir / PDF</button></div>'+
    '<div class="table-wrap" style="margin-top:16px"><table><thead><tr><th>Data</th><th>Safra</th><th>Fazenda</th><th>Bloco</th><th>Talhão</th>'+
      '<th>Porte</th><th>Turno</th><th>Colhedora</th>'+KS.map(k=>'<th>'+NOME[k]+'</th>').join('')+'<th>Perda total</th><th>Ruas pisadas</th><th>Pisoteio</th></tr></thead><tbody>'+
    (L.length?L.map(x=>
      '<tr><td>'+esc(x.data_avaliacao)+'</td><td>'+esc(nomeSafra(x.safra_id))+'</td><td>'+esc(x.nome_fazenda)+'</td><td>'+esc(x.codigo_bloco)+'</td><td>'+esc(x.codigo_talhao)+'</td>'+
      '<td>'+esc(x.porte||'—')+'</td><td>'+esc(x.turno||'—')+'</td><td>'+esc(x.colhedora||'—')+'</td>'+
      KS.map(k=>tdFx(k,x[k+'_kg'],3)).join('')+'<td>'+fmt(perdaTotal(x),3)+'</td><td>'+esc(x.ruas_pisadas)+'/10</td>'+tdFx('pisoteio',pisoteioDe(x),0,'%')+'</tr>').join('')
      :'<tr><td colspan="16" class="empty">Nenhuma avaliação para os filtros selecionados.</td></tr>')+
    '</tbody></table></div>';
  const b=$('csv');if(b) b.onclick=csv;
}

function csv(){
  const cel=v=>{
    if(v==null) return '';
    let s=typeof v==='number'?String(v).replace('.',','):String(v);
    if(/[;"\n\r]/.test(s)) s='"'+s.replace(/"/g,'""')+'"';
    return s;
  };
  const cab=['Data','Safra','Fazenda','Bloco','Talhão','Porte','Turno','Colhedora','Ponteiro (t/ha)','Soqueira (t/ha)','Inteira (t/ha)','Tolete (t/ha)','Pedaço (t/ha)','Estilhaço (t/ha)','Perda total (t/ha)','Ruas pisadas','Pisoteio (%)','Latitude','Longitude'];
  const rows=[cab.join(';'),...filtrados().map(x=>[x.data_avaliacao,nomeSafra(x.safra_id),x.nome_fazenda,x.codigo_bloco,x.codigo_talhao,x.porte,x.turno,x.colhedora,
    ...KS.map(k=>x[k+'_kg']!=null?Number(x[k+'_kg']):null),perdaTotal(x),x.ruas_pisadas,pisoteioDe(x),x.latitude,x.longitude].map(cel).join(';'))];
  const b=new Blob(['\ufeff'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'});
  const u=URL.createObjectURL(b),a=document.createElement('a');
  a.href=u;a.download='relatorio_colheita.csv';a.click();URL.revokeObjectURL(u);
}

/* ---------- Faixas (somente leitura para o cliente) ---------- */
function carregarFaixas(){
  const e=$('faixas-lista');if(!e) return;
  e.innerHTML='<div class="table-wrap"><table><thead><tr><th>Indicador</th><th>Unidade</th><th>Bom (até)</th><th>Atenção (até)</th><th>Crítico (limite)</th></tr></thead><tbody>'+
    IND.map(([id,n,u])=>{
      const f=faixas.find(x=>x.indicador===id);
      const c=f?[f.ideal_maximo,f.limite_atencao,f.limite_critico_superior]:[null,null,null];
      return '<tr><td>'+n+'</td><td>'+u+'</td>'+c.map(v=>'<td>'+(v==null?'Não configurado':fmt(v,3))+'</td>').join('')+'</tr>';
    }).join('')+'</tbody></table></div><p class="muted">Faixas definidas pelo administrador da plataforma.</p>';
}


/* ---------- Painel de colheita (estilo Power BI) ---------- */
const COR_MAT={ponteiro:'#f59e0b',soqueira:'#ef4444',inteira:'#22c55e',tolete:'#3b82f6',pedaco:'#a855f7',estilhaco:'#14b8a6'};
const MES=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const dData=s=>{const [y,m,d]=String(s).split('-').map(Number);return {mes:MES[m-1],dia:String(d).padStart(2,'0')+'/'+String(m).padStart(2,'0')};};
function tchDe(x){
    const m=new Map(ctx?.tchs||[]);
    return m.get(`${x.talhao_id}|${x.safra_id}`)||null;
}
/* perda % de cada avaliação: pelo TCH do banco (talhão + safra); se não houver, pelo TCH informado na tela */
function pctDe(x,base){
    const v=tchDe(x)||base;
    return v?perdaTotal(x)/v*100:null;
}
function tchBase(){return null;}   // TCH vem somente do banco (talhao_safra)
const pct=(perda,base)=>base?perda/base*100:null;
const fp=(v,d=2)=>v==null||!Number.isFinite(v)?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d})+'%';
const ft=(v,d=2)=>v==null||!Number.isFinite(v)?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});

function dashboard(){
    const e=$('dash');if(!e) return;
    const L=filtrados(), base=tchBase(), n=L.length;
    const temBanco=L.some(x=>tchDe(x));
    if(!n){e.innerHTML='<p class="empty">Nenhuma avaliação para os filtros selecionados.</p>';return;}
    const perdaMed=avg(L.map(perdaTotal));
    const pisoMed=avg(L.map(pisoteioDe));
    const pctMed=avg(L.map(x=>pctDe(x,base)));
    const tchMed=avg(L.map(tchDe).filter(v=>v!=null));
    const mats=KS.map(k=>({k,nome:NOME[k],v:avg(L.map(x=>x[k+'_kg']))||0}));
    const somaMats=mats.reduce((a,m)=>a+m.v,0)||1;
    mats.forEach(m=>m.share=m.v/somaMats*100);

    /* KPIs */
    const kpiCard=(titulo,valor,sub)=>`<div class="kpi-dash"><small>${titulo}</small><strong>${valor}</strong>${sub?`<em>${sub}</em>`:''}</div>`;
    $('dash-kpis').innerHTML=
        kpiCard('Perda média (TCH)',ft(perdaMed)+' t/ha',`${n} avaliações`)+
        kpiCard('Perda %',fp(pctMed),temBanco?`TCH do banco: ${ft(tchMed,1)} t/ha`:'Sem TCH cadastrado para esta safra')+
        kpiCard('Pisoteio médio',fp(pisoMed,1),'ruas pisadas × 10')+
        kpiCard('Estilhaço médio',ft(avg(L.map(x=>x.estilhaco_kg)))+' t/ha','material de maior atenção');

    /* Materiais */
    const maxM=Math.max(...mats.map(m=>m.v),0.0001);
    $('dash-materiais').innerHTML=mats.map(m=>
        `<div class="hbar"><span class="hbar-nome">${m.nome}</span>`+
        `<div class="hbar-track"><i style="width:${(m.v/maxM*100).toFixed(1)}%;background:${COR_MAT[m.k]}"></i></div>`+
        `<b>${ft(m.v)} t/ha</b><small>${fp(m.share,1)}</small></div>`).join('');

    /* Mensal */
    const porMes=new Map();
    L.forEach(x=>{const k=String(x.data_avaliacao).slice(0,7);if(!porMes.has(k)) porMes.set(k,[]);porMes.get(k).push(x);});
    const meses=[...porMes.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([k,a])=>{
        const [y,m]=k.split('-');
        const pc=avg(a.map(x=>pctDe(x,base)));
        return {l:MES[+m-1]+'/'+y.slice(2),v:pc!=null?pc:avg(a.map(perdaTotal)),pc:pc!=null,n:a.length};
    });
    const maxMes=Math.max(...meses.map(x=>x.v||0),0.0001);
    $('dash-mensal-titulo').textContent=L.some(x=>pctDe(x,base)!=null)?'Perda média mensal (%)':'Perda média mensal (t/ha) — cadastre o TCH para ver em %';
    $('dash-mensal').innerHTML='<div class="cols">'+meses.map(x=>
        `<div class="col"><b>${x.pc?fp(x.v,1):ft(x.v)}</b><i style="height:${Math.max(2,(x.v||0)/maxMes*140)}px"></i><small>${x.l}</small></div>`).join('')+'</div>';

    /* Diário: altura = perda TCH do dia, segmentos = participação de cada material */
    const porDia=new Map();
    L.forEach(x=>{const k=x.data_avaliacao;if(!porDia.has(k)) porDia.set(k,[]);porDia.get(k).push(x);});
    const dias=[...porDia.entries()].sort((a,b)=>a[0].localeCompare(b[0])).slice(-5).map(([k,a])=>{   // só os 5 últimos dias com coleta
        const medias=KS.map(m=>avg(a.map(x=>x[m+'_kg']))||0);
        const tot=medias.reduce((s,v)=>s+v,0)||1;
        return {k,total:avg(a.map(perdaTotal)),segs:KS.map((m,i)=>({m,share:medias[i]/tot*100}))};
    });
    const maxDia=Math.max(...dias.map(d=>d.total||0),0.0001);
    $('dash-diario').innerHTML='<div class="cols">'+dias.map(d=>
        `<div class="col" title="${dData(d.k).dia}: ${ft(d.total)} t/ha">`+
        `<b>${ft(d.total)}</b><div class="stack-v" style="height:${Math.max(4,d.total/maxDia*140)}px">`+
        d.segs.filter(s=>s.share>0).map(s=>`<i style="height:${s.share}%;background:${COR_MAT[s.m]}" title="${NOME[s.m]}: ${fp(s.share,1)}">${s.share>=12?fp(s.share,0):''}</i>`).join('')+
        `</div><small>${dData(d.k).dia}</small></div>`).join('')+'</div>'+
        '<div class="legenda">'+KS.map(k=>`<span class="chip" style="background:${COR_MAT[k]}33;color:#fff">${NOME[k]}</span>`).join('')+'</div>';

    /* Colhedoras */
    const porCol=new Map();
    L.forEach(x=>{const k=x.colhedora||'Não informada';if(!porCol.has(k)) porCol.set(k,[]);porCol.get(k).push(x);});
    const cols=[...porCol.entries()].sort((a,b)=>String(a[0]).localeCompare(String(b[0]),'pt-BR',{numeric:true}));
    $('dash-colhedoras').innerHTML=cols.map(([k,a])=>{
        const p=avg(a.map(perdaTotal)), pi=avg(a.map(pisoteioDe));
        const mm=KS.map(m=>({m,v:avg(a.map(x=>x[m+'_kg']))||0}));
        const mx=Math.max(...mm.map(x=>x.v),0.0001);
        return `<div class="frota">`+
            `<div class="frota-head"><span>Colhedora ${esc(k)}</span><em>${a.length} av.</em></div>`+
            `<div class="frota-kpis"><div><small>TCH perda</small><strong>${ft(p)}</strong></div>`+
            `<div><small>Perda %</small><strong>${fp(avg(a.map(x=>pctDe(x,base))))}</strong></div>`+
            `<div><small>Pisoteio</small><strong>${fp(pi,1)}</strong></div></div>`+
            `<div class="frota-mats">`+mm.map(x=>`<div><span>${NOME[x.m]}</span><div class="fm-track"><i style="width:${(x.v/mx*100).toFixed(1)}%;background:${COR_MAT[x.m]}"></i></div><b>${ft(x.v,3)}</b></div>`).join('')+
            `</div></div>`;
    }).join('');
}

/* ---------- Mapa (pontos por faixa ou mapa de calor) ---------- */
function mapa(){
  const e=$('map');if(!e) return;
  if(!window.L){e.textContent='Mapa indisponível sem conexão. Os pontos GPS continuam salvos.';return;}
  const ind=$('mapa-ind')?.value||'estilhaco';
  const modo=$('mapa-modo')?.value||'calor';
  const L2=filtrados();
  if(mapaInstancia){mapaInstancia.remove();mapaInstancia=null;}
  mapaInstancia=L.map(e).setView([-21.1,-49.6],9);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap'}).addTo(mapaInstancia);

  /* talhão de cada avaliação (por id ou por bloco+talhão) */
  const talhaoDe=x=>(ctx.talhoes||[]).find(t=>String(t.id)===String(x.talhao_id))||
    (ctx.talhoes||[]).find(t=>String(t.codigo_bloco).toUpperCase()+'-'+String(t.codigo_talhao).toUpperCase()===String(x.codigo_bloco).toUpperCase()+'-'+String(x.codigo_talhao).toUpperCase())||null;
  const temGps=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v));
  const centro=g=>{if(!g||!g.coordinates) return null; const an=g.type==='MultiPolygon'?g.coordinates[0][0]:g.coordinates[0]; if(!an||!an.length) return null;
    return {lat:an.reduce((s,p)=>s+p[1],0)/an.length,lng:an.reduce((s,p)=>s+p[0],0)/an.length};};

  /* pontos: GPS quando existe; senão, centro do talhão */
  const pontos=[];
  L2.forEach(x=>{
    const t=talhaoDe(x); let lat,lng,origem;
    if(temGps(x.latitude)&&temGps(x.longitude)&&!(Number(x.latitude)===0&&Number(x.longitude)===0)&&Math.abs(Number(x.latitude))<=90&&Math.abs(Number(x.longitude))<=180){lat=Number(x.latitude);lng=Number(x.longitude);origem='GPS';}
    else{const c=t?centro(t.geom):null; if(!c) return; lat=c.lat;lng=c.lng;origem='centro do talhão';}
    pontos.push({x,t,lat,lng,origem,v:valorInd(x,ind)});
  });

  /* polígonos: média do indicador por talhão, classificada pela faixa */
  const porTalhao=new Map();
  pontos.forEach(p=>{ if(!p.t||!Number.isFinite(p.v)) return; const k=String(p.t.id); const a=porTalhao.get(k)||{s:0,n:0}; a.s+=p.v; a.n++; porTalhao.set(k,a); });
  const cor=c=>c==null?'#64748b':FX_COR[c];
  const rotuloClasse=c=>['Crítico','Atenção','Ideal','Atenção','Crítico'][c];
  const comGeom=(ctx.talhoes||[]).filter(t=>t.geom);
  if(comGeom.length){
    L.geoJSON({type:'FeatureCollection',features:comGeom.map(t=>{const a=porTalhao.get(String(t.id)); const m=a?a.s/a.n:null;
      return {type:'Feature',properties:{codigo:String(t.codigo_bloco)+'-'+String(t.codigo_talhao),fazenda:t.nome_fazenda||'',valor:m,c:m==null?null:classe(ind,m)},geometry:t.geom};})},{
      style:f=>({color:'#ffffff',weight:1.5,opacity:.8,fillColor:cor(f.properties.c),fillOpacity:f.properties.c==null?.12:.38}),
      onEachFeature:(f,l)=>{const p=f.properties; l.bindTooltip('<b>'+esc(p.codigo)+'</b> · '+esc(p.fazenda)+'<br>'+(p.valor==null?'Sem avaliação':(NOME[ind]||ind)+': '+fmt(p.valor,ind==='pisoteio'?0:3)+(ind==='pisoteio'?'%':' t/ha')+(p.c==null?'':' — '+rotuloClasse(p.c))),{sticky:true});}
    }).addTo(mapaInstancia);
  }

  /* calor (opcional) */
  if(modo==='calor'&&L.heatLayer&&pontos.length){
    const max=Math.max(...pontos.map(p=>Number.isFinite(p.v)?p.v:0),0);
    L.heatLayer(pontos.map(p=>[p.lat,p.lng,max>0&&Number.isFinite(p.v)?Math.max(.05,p.v/max):.3]),{radius:28,blur:22,maxZoom:15}).addTo(mapaInstancia);
  }
  pontos.forEach(p=>{
    const c=ind==='perda'?null:classe(ind,p.v);
    L.circleMarker([p.lat,p.lng],{radius:6,color:'#ffffff',weight:1.5,fillColor:cor(c),fillOpacity:.95,dashArray:p.origem==='GPS'?null:'3 3'})
      .addTo(mapaInstancia)
      .bindPopup('<b>'+esc(p.x.nome_fazenda||(p.t&&p.t.nome_fazenda)||'')+'</b><br>Bloco: '+esc(p.x.codigo_bloco)+' · Talhão: '+esc(p.x.codigo_talhao)+
        '<br>Data: '+esc(p.x.data_avaliacao)+'<br>Safra: '+esc(nomeSafra(p.x.safra_id))+
        '<br><b>'+(NOME[ind]||ind)+': '+fmt(p.v,ind==='pisoteio'?0:3)+(ind==='pisoteio'?'%':' t/ha')+'</b>'+(c==null?'':' — '+rotuloClasse(c))+
        '<br>Localização: '+p.origem);
  });

  /* indicadores */
  const setT=(id,v)=>{const el=$(id); if(el) el.textContent=v;};
  const comGps=pontos.filter(p=>p.origem==='GPS').length;
  setT('k-avaliacoes',L2.length); setT('k-gps',comGps); setT('k-centro',pontos.length-comGps);
  setT('k-talhoes',porTalhao.size+' de '+comGeom.length);
  const info=$('mapa-info'); if(info) info.textContent=pontos.length+' avaliação(ões) no mapa · indicador: '+(NOME[ind]||ind);

  const b=[...pontos.map(p=>[p.lat,p.lng])];
  if(b.length) mapaInstancia.fitBounds(b,{padding:[25,25],maxZoom:16});
  setTimeout(()=>{if(mapaInstancia) mapaInstancia.invalidateSize();},100);
}

/* ---------- API pública e boot ---------- */
window.ColheitaAI={sincronizar,carregar,csv,carregarFaixas};

document.addEventListener('DOMContentLoaded',()=>{
  init().catch(err=>{console.error(err);status(err.message||String(err),'error');});
});
})();
