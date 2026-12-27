/* Broca Armadilhas — regras compartilhadas pelas telas (mapa, relatório, controle).
   Os cálculos de recomendação e o bloqueio de área ficam no banco (triggers e funções);
   aqui ficam as conferências feitas no campo antes de gravar e as regras de exibição. */
(function(){
'use strict';
const BA={};

BA.LIMITE_AREA_ARMADILHA_HA=50;
BA.LIMITE_BLOCO_HA=500;

/* Ponto dentro de polígono GeoJSON (Polygon ou MultiPolygon), algoritmo de raios */
function dentroAnel(lat,lng,anel){
    let dentro=false;
    for(let i=0,j=anel.length-1;i<anel.length;j=i++){
        const xi=anel[i][0], yi=anel[i][1], xj=anel[j][0], yj=anel[j][1];
        if(((yi>lat)!==(yj>lat)) && (lng < (xj-xi)*(lat-yi)/((yj-yi)||1e-12)+xi)) dentro=!dentro;
    }
    return dentro;
}
BA.pontoNoTalhao=function(lat,lng,geom){
    if(!geom) return false;
    const poligonos=geom.type==='MultiPolygon'?geom.coordinates:[geom.coordinates];
    return poligonos.some(p=>dentroAnel(lat,lng,p[0]));
};
/* Talhão onde o ponto cai. Se nenhum, retorna null (a instalação fica bloqueada). */
BA.talhaoDoPonto=function(lat,lng,talhoes){
    return talhoes.find(t=>BA.pontoNoTalhao(lat,lng,t.geom))||null;
};

/* Regra de entrada (espelha broca_talhao_apto no banco) */
BA.talhaoApto=function(talhao,regras,mesAtivo,dataISO){
    if(!mesAtivo) return false;
    const mes=Number(String(dataISO).slice(5,7));
    const dias=(a,b)=>Math.round((Date.parse(String(b).slice(0,10)+'T00:00:00Z')-Date.parse(String(a).slice(0,10)+'T00:00:00Z'))/86400000);
    return regras.some(r=>{
        if(Number(r.mes)!==mes) return false;
        if(r.variedade && r.variedade!==talhao.variedade) return false;
        if(r.numero_corte!==null && r.numero_corte!==undefined && Number(r.numero_corte)!==Number(talhao.numero_corte)) return false;
        if(talhao.data_ultimo_corte){
            return r.dias_apos_colheita!==null && r.dias_apos_colheita!==undefined && dias(talhao.data_ultimo_corte,dataISO)>=r.dias_apos_colheita;
        }
        if(talhao.data_plantio){
            return r.dias_apos_plantio!==null && r.dias_apos_plantio!==undefined && dias(talhao.data_plantio,dataISO)>=r.dias_apos_plantio;
        }
        return false;
    });
};

/* Situação da armadilha no dia de hoje */
BA.situacaoArmadilha=function(arm,hojeISO){
    if(arm.situacao==='coletada') return {codigo:'coletada',texto:'Coletada: aguardando reinstalação'};
    if(arm.situacao==='cancelada') return {codigo:'cancelada',texto:'Cancelada'};
    if(String(hojeISO).slice(0,10)>=String(arm.data_retorno_prevista).slice(0,10)) return {codigo:'pronta',texto:'Pronta para coleta'};
    return {codigo:'instalada',texto:'Instalada: retorno previsto em '+String(arm.data_retorno_prevista).slice(0,10)};
};

/* Área coberta pela armadilha: soma dos talhões escolhidos, com a conferência de 50 ha */
BA.areaArmadilha=function(areas){ return areas.reduce((a,x)=>a+(Number(x)||0),0); };
BA.validaAreaArmadilha=function(areas){
    const soma=BA.areaArmadilha(areas);
    if(!areas.length) return 'Escolha pelo menos um talhão coberto pela armadilha.';
    if(soma>BA.LIMITE_AREA_ARMADILHA_HA) return `A armadilha cobriria ${soma.toFixed(1)} ha. O limite é de ${BA.LIMITE_AREA_ARMADILHA_HA} ha.`;
    return null;
};

/* Código sugerido para a armadilha: bloco-talhão + sequência do talhão */
BA.codigoArmadilha=function(talhao,existentes){
    const base=`AR-${talhao.codigo_bloco}-${talhao.codigo_talhao}`;
    const n=existentes.filter(c=>c.startsWith(base)).length;
    return n===0?base:`${base}-${n+1}`;
};

/* Identificador estável para o modo offline */
BA.novoId=function(){ return (crypto.randomUUID?crypto.randomUUID():('id-'+Date.now()+'-'+Math.random().toString(16).slice(2))); };

/* Coleta: número válido */
BA.validaColeta=function(mariposas){
    const n=Number(mariposas);
    if(mariposas===''||mariposas===null||mariposas===undefined||!Number.isInteger(n)||n<0) return 'Informe o número de mariposas (0 ou mais).';
    return null;
};

if(typeof module!=='undefined'&&module.exports) module.exports=BA; else window.BA=BA;
})();
