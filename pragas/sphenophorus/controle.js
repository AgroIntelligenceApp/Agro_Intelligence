/* Sphenophorus — regras compartilhadas: aptidão ao monitoramento, controle e relatórios.
   Apto = talhão com data de último corte já ocorrida (dias >= 0). Faixas: 0–30, 31–60 e mais de 60 dias.
   Ataque = tocos atacados / tocos avaliados (ponderado na média). */
(function(){
'use strict';
const SP={};

SP.FAIXAS=[{id:0,min:0,max:30,label:'0 a 30 dias'},{id:1,min:31,max:60,label:'31 a 60 dias'},{id:2,min:61,max:9999,label:'Mais de 60 dias'}];

/* Dias entre a data de corte e a data de referência (ambas ISO yyyy-mm-dd). Negativo = corte ainda não ocorreu. */
SP.diasDesdeCorte=function(corteISO,hojeISO){
    if(!corteISO) return null;
    const a=Date.parse(String(corteISO).slice(0,10)+'T00:00:00Z'), b=Date.parse(String(hojeISO).slice(0,10)+'T00:00:00Z');
    if(isNaN(a)||isNaN(b)) return null;
    return Math.round((b-a)/86400000);
};
SP.faixaDe=function(dias){
    if(dias===null||dias===undefined||dias<0) return null;
    return SP.FAIXAS.find(f=>dias>=f.min&&dias<=f.max)||null;
};

/* Talhões aptos ao monitoramento, com dias e faixa. Ordenados do mais antigo ao mais recente. */
SP.talhoesAptos=function(talhoes,hojeISO){
    return talhoes.map(t=>{
        const dias=SP.diasDesdeCorte(t.data_ultimo_corte,hojeISO);
        const faixa=SP.faixaDe(dias);
        return {...t,dias,faixa};
    }).filter(t=>t.faixa!==null).sort((a,b)=>b.dias-a.dias);
};

SP.pctAtaque=function(s){
    if(s.pct_tocos_atacados!=null&&Number.isFinite(Number(s.pct_tocos_atacados))) return Number(s.pct_tocos_atacados);
    const t=Number(s.tocos_total), a=Number(s.tocos_atacados);
    return t>0&&Number.isFinite(a)?a/t*100:null;
};

/* Média ponderada: soma dos atacados / soma dos avaliados. Amostras sem contagem usam a média simples. */
SP.agregar=function(lista){
    const comTotal=lista.filter(s=>Number(s.tocos_total)>0&&Number.isFinite(Number(s.tocos_atacados)));
    const tot=comTotal.reduce((a,s)=>a+Number(s.tocos_total),0), ata=comTotal.reduce((a,s)=>a+Number(s.tocos_atacados),0);
    const sem=lista.filter(s=>!comTotal.includes(s)&&SP.pctAtaque(s)!==null).map(SP.pctAtaque);
    let pct=null;
    if(tot>0) pct=ata/tot*100; else if(sem.length) pct=sem.reduce((a,b)=>a+b,0)/sem.length;
    return {n:lista.length,tocos_total:tot,tocos_atacados:ata,pct};
};

/* Ranking do maior para o menor índice */
SP.ranking=function(lista,chaveDe){
    const m=new Map();
    lista.forEach(s=>{const k=chaveDe(s);if(k===null||k===undefined||k==='') return;if(!m.has(k)) m.set(k,[]);m.get(k).push(s);});
    return [...m.entries()].map(([k,a])=>({chave:k,...SP.agregar(a)})).sort((a,b)=>(b.pct??-1)-(a.pct??-1));
};

/* Área monitorada: talhões aptos que já têm amostragem na referência */
SP.areaMonitorada=function(aptos,amostras){
    const feitos=new Set(amostras.map(s=>s.talhao_id));
    const total=aptos.reduce((a,t)=>a+(Number(t.area_hectares)||0),0);
    const feito=aptos.filter(t=>feitos.has(t.id)).reduce((a,t)=>a+(Number(t.area_hectares)||0),0);
    return {total_ha:total,feito_ha:feito,falta_ha:Math.max(0,total-feito),pct:total>0?feito/total*100:0,
        talhoes_total:aptos.length,talhoes_feitos:aptos.filter(t=>feitos.has(t.id)).length};
};

SP.rotuloCorte=n=>n===0||n===null||n===undefined?'Plantio':`${n}º corte`;

/* Lista de campo em CSV (separador ;, UTF-8 com BOM, vírgula decimal) */
SP.csvCampo=function(aptos,ultimaAmostra){
    const cel=v=>{if(v==null) return ''; let s=typeof v==='number'?String(v).replace('.',','):String(v);
        return /[;"\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const cab=['Fazenda','Bloco','Talhão','Área (ha)','Variedade','Estágio de corte','Último corte','Dias após corte','Faixa','Última amostragem','Monitorado'];
    const linhas=aptos.map(t=>{
        const u=ultimaAmostra.get(t.id)||null;
        return [t.nome_fazenda||'',t.codigo_bloco||'',t.codigo_talhao||'',
            t.area_hectares==null?'':Number(t.area_hectares).toFixed(2).replace('.',','),
            t.variedade||'',SP.rotuloCorte(t.numero_corte),
            String(t.data_ultimo_corte||'').slice(0,10),t.dias,t.faixa?t.faixa.label:'',
            u?String(u).slice(0,10):'',u?'Sim':'Não'].map(cel).join(';');
    });
    return '\ufeff'+[cab.join(';'),...linhas].join('\r\n');
};


/* Centro do talhão (média dos vértices do anel externo) */
SP.centroide=function(geom){
    if(!geom) return null;
    const anel=geom.type==='MultiPolygon'?geom.coordinates[0][0]:geom.coordinates[0];
    if(!anel||!anel.length) return null;
    return {lat:anel.reduce((s,p)=>s+p[1],0)/anel.length,lng:anel.reduce((s,p)=>s+p[0],0)/anel.length};
};
/* Pontos do mapa de calor: amostra com GPS usa o GPS; sem GPS usa o centro do talhão.
   Valor = % de tocos atacados agregado por ponto. */
SP.pontosMapa=function(lista,talhaoPorId){
    const porLocal=new Map();
    lista.forEach(s=>{
        let p=null;
        if(s.latitude!=null&&s.longitude!=null) p={lat:Number(s.latitude),lng:Number(s.longitude),chave:'gps:'+s.latitude+','+s.longitude};
        else{const t=talhaoPorId.get(s.talhao_id); const c=t?SP.centroide(t.geom):null; if(c) p={...c,chave:'talhao:'+s.talhao_id};}
        if(!p) return;
        if(!porLocal.has(p.chave)) porLocal.set(p.chave,{lat:p.lat,lng:p.lng,lista:[]});
        porLocal.get(p.chave).lista.push(s);
    });
    return [...porLocal.values()].map(v=>({lat:v.lat,lng:v.lng,valor:SP.agregar(v.lista).pct??0,n:v.lista.length}));
};

if(typeof module!=='undefined'&&module.exports) module.exports=SP; else window.SP=SP;
})();
