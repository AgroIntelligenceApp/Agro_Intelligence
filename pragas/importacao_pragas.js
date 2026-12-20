/* Importação de planilhas de pragas (Sphenophorus e Cigarrinha) — leitura, validação e identificação.
   Cada praga tem seu modelo de colunas. Linhas com erro não são gravadas. */
(function(){
'use strict';
const IP={};

IP.normalizar=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');

IP.MODELOS={
    sphenophorus:{
        nome:'Sphenophorus',
        colunas:{data:['DATA'],bloco:['BLOCO'],talhao:['TALHAO'],total:['TOTALTOCO'],atacados:['TOCOATACADO'],larva:['LARVA'],pupa:['PUPA'],adulto:['ADULTO'],obs:['OBS']},
        obrigatorias:['data','bloco','talhao','total','atacados'],
        rpc:'agro_importar_sphenophorus'
    },
    cigarrinha:{
        nome:'Cigarrinha',
        colunas:{data:['DATA'],bloco:['BLOCO'],talhao:['TALHAO'],pontos:['PONTOS'],ninfas:['NINFAS'],adultos:['ADULTOS']},
        obrigatorias:['data','bloco','talhao','pontos','ninfas','adultos'],
        rpc:'agro_importar_cigarrinha'
    }
};

IP.mapear=function(praga,cabecalhos){
    const m=IP.MODELOS[praga], norm=cabecalhos.map(IP.normalizar), mapa={};
    for(const [c,al] of Object.entries(m.colunas)){const i=norm.findIndex(h=>al.includes(h)); if(i>=0) mapa[c]=i;}
    return {mapa,faltando:m.obrigatorias.filter(c=>mapa[c]===undefined)};
};

IP.dataISO=function(v){
    if(Object.prototype.toString.call(v)==='[object Date]'&&!isNaN(v)) return `${v.getFullYear()}-${String(v.getMonth()+1).padStart(2,'0')}-${String(v.getDate()).padStart(2,'0')}`;
    if(typeof v==='number'&&v>20000&&v<80000) return new Date(Date.UTC(1899,11,30)+Math.round(v)*86400000).toISOString().slice(0,10);
    const s=String(v??'').trim(); let m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if(m) return IP.validarIso(`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`);
    m=s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m?IP.validarIso(m[0]):null;
};
IP.validarIso=iso=>{const d=new Date(iso+'T00:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===iso?iso:null;};
IP.inteiro=function(v){
    if(v===null||v===undefined||String(v).trim()==='') return null;
    const n=typeof v==='number'?v:Number(String(v).trim().replace(',','.'));
    return Number.isInteger(n)?n:NaN;
};
IP.codigo=v=>{if(v===null||v===undefined) return ''; if(typeof v==='number') return String(Math.round(v)); return String(v).trim().replace(/\s+/g,'');};

/* Classificação do Sphenophorus: referência do relatório (Baixo ≤5%, Moderado >5–15%, Alto >15%); sem tocos atacados = Não observado */
IP.resultadoSph=function(atacados,pct){
    if(atacados===0) return 'Não observado';
    if(pct<=5) return 'Baixo';
    if(pct<=15) return 'Moderado';
    return 'Alto';
};

/* linhas: matriz sem cabeçalho. talhoes: Map 'BLOCO-TALHAO' -> talhão (com id). */
IP.analisar=function(praga,linhas,mapa,talhoes){
    return linhas.map((r,i)=>{
        if(!r||r.every(v=>v===null||v===undefined||String(v).trim()==='')) return null;
        const g=c=>mapa[c]===undefined?null:r[mapa[c]];
        const erros=[];
        const data=IP.dataISO(g('data')); if(!data) erros.push('Data inválida');
        const bloco=IP.codigo(g('bloco')), talhao=IP.codigo(g('talhao'));
        if(!bloco||!talhao) erros.push('Bloco ou talhão em branco');
        const tal=bloco&&talhao?talhoes.get(`${bloco.toUpperCase()}-${talhao.toUpperCase()}`):null;
        if(bloco&&talhao&&!tal) erros.push(`Talhão ${bloco}-${talhao} não cadastrado`);
        const base={linha:i+2,data,bloco,talhao,talhao_id:tal?tal.id:null,erros};
        if(praga==='sphenophorus'){
            const total=IP.inteiro(g('total')), atac=IP.inteiro(g('atacados'));
            const larva=IP.inteiro(g('larva')), pupa=IP.inteiro(g('pupa')), adulto=IP.inteiro(g('adulto'));
            if(total===null||Number.isNaN(total)||total<=0) erros.push('Total de tocos inválido');
            if(atac===null||Number.isNaN(atac)||atac<0) erros.push('Tocos atacados inválido');
            if(!erros.length&&atac>total) erros.push('Tocos atacados maior que o total');
            [['larva',larva],['pupa',pupa],['adulto',adulto]].forEach(([k,v])=>{if(v!==null&&(Number.isNaN(v)||v<0)) erros.push(`${k} inválido`);});
            const pct=erros.length||!total?null:Math.round(atac/total*10000)/100;
            return {...base,situacao:erros.length?'erro':'ok',total_tocos:total,tocos_atacados:atac,larva:larva??0,pupa:pupa??0,adulto:adulto??0,
                pct,resultado:erros.length?null:IP.resultadoSph(atac,pct),observacoes:IP.codigo(g('obs'))||null,
                resumo:erros.length?'':`${atac} de ${total} tocos (${pct}%) · ${IP.resultadoSph(atac,pct)}`};
        }
        const pontos=IP.inteiro(g('pontos')), ninfas=IP.inteiro(g('ninfas')), adultos=IP.inteiro(g('adultos'));
        if(pontos===null||Number.isNaN(pontos)||pontos<=0) erros.push('Pontos deve ser maior que zero');
        if(ninfas===null||Number.isNaN(ninfas)||ninfas<0) erros.push('Ninfas inválidas');
        if(adultos===null||Number.isNaN(adultos)||adultos<0) erros.push('Adultos inválidos');
        const npm=erros.length?null:Math.round(ninfas/pontos*100)/100;
        return {...base,situacao:erros.length?'erro':'ok',pontos,ninfas,adultos,ninfas_por_metro:npm,
            resumo:erros.length?'':`${ninfas} ninfa(s) em ${pontos} ponto(s) = ${npm} por metro`};
    }).filter(Boolean);
};

/* Identificador estável por conteúdo: reimportar a mesma planilha não duplica */
IP.identificar=async function(praga,linhas,clienteId,safraId){
    const vistos=new Map();
    for(const l of linhas){
        const campos=praga==='sphenophorus'
            ? [l.data,l.bloco,l.talhao,l.total_tocos,l.tocos_atacados,l.larva,l.pupa,l.adulto]
            : [l.data,l.bloco,l.talhao,l.pontos,l.ninfas,l.adultos];
        const base=[praga,clienteId,safraId,...campos].join('|');
        const k=(vistos.get(base)||0)+1; vistos.set(base,k);
        const h=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(base+'#'+k)))].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,32);
        l.local_id=`${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20,32)}`;
    }
    return linhas;
};
IP.payload=function(praga,l){
    if(praga==='sphenophorus') return {local_id:l.local_id,codigo_bloco:l.bloco,codigo_talhao:l.talhao,data_amostragem:l.data,
        tocos_total:l.total_tocos,tocos_atacados:l.tocos_atacados,larva:l.larva,pupa:l.pupa,adulto:l.adulto,observacoes:l.observacoes};
    return {local_id:l.local_id,codigo_bloco:l.bloco,codigo_talhao:l.talhao,data_amostragem:l.data,pontos:l.pontos,ninfas:l.ninfas,adultos:l.adultos};
};

if(typeof module!=='undefined'&&module.exports) module.exports=IP; else window.IP=IP;
})();
