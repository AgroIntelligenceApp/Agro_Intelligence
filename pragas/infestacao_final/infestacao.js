/* Infestação Final (broca) — regras compartilhadas: lançamento, relatório e importação.
   % canas brocadas = canas brocadas / total de canas; % entrenos brocados = entrenos brocados / total de entrenos.
   Médias de safra são ponderadas (somatório de brocados / somatório de totais). */
(function(){
'use strict';
const IF={};

IF.pctCanas=(b,t)=>t>0?b/t*100:null;
IF.pctEntrenos=(b,t)=>t>0?b/t*100:null;

/* Média ponderada sobre um conjunto de amostras */
IF.agregar=function(lista){
    const s=lista.reduce((a,x)=>({tc:a.tc+x.total_canas,cb:a.cb+x.canas_brocadas,te:a.te+x.total_entrenos,eb:a.eb+x.entrenos_brocados}),{tc:0,cb:0,te:0,eb:0});
    return {n:lista.length,...s,pct_canas:IF.pctCanas(s.cb,s.tc),pct_entrenos:IF.pctEntrenos(s.eb,s.te)};
};

IF.porMes=function(lista){
    const m=new Map();
    lista.forEach(x=>{const k=String(x.data_amostragem).slice(0,7);if(!m.has(k)) m.set(k,[]);m.get(k).push(x);});
    return [...m.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([k,a])=>({mes:k,...IF.agregar(a)}));
};

/* Agrupa por uma chave e ordena do maior para o menor índice (% entrenos brocados) */
IF.rankingPor=function(lista,chaveDe){
    const m=new Map();
    lista.forEach(x=>{const k=chaveDe(x);if(k===null||k===undefined||k==='') return;if(!m.has(k)) m.set(k,[]);m.get(k).push(x);});
    return [...m.entries()].map(([k,a])=>({chave:k,...IF.agregar(a)})).sort((a,b)=>(b.pct_entrenos??-1)-(a.pct_entrenos??-1));
};

IF.rotuloCorte=n=>n===0||n===null||n===undefined?'Plantio':`${n}º corte`;

/* Área realizada: soma da área dos talhões que já têm pelo menos uma amostra na safra */
IF.areaRealizada=function(talhoes,lista){
    const feitos=new Set(lista.map(x=>x.talhao_id));
    const total=talhoes.reduce((a,t)=>a+(Number(t.area_hectares)||0),0);
    const feito=talhoes.filter(t=>feitos.has(t.id)).reduce((a,t)=>a+(Number(t.area_hectares)||0),0);
    return {total_ha:total,feito_ha:feito,falta_ha:Math.max(0,total-feito),pct:total>0?feito/total*100:0,talhoes_feitos:feitos.size,talhoes_total:talhoes.length};
};

/* Centro de um polígono GeoJSON (média dos vértices do anel externo) */
IF.centroide=function(geom){
    if(!geom) return null;
    const anel=geom.type==='MultiPolygon'?geom.coordinates[0][0]:geom.coordinates[0];
    if(!anel||!anel.length) return null;
    const lon=anel.reduce((s,p)=>s+p[0],0)/anel.length, lat=anel.reduce((s,p)=>s+p[1],0)/anel.length;
    return {lat,lng:lon};
};

/* Pontos para o mapa de calor: amostras com GPS usam o GPS; as demais usam o centro do talhão.
   Intensidade = % entrenos brocados (agregado por ponto). */
IF.pontosMapa=function(lista,talhaoPorId){
    const porLocal=new Map();
    lista.forEach(x=>{
        const t=talhaoPorId.get(x.talhao_id);
        let p=null;
        if(x.latitude!=null&&x.longitude!=null) p={lat:Number(x.latitude),lng:Number(x.longitude),chave:'gps:'+x.latitude+','+x.longitude};
        else if(t){const c=IF.centroide(t.geom); if(c) p={...c,chave:'talhao:'+x.talhao_id};}
        if(!p) return;
        if(!porLocal.has(p.chave)) porLocal.set(p.chave,{lat:p.lat,lng:p.lng,lista:[]});
        porLocal.get(p.chave).lista.push(x);
    });
    return [...porLocal.values()].map(v=>{const a=IF.agregar(v.lista);return {lat:v.lat,lng:v.lng,valor:a.pct_entrenos??0,n:a.n};});
};

/* ---------- Importação da planilha ---------- */
IF.COLUNAS={data:['DATAAMOSTRA','DATA'],bloco:['BLOCO'],talhao:['TALHAO'],total_canas:['TOTALCANAS'],
    canas_brocadas:['CANASBROCADAS'],total_entrenos:['TOTALENTRENOS'],entrenos_brocados:['ENTRENOSBROCADOS']};
IF.normalizar=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
IF.mapearCabecalho=function(cabecalhos){
    const norm=cabecalhos.map(IF.normalizar), mapa={};
    for(const [c,al] of Object.entries(IF.COLUNAS)){const i=norm.findIndex(h=>al.includes(h)); if(i>=0) mapa[c]=i;}
    const faltando=Object.keys(IF.COLUNAS).filter(c=>mapa[c]===undefined);
    return {mapa,faltando};
};
IF.dataISO=function(v){
    if(Object.prototype.toString.call(v)==='[object Date]'&&!isNaN(v)) return `${v.getFullYear()}-${String(v.getMonth()+1).padStart(2,'0')}-${String(v.getDate()).padStart(2,'0')}`;
    if(typeof v==='number'&&v>20000&&v<80000) return new Date(Date.UTC(1899,11,30)+Math.round(v)*86400000).toISOString().slice(0,10);
    const s=String(v??'').trim(); let m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if(m) return IF.validarIso(`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`);
    m=s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m?IF.validarIso(m[0]):null;
};
IF.validarIso=iso=>{const d=new Date(iso+'T00:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===iso?iso:null;};
IF.inteiro=function(v){
    if(v===null||v===undefined||String(v).trim()==='') return null;
    const n=typeof v==='number'?v:Number(String(v).trim().replace(',','.'));
    return Number.isInteger(n)?n:NaN;
};
IF.codigo=v=>{if(v===null||v===undefined) return ''; if(typeof v==='number') return String(Math.round(v)); return String(v).trim().replace(/\s+/g,'');};

/* linhas: matriz sem cabeçalho. talhoes: Map 'BLOCO-TALHAO' -> talhão. Retorna linhas classificadas. */
IF.analisarPlanilha=function(linhas,mapa,talhoes){
    return linhas.map((r,i)=>{
        if(!r||r.every(v=>v===null||v===undefined||String(v).trim()==='')) return null;
        const g=c=>mapa[c]===undefined?null:r[mapa[c]];
        const erros=[];
        const data=IF.dataISO(g('data')); if(!data) erros.push('Data inválida');
        const bloco=IF.codigo(g('bloco')), talhao=IF.codigo(g('talhao'));
        if(!bloco||!talhao) erros.push('Bloco ou talhão em branco');
        const chave=`${bloco.toUpperCase()}-${talhao.toUpperCase()}`;
        const tal=bloco&&talhao?talhoes.get(chave):null;
        if(bloco&&talhao&&!tal) erros.push(`Talhão ${bloco}-${talhao} não cadastrado`);
        const n={};
        ['total_canas','canas_brocadas','total_entrenos','entrenos_brocados'].forEach(k=>{
            const v=IF.inteiro(g(k)); if(v===null||Number.isNaN(v)||v<0) erros.push(`${k.replace(/_/g,' ')} inválido`); n[k]=v;
        });
        if(!erros.length){
            if(n.total_canas<=0) erros.push('Total de canas deve ser maior que zero');
            if(n.canas_brocadas>n.total_canas) erros.push('Canas brocadas maior que o total');
            if(n.entrenos_brocados>n.total_entrenos) erros.push('Entrenos brocados maior que o total');
        }
        return {linha:i+2,situacao:erros.length?'erro':'ok',erros,data,bloco,talhao,talhao_id:tal?tal.id:null,...n};
    }).filter(Boolean);
};
/* Identificador estável por conteúdo: reimportar a mesma planilha não duplica */
IF.identificar=async function(linhas,clienteId,safraId){
    const vistos=new Map();
    for(const l of linhas){
        const base=[clienteId,safraId,l.data,l.bloco,l.talhao,l.total_canas,l.canas_brocadas,l.total_entrenos,l.entrenos_brocados].join('|');
        const k=(vistos.get(base)||0)+1; vistos.set(base,k);
        const h=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(base+'#'+k)))].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,32);
        l.local_id=`${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20,32)}`;
    }
    return linhas;
};
IF.payload=l=>({local_id:l.local_id,codigo_bloco:l.bloco,codigo_talhao:l.talhao,data_amostragem:l.data,
    total_canas:l.total_canas,canas_brocadas:l.canas_brocadas,total_entrenos:l.total_entrenos,entrenos_brocados:l.entrenos_brocados});

if(typeof module!=='undefined'&&module.exports) module.exports=IF; else window.IF=IF;
})();
