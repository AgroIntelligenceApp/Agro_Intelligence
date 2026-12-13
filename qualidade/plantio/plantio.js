
:root {
    --bg: #07130c;
    --line: rgba(255,255,255,.12);
    --text: #e8f5ec;
    --muted: #a8c2b2;
    --green: #4ade80;
    --red: #8f1d1d;
    --yellow: #8a5700;
    --ideal: #166534;
}

* {
    box-sizing: border-box;
}

body {
    margin: 0;
    background:
        radial-gradient(900px 500px at 90% 0%, rgba(74,222,128,.1), transparent 60%),
        var(--bg);
    color: var(--text);
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
    min-height: 100vh;
}

a {
    color: inherit;
    text-decoration: none;
}

button,
input,
select {
    font: inherit;
}

button,
.btn {
    border: 1px solid var(--line);
    border-radius: 11px;
    padding: 11px 15px;
    background: #173923;
    color: var(--text);
    cursor: pointer;
    font-weight: 650;
}

.btn.primary {
    background: linear-gradient(135deg,#23834d,#2ba85d);
    border: 0;
}

.btn.ghost {
    background: rgba(255,255,255,.05);
}

button:disabled {
    opacity: .5;
    cursor: not-allowed;
}

header {
    position: sticky;
    top: 0;
    z-index: 5;
    background: rgba(7,19,12,.92);
    backdrop-filter: blur(14px);
    border-bottom: 1px solid var(--line);
    padding: 14px 22px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
}

.brand {
    font-weight: 800;
}

.brand span {
    color: var(--green);
}

.header-actions {
    display: flex;
    gap: 8px;
    align-items: center;
}

.wrap {
    width: min(1320px,calc(100% - 32px));
    margin: 28px auto 60px;
}

.eyebrow {
    color: var(--green);
    font-size: .75rem;
    font-weight: 800;
    letter-spacing: .12em;
    text-transform: uppercase;
}

.heading {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 18px;
    margin-bottom: 22px;
}

.heading h1 {
    font-size: clamp(1.55rem,3vw,2.25rem);
    margin: 6px 0;
}

.muted,
.sub {
    color: var(--muted);
}

.panel {
    background: linear-gradient(145deg,rgba(16,41,26,.94),rgba(9,27,17,.94));
    border: 1px solid var(--line);
    border-radius: 18px;
    padding: 20px;
}

.painel-relatorios {
    margin-bottom: 20px;
}

.painel-detalhamento {
    margin-top: 18px;
}

.status {
    padding: 11px 13px;
    border-radius: 10px;
    background: rgba(255,255,255,.06);
    color: var(--muted);
    font-size: .86rem;
    margin: 12px 0;
}

.status.ok {
    color: #bbf7d0;
    background: rgba(34,197,94,.12);
}

.status.error {
    color: #fecaca;
    background: rgba(248,113,113,.12);
}

.status.warn {
    color: #fde68a;
    background: rgba(250,204,21,.1);
}

.pill {
    display: inline-flex;
    padding: 5px 9px;
    border-radius: 99px;
    font-size: .73rem;
    background: rgba(74,222,128,.12);
    color: #bbf7d0;
}

.pill.pending {
    background: rgba(250,204,21,.12);
    color: #fde68a;
}

/* PAINEL GERAL */

.painel-cabecalho {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 15px;
    flex-wrap: wrap;
    margin-bottom: 20px;
}

.painel-cabecalho h2,
.titulo-graficos h2,
.titulo-detalhamento h2 {
    margin: 0 0 7px;
    font-size: 1.25rem;
}

.painel-cabecalho p,
.titulo-graficos p,
.titulo-detalhamento p {
    color: var(--muted);
    margin: 0;
    line-height: 1.5;
    font-size: .88rem;
}

.painel-atualizado {
    border: 1px solid var(--line);
    border-radius: 20px;
    padding: 7px 12px;
    font-size: .78rem;
    color: var(--muted);
}

.kpis-gerais {
    display: grid;
    grid-template-columns: repeat(4,minmax(0,1fr));
    gap: 12px;
    margin-bottom: 30px;
}

.kpi-geral {
    background: rgba(255,255,255,.045);
    border: 1px solid var(--line);
    border-radius: 14px;
    padding: 17px;
    min-width: 0;
}

.kpi-geral span {
    display: block;
    color: var(--muted);
    font-size: .78rem;
}

.kpi-geral strong {
    display: block;
    font-size: 1.8rem;
    margin-top: 7px;
    color: var(--green);
    overflow-wrap: anywhere;
}

.titulo-graficos {
    margin: 26px 0 15px;
}

.graficos-gerais {
    display: grid;
    grid-template-columns: repeat(2,minmax(0,1fr));
    gap: 15px;
}

.indicador-card {
    background: rgba(255,255,255,.035);
    border: 1px solid var(--line);
    border-radius: 15px;
    padding: 17px;
    min-width: 0;
}

.indicador-topo {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 18px;
}

.indicador-topo h3 {
    font-size: 1rem;
    margin: 0 0 5px;
}

.indicador-topo p {
    color: var(--muted);
    font-size: .77rem;
    margin: 0;
}

.media-indicador {
    text-align: right;
    flex-shrink: 0;
}

.media-indicador strong {
    display: block;
    font-size: 1.25rem;
    color: var(--green);
}

.media-indicador small {
    color: var(--muted);
    font-size: .7rem;
}

.barra-distribuicao {
    display: flex;
    width: 100%;
    min-height: 27px;
    overflow: hidden;
    border-radius: 8px;
    background: rgba(255,255,255,.07);
    gap: 2px;
}

.segmento {
    min-width: 0;
    min-height: 27px;
    transition: width .3s ease;
}

.segmento.critico {
    background: var(--red);
}

.segmento.atencao {
    background: var(--yellow);
}

.segmento.ideal {
    background: var(--ideal);
}

.sem-amostras {
    width: 100%;
    display: grid;
    place-items: center;
    color: var(--muted);
    font-size: .75rem;
    padding: 5px;
}

.legenda-faixas {
    display: grid;
    grid-template-columns: repeat(2,minmax(0,1fr));
    gap: 11px 15px;
    margin-top: 17px;
}

.faixa-item {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
}

.faixa-cor {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    flex: 0 0 10px;
}

.faixa-cor.critico {
    background: var(--red);
}

.faixa-cor.atencao {
    background: var(--yellow);
}

.faixa-cor.ideal {
    background: var(--ideal);
}

.faixa-texto {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
}

.faixa-texto span {
    color: var(--muted);
    font-size: .72rem;
    overflow-wrap: anywhere;
}

.faixa-texto strong {
    font-size: .83rem;
}

.faixa-texto small {
    color: var(--muted);
    font-weight: 500;
}

.limites-indicador {
    border-top: 1px solid var(--line);
    margin-top: 16px;
    padding-top: 12px;
    display: flex;
    flex-wrap: wrap;
    gap: 7px 15px;
    color: var(--muted);
    font-size: .7rem;
}

.sem-configuracao {
    border: 1px dashed rgba(250,204,21,.4);
    border-radius: 9px;
    padding: 13px;
    color: #fde68a;
    font-size: .82rem;
    background: rgba(250,204,21,.05);
}

.acoes-relatorio {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    flex-wrap: wrap;
    margin-top: 22px;
    padding-top: 17px;
    border-top: 1px solid var(--line);
}

.titulo-detalhamento {
    margin-bottom: 14px;
}

/* TABELAS */

.table-wrap {
    overflow: auto;
    margin-top: 14px;
}

table {
    width: 100%;
    border-collapse: collapse;
    min-width: 700px;
}

th,
td {
    text-align: left;
    padding: 12px 10px;
    border-bottom: 1px solid var(--line);
    font-size: .84rem;
    white-space: nowrap;
}

th {
    color: #a8c2b2;
    font-weight: 700;
    background: rgba(255,255,255,.035);
}

.empty {
    padding: 28px;
    text-align: center;
    color: var(--muted);
}

/* COMPONENTES DAS OUTRAS TELAS */

.grid {
    display: grid;
    grid-template-columns: repeat(2,minmax(0,1fr));
    gap: 14px;
}

.grid.cards {
    grid-template-columns: repeat(4,minmax(0,1fr));
}

.field {
    display: flex;
    flex-direction: column;
    gap: 7px;
}

.field label {
    font-size: .82rem;
    color: #c8ddcf;
    font-weight: 650;
}

.field input,
.field select {
    width: 100%;
    min-height: 44px;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: #071a0e;
    color: var(--text);
    padding: 10px 12px;
    outline: none;
}

.field input:focus,
.field select:focus {
    border-color: var(--green);
    box-shadow: 0 0 0 3px rgba(74,222,128,.12);
}

.unit {
    color: var(--muted);
    font-size: .75rem;
}

.form-actions {
    display: flex;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;
    margin-top: 18px;
}

.kpi {
    padding: 17px;
    border-radius: 14px;
    background: rgba(255,255,255,.045);
    border: 1px solid var(--line);
}

.kpi small {
    color: var(--muted);
    display: block;
}

.kpi strong {
    font-size: 1.65rem;
    display: block;
    margin-top: 6px;
}

.navcards {
    display: grid;
    grid-template-columns: repeat(2,minmax(0,1fr));
    gap: 14px;
}

.navcard {
    display: block;
    padding: 22px;
    border: 1px solid var(--line);
    border-radius: 16px;
    background: linear-gradient(145deg,#102b1b,#0a1b11);
}

.navcard b {
    display: block;
    font-size: 1.05rem;
    margin: 8px 0;
}

.navcard p {
    color: var(--muted);
    margin: 0;
    font-size: .88rem;
    line-height: 1.5;
}

.filters {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    align-items: end;
    margin-bottom: 14px;
}

.filters .field {
    min-width: 180px;
}

#heatmap {
    width: 100%;
    height: 520px;
    border-radius: 14px;
    background: linear-gradient(145deg,#183a25,#0b1b11);
    border: 1px solid var(--line);
    position: relative;
    overflow: hidden;
}

#heatmap svg {
    width: 100%;
    height: 100%;
}

.legend {
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
    color: var(--muted);
    font-size: .8rem;
    margin-top: 12px;
}

.dot {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    margin-right: 5px;
}

/* RESPONSIVIDADE */

@media(max-width:850px) {
    .grid.cards {
        grid-template-columns: repeat(2,minmax(0,1fr));
    }

    .heading {
        align-items: flex-start;
        flex-direction: column;
    }

    .kpis-gerais {
        grid-template-columns: repeat(2,minmax(0,1fr));
    }

    .graficos-gerais {
        grid-template-columns: 1fr;
    }
}

@media(max-width:560px) {
    header {
        padding: 12px 14px;
    }

    .wrap {
        width: calc(100% - 22px);
        margin: 18px auto 36px;
    }

    .grid,
    .navcards {
        grid-template-columns: 1fr;
    }

    .panel {
        padding: 15px;
    }

    .grid.cards {
        grid-template-columns: repeat(2,minmax(0,1fr));
    }

    .kpis-gerais {
        gap: 8px;
    }

    .kpi-geral {
        padding: 13px;
    }

    .kpi-geral strong {
        font-size: 1.45rem;
    }

    .indicador-card {
        padding: 13px;
    }

    .indicador-topo {
        flex-direction: column;
    }

    .media-indicador {
        text-align: left;
    }

    .legenda-faixas {
        grid-template-columns: 1fr;
    }

    #heatmap {
        height: 390px;
    }
}

/* IMPRESSÃO / PDF */

@media print {
    body {
        background: white !important;
        color: #111 !important;
    }

    header,
    .no-print,
    #status {
        display: none !important;
    }

    .wrap {
        width: 100%;
        margin: 0;
    }

    .panel,
    .indicador-card,
    .kpi-geral {
        background: white !important;
        color: #111 !important;
        border: 1px solid #ccc !important;
        box-shadow: none !important;
        break-inside: avoid;
    }

    .painel-cabecalho p,
    .titulo-graficos p,
    .titulo-detalhamento p,
    .indicador-topo p,
    .faixa-texto span,
    .limites-indicador {
        color: #555 !important;
    }

    .kpi-geral strong,
    .media-indicador strong {
        color: #176b3a !important;
    }

    .table-wrap {
        overflow: visible;
    }

    table {
        min-width: 0;
    }

    th,
    td {
        color: #111 !important;
        font-size: 8pt;
        white-space: normal;
    }

    .segmento {
        print-color-adjust: exact;
        -webkit-print-color-adjust: exact;
    }

    .faixa-cor {
        print-color-adjust: exact;
        -webkit-print-color-adjust: exact;
    }
}

/* RESUMO GERAL DO PLANTIO */

.resumo-plantio {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(280px, .85fr);
    gap: 16px;
    margin: 8px 0 28px;
}

.resumo-secao {
    padding: 18px;
    border: 1px solid var(--line);
    border-radius: 15px;
    background: rgba(255,255,255,.035);
    min-width: 0;
}

.resumo-secao h3 {
    margin: 0 0 6px;
    font-size: 1rem;
}

.resumo-ajuda,
.resumo-nota {
    color: var(--muted);
    font-size: .78rem;
    line-height: 1.5;
    margin: 0 0 14px;
}

.resumo-grade {
    display: grid;
    grid-template-columns: repeat(2,minmax(0,1fr));
    gap: 10px;
}

.resumo-grade-percentual {
    grid-template-columns: 1fr;
}

.resumo-item {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: rgba(0,0,0,.16);
}

.resumo-item span {
    color: var(--muted);
    font-size: .76rem;
}

.resumo-item strong {
    color: #f0fff4;
    font-size: 1.12rem;
    overflow-wrap: anywhere;
}

.resumo-nota {
    margin: 14px 0 0;
}

@media(max-width:850px) {
    .resumo-plantio {
        grid-template-columns: 1fr;
    }
}

@media(max-width:560px) {
    .resumo-grade {
        grid-template-columns: 1fr;
    }
}
