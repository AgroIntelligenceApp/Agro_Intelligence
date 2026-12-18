(function(){
'use strict';

const SB_URL='https://keiydgyountsuzjybsng.supabase.co';
const SB_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtlaXlkZ3lvdW50c3V6anlic25nIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI1ODY1MTksImV4cCI6MjA5ODE2MjUxOX0.Cd3TqUBZsNWV00AZGkrElJVmNlWPccDgtl-n95BVwjg';

const DB='agro_colheita_offline', STORE='dados';

// Materiais medidos em t/ha (amostra fixa de 10 m²) e pisoteio em %
const IND=[
  ['ponteiro','Ponteiro','t/ha'],
  ['soqueira','Soqueira','t/ha'],
  ['inteira','Inteira','t/ha'],
  ['tolete','Tolete','t/ha'],
  ['pedaco','Pedaço','t/ha'],
  ['estilhaco','Estilhaço','t/ha'],
  ['pisoteio','Pisoteio','%']
];

let sb=null, ctx=null, registros=[], faixas=[];
let mapaInstancia=null;

const $=id=>document.getElementById(id);
const num=v=>v===''||v==null?null:Number(v);

const fmt=(v,d=2)=>
  v==null||!Number.isFinite(Number(v))
    ?'—'
    :Number(v).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[c]));

function status(m,t=''){
  const e=$('status');
  if(e){ e.textContent=m; e.className='status '+t; }
}

/* ---------- IndexedDB (fila offline) ---------- */

function db(){
  return new Promise((ok,no)=>{
    const r=indexedDB.open(DB,1);
    r.onupgradeneeded=()=>{
      if(!r.result.objectStoreNames.contains(STORE)){
        r.result.createObjectStore(STORE,{keyPath:'key'});
      }
    };
    r.onsuccess=()=>ok(r.result);
    r.onerror=()=>no(r.error);
  });
}
async function put(k,v){
  const d=await db();
  return new Promise((ok,no)=>{
    const r=d.transaction(STORE,'readwrite').objectStore(STORE).put({key:k,value:v});
    r.onsuccess=()=>ok();
    r.onerror=()=>no(r.error);
  });
}
async function all(){
  const d=await db();
  return new Promise((ok,no)=>{
    const r=d.transaction(STORE).objectStore(STORE).getAll();
    r.onsuccess=()=>ok(r.result.map(x=>x.value));
    r.onerror=()=>no(r.error);
  });
}
async function get(k){
  const d=await db();
  return new Promise((ok,no)=>{
    const r=d.transaction(STORE).objectStore(STORE).get(k);
    r.onsuccess=()=>ok(r.result?.value??null);
    r.onerror=()=>no(r.error);
  });
}

/* ---------- Identificação do cliente ---------- */

async function identificar(session){
  const whatsapp=(session.user.email||'').replace(/@app\.ndvi$/i,'').trim();
  if(!whatsapp) throw Error('Não foi possível identificar o WhatsApp do usuário.');

  const {data:u,error:eu}=await sb.from('usuarios')
    .select('cliente_id,nome').eq('whatsapp',whatsapp).maybeSingle();
  if(eu) throw eu;

  let clienteId=u?.cliente_id;
  let nome=u?.nome||'Cliente';

  if(!clienteId){
    const {data:cd,error:ec}=await sb.from('clientes')
      .select('id,nome').eq('whatsapp',whatsapp).maybeSingle();
    if(ec) throw ec;
    if(cd){ clienteId=cd.id; nome=cd.nome||nome; }
  }
  if(!clienteId) throw Error('Cliente não identificado. Verifique o vínculo do WhatsApp.');

  const {data:c,error:ep}=await sb.from('clientes')
    .select('id,nome,mod_colheita').eq('id',clienteId).single();
  if(ep) throw ep;

  if(c.mod_colheita!==true){
    throw Error('Módulo Qualidade Colheita não habilitado para este cliente.');
  }

  return { cliente_id:c.id, nome:c.nome||nome, user_id:session.user.id };
}

/* ---------- Inicialização ---------- */

async function init(){
  const cached=await get('contexto');

  if(!window.supabase) throw Error('Biblioteca Supabase não carregada.');

  sb=window.supabase.createClient(SB_URL,SB_KEY,{
    auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}
  });

  const {data:{session},error}=await sb.auth.getSession();
  if(error) throw error;

  if(session && navigator.onLine){
    ctx=await identificar(session);

    const {data,error:et}=await sb.from('talhoes')
      .select('id,codigo_talhao,codigo_bloco,nome_fazenda')
      .eq('cliente_id',ctx.cliente_id)
      .order('nome_fazenda').order('codigo_bloco').order('codigo_talhao');
    if(et) throw et;

    ctx.talhoes=data||[];
    await put('contexto',ctx);

  }else if(cached){
    ctx=cached;
  }else{
    if(navigator.onLine) location.href='../../index.html';
    throw Error('Conecte-se e faça login antes da primeira coleta offline.');
  }

  if($('cliente-nome')) $('cliente-nome').textContent=ctx.nome||'';

  if('serviceWorker' in navigator){
    navigator.serviceWorker.register('./sw.js').catch(()=>{});
  }

  if($('talhao_id')) preencherTalhoes();

  if($('form-colheita')) $('form-colheita').addEventListener('submit',salvar);

  await carregar();

  if(navigator.onLine){
    sincronizar().then(carregar).catch(e=>status('Sincronização pendente: '+e.message,'warn'));
  }

  window.addEventListener('online',async()=>{
    try{
      await sincronizar();
      await carregar();
      status('Dados sincronizados.','ok');
    }catch(e){
      status('Falha na sincronização: '+e.message,'warn');
    }
  });
}

function preencherTalhoes(){
  const s=$('talhao_id');
  if(!s) return;
  s.innerHTML='<option value="">Selecione o talhão</option>'+
    (ctx.talhoes||[]).map(t=>
      '<option value="'+esc(t.id)+'">'+
      esc([t.nome_fazenda,t.codigo_bloco,t.codigo_talhao].filter(Boolean).join(' / '))+
      '</option>'
    ).join('');
}

/* ---------- GPS ---------- */

function gps(){
  return new Promise((ok,no)=>{
    if(!navigator.geolocation) return no(Error('GPS não disponível.'));
    navigator.geolocation.getCurrentPosition(
      p=>ok({latitude:p.coords.latitude,longitude:p.coords.longitude}),
      e=>no(Error(e.code===1?'Permita o acesso à localização.':'Não foi possível obter GPS.')),
      {enableHighAccuracy:true,timeout:25000,maximumAge:0}
    );
  });
}

/* ---------- Lançamento ---------- */

async function salvar(ev){
  ev.preventDefault();

  const f=ev.currentTarget;
  const fd=new FormData(f);
  const t=(ctx.talhoes||[]).find(x=>x.id===fd.get('talhao_id'));
  if(!t) return status('Selecione o talhão.','error');

  const ruas=Number(fd.get('ruas_pisadas'));
  if(!Number.isInteger(ruas)||ruas<0||ruas>10){
    return status('Informe de 0 a 10 ruas pisadas.','error');
  }

  const pesos={};
  for(const k of ['ponteiro','soqueira','inteira','tolete','pedaco','estilhaco']){
    const v=num(fd.get(k+'_kg'));
    if(v===null||!Number.isFinite(v)||v<0) return status('Informe um peso válido para '+k+'.','error');
    pesos[k+'_kg']=v;
  }

  const b=f.querySelector('[type=submit]');
  b.disabled=true;

  try{
    status('Obtendo coordenadas GPS…');
    const p=await gps();

    const x={
      local_id:crypto.randomUUID(),
      cliente_id:ctx.cliente_id,
      talhao_id:t.id,
      nome_fazenda:t.nome_fazenda||'',
      codigo_bloco:t.codigo_bloco||'',
      codigo_talhao:t.codigo_talhao||'',
      data_avaliacao:fd.get('data_avaliacao'),
      area_amostrada_m2:10,
      ...pesos,
      ruas_avaliadas:10,
      ruas_pisadas:ruas,
      latitude:p.latitude,
      longitude:p.longitude,
      criado_por:ctx.user_id||null,
      __pending:true
    };

    await put('av:'+x.local_id,x);
    f.reset();
    $('data_avaliacao').value=new Date().toISOString().slice(0,10);

    status(
      navigator.onLine
        ?'Avaliação salva. Sincronizando…'
        :'Avaliação salva offline; será enviada quando houver internet.',
      'ok'
    );

    await sincronizar();
    await carregar();

  }catch(e){
    status('Registro local preservado, se já salvo. '+(e.message||e),'warn');
  }finally{
    b.disabled=false;
    await pendentes();
  }
}

async function pendentes(){
  const e=$('sync-count');
  if(e){
    e.textContent=(await all()).filter(
      x=>x?.local_id && x.cliente_id===ctx?.cliente_id && x.__pending
    ).length+' pendente(s)';
  }
}

async function sincronizar(){
  if(!sb||!navigator.onLine||!ctx) return;

  const a=(await all()).filter(x=>x?.local_id && x.__pending && x.cliente_id===ctx.cliente_id);

  for(const x of a){
    const p={...x};
    delete p.__pending;
    const {error}=await sb.from('avaliacoes_colheita').upsert(p,{onConflict:'local_id'});
    if(error) throw error;
    x.__pending=false;
    await put('av:'+x.local_id,x);
  }
  await pendentes();
}

async function carregar(){
  const local=(await all()).filter(x=>x?.local_id && x.cliente_id===ctx?.cliente_id);
  registros=local;

  if(navigator.onLine && sb){
    let rem=[];
    for(let i=0;;i+=1000){
      const {data,error}=await sb.from('avaliacoes_colheita')
        .select('*').eq('cliente_id',ctx.cliente_id)
        .order('data_avaliacao',{ascending:false})
        .range(i,i+999);
      if(error){ status('Exibindo registros locais. '+error.message,'warn'); break; }
      rem=rem.concat(data||[]);
      if(!data||data.length<1000) break;
    }

    const m=new Map(rem.map(x=>[x.local_id,x]));
    local.forEach(x=>{ if(x.__pending||!m.has(x.local_id)) m.set(x.local_id,x); });
    registros=[...m.values()];
  }

  await pendentes();
  render();
}

/* ---------- Visualizações ---------- */

const KS=['ponteiro','soqueira','inteira','tolete','pedaco','estilhaco'];
const pisoteioDe=x=>x.pisoteio_percentual??Number(x.ruas_pisadas)*10;

function avg(a){
  const v=a.filter(x=>Number.isFinite(Number(x)));
  return v.length ? v.reduce((s,n)=>s+Number(n),0)/v.length : null;
}
function kpi(a,b){ return '<div class="kpi"><span>'+a+'</span><strong>'+b+'</strong></div>'; }

function render(){
  const page=document.body.dataset.page;
  if(page==='lancamentos') ultimos();
  if(page==='resumo') resumo();
  if(page==='relatorios') relatorio();
  if(page==='mapa') mapa();
}

function ultimos(){
  const e=$('ultimos');
  if(!e) return;
  const a=[...registros]
    .sort((x,y)=>String(y.data_avaliacao).localeCompare(String(x.data_avaliacao)))
    .slice(0,8);
  e.innerHTML=a.length
    ? a.map(x=>
        '<tr>'+
        '<td>'+esc(x.data_avaliacao)+'</td>'+
        '<td>'+esc(x.nome_fazenda)+'</td>'+
        '<td>'+esc((x.codigo_bloco||'')+' / '+(x.codigo_talhao||''))+'</td>'+
        '<td>'+fmt(x.estilhaco_kg,3)+'</td>'+
        '<td>'+fmt(pisoteioDe(x),0)+'%</td>'+
        '<td>'+(x.__pending?'Pendente':'Sincronizado')+'</td>'+
        '</tr>'
      ).join('')
    : '<tr><td colspan="6" class="empty">Nenhuma avaliação registrada.</td></tr>';
}

function grupos(){
  const m=new Map();
  registros.forEach(x=>{
    const k=[x.nome_fazenda,x.codigo_bloco,x.codigo_talhao].join(' | ');
    if(!m.has(k)) m.set(k,[]);
    m.get(k).push(x);
  });
  return [...m.entries()].sort((a,b)=>a[0].localeCompare(b[0],'pt-BR'));
}

function resumo(){
  const e=$('painel-resumo');
  if(!e) return;

  e.innerHTML=
    '<div class="kpis">'+
      kpi('Avaliações',registros.length)+
      kpi('Fazendas',new Set(registros.map(x=>x.nome_fazenda)).size)+
      kpi('Estilhaço médio',fmt(avg(registros.map(x=>x.estilhaco_kg)))+' t/ha')+
      kpi('Pisoteio médio',fmt(avg(registros.map(pisoteioDe)),1)+'%')+
    '</div>'+
    '<div class="table-wrap"><table><thead><tr>'+
      '<th>Fazenda / Bloco / Talhão</th><th>Avaliações</th>'+
      KS.map(k=>'<th>'+k+'</th>').join('')+
      '<th>Pisoteio</th>'+
    '</tr></thead><tbody>'+
      grupos().map(([g,a])=>
        '<tr>'+
        '<td>'+esc(g)+'</td>'+
        '<td>'+a.length+'</td>'+
        KS.map(k=>'<td>'+fmt(avg(a.map(x=>x[k+'_kg'])))+'</td>').join('')+
        '<td>'+fmt(avg(a.map(pisoteioDe)),1)+'%</td>'+
        '</tr>'
      ).join('')+
    '</tbody></table></div>';
}

function chart(id,items,suffix=''){
  const e=$(id);
  if(!e) return;
  const max=Math.max(1,...items.map(x=>Number(x.v)||0));
  e.innerHTML='<div class="chart">'+
    items.map(x=>
      '<div class="chart-col">'+
        '<b>'+fmt(x.v,1)+suffix+'</b>'+
        '<i style="height:'+Math.max(2,(Number(x.v)||0)/max*135)+'px"></i>'+
        '<small>'+esc(x.l)+'</small>'+
      '</div>'
    ).join('')+
  '</div>';
}

function relatorio(){
  const e=$('painel-relatorios');
  if(!e) return;

  e.innerHTML=
    '<div class="kpis">'+
      kpi('Avaliações',registros.length)+
      kpi('Estilhaço médio',fmt(avg(registros.map(x=>x.estilhaco_kg)))+' t/ha')+
      kpi('Pisoteio médio',fmt(avg(registros.map(pisoteioDe)),1)+'%')+
      kpi('Peso médio total',fmt(avg(registros.map(x=>KS.reduce((s,k)=>s+Number(x[k+'_kg']||0),0))))+' t/ha')+
    '</div>'+
    '<div class="chart-grid">'+
      '<div class="chart-card"><h3>Média dos materiais (t/ha)</h3><div id="grafico-materiais"></div></div>'+
      '<div class="chart-card"><h3>Pisoteio por avaliação (%)</h3><div id="grafico-pisoteio"></div></div>'+
    '</div>'+
    '<div class="actions no-print">'+
      '<button class="btn" id="csv">Baixar detalhamento CSV</button>'+
      '<button class="btn secondary" onclick="window.print()">Imprimir / PDF</button>'+
    '</div>'+
    '<div class="table-wrap" style="margin-top:16px"><table><thead><tr>'+
      '<th>Data</th><th>Fazenda</th><th>Bloco</th><th>Talhão</th>'+
      KS.map(k=>'<th>'+k+'</th>').join('')+
      '<th>Ruas pisadas</th><th>Pisoteio</th>'+
    '</tr></thead><tbody>'+
      registros.map(x=>
        '<tr>'+
        '<td>'+esc(x.data_avaliacao)+'</td>'+
        '<td>'+esc(x.nome_fazenda)+'</td>'+
        '<td>'+esc(x.codigo_bloco)+'</td>'+
        '<td>'+esc(x.codigo_talhao)+'</td>'+
        KS.map(k=>'<td>'+fmt(x[k+'_kg'],3)+'</td>').join('')+
        '<td>'+x.ruas_pisadas+'/10</td>'+
        '<td>'+fmt(pisoteioDe(x),0)+'%</td>'+
        '</tr>'
      ).join('')+
    '</tbody></table></div>';

  chart('grafico-materiais', KS.map(k=>({l:k,v:avg(registros.map(x=>x[k+'_kg']))||0})));
  chart('grafico-pisoteio',
    registros.slice(0,10).reverse().map((x,i)=>({l:String(i+1),v:Number(pisoteioDe(x))||0})),
    '%'
  );

  $('csv').onclick=csv;
}

function csv(){
  const ks=['data_avaliacao','nome_fazenda','codigo_bloco','codigo_talhao',
    'ponteiro_kg','soqueira_kg','inteira_kg','tolete_kg','pedaco_kg','estilhaco_kg',
    'ruas_pisadas','latitude','longitude'];
  const rows=[
    ks.join(';'),
    ...registros.map(x=>ks.map(k=>String(x[k]??'').replace(/;/g,',')).join(';'))
  ];
  const b=new Blob(['\ufeff'+rows.join('\n')],{type:'text/csv;charset=utf-8'});
  const u=URL.createObjectURL(b);
  const a=document.createElement('a');
  a.href=u; a.download='relatorio_colheita.csv'; a.click();
  URL.revokeObjectURL(u);
}

/* ---------- Faixas (somente leitura para o cliente) ---------- */

async function carregarFaixas(){
  const e=$('faixas-lista');
  if(!e) return;

  if(navigator.onLine && sb){
    const {data,error}=await sb.from('qualidade_faixas')
      .select('indicador,unidade,limite_critico_inferior,ideal_minimo,ideal_maximo,limite_critico_superior,ativo')
      .eq('cliente_id',ctx.cliente_id).eq('modulo','colheita').eq('ativo',true);
    if(error){ status('Erro ao carregar parâmetros: '+error.message,'warn'); return; }
    faixas=data||[];
  }

  e.innerHTML=
    '<div class="table-wrap"><table><thead><tr>'+
      '<th>Indicador</th><th>Unidade</th><th>Crítico inferior</th>'+
      '<th>Ideal mín.</th><th>Ideal máx.</th><th>Crítico superior</th>'+
    '</tr></thead><tbody>'+
      IND.map(([id,n,u])=>{
        const f=faixas.find(x=>x.indicador===id);
        const c=f
          ?[f.limite_critico_inferior,f.ideal_minimo,f.ideal_maximo,f.limite_critico_superior]
          :[null,null,null,null];
        return '<tr><td>'+n+'</td><td>'+u+'</td>'+
          c.map(v=>'<td>'+(v==null?'Não configurado':fmt(v,3))+'</td>').join('')+
        '</tr>';
      }).join('')+
    '</tbody></table></div>'+
    '<p class="muted">Faixas definidas pelo administrador da plataforma.</p>';
}

/* ---------- Mapa ---------- */

function mapa(){
  const e=$('map');
  if(!e) return;

  if(!window.L){
    e.textContent='Mapa indisponível sem conexão. Os pontos GPS continuam salvos.';
    return;
  }

  if(mapaInstancia){ mapaInstancia.remove(); mapaInstancia=null; }

  mapaInstancia=L.map(e).setView([-21.1,-49.6],9);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap'})
    .addTo(mapaInstancia);

  const pts=[];
  registros.forEach(x=>{
    const lat=Number(x.latitude), lng=Number(x.longitude);
    if(Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=-90&&lat<=90&&lng>=-180&&lng<=180){
      L.circleMarker([lat,lng],{radius:8,color:'#86efac',fillColor:'#22c55e',fillOpacity:.8,weight:2})
        .addTo(mapaInstancia)
        .bindPopup(
          '<b>'+esc(x.nome_fazenda)+'</b><br>'+
          'Bloco: '+esc(x.codigo_bloco)+'<br>'+
          'Talhão: '+esc(x.codigo_talhao)+'<br>'+
          'Estilhaço: '+fmt(x.estilhaco_kg)+' t/ha<br>'+
          'Pisoteio: '+fmt(pisoteioDe(x),0)+'%'
        );
      pts.push([lat,lng]);
    }
  });

  if(pts.length) mapaInstancia.fitBounds(pts,{padding:[25,25]});
  setTimeout(()=>{ if(mapaInstancia) mapaInstancia.invalidateSize(); },100);
}

/* ---------- API pública e boot ---------- */

window.ColheitaAI={ sincronizar, carregar, csv, carregarFaixas };

document.addEventListener('DOMContentLoaded',()=>{
  init().catch(e=>{
    console.error(e);
    status(e.message||String(e),'error');
  });
});

})();
