(function () {
'use strict';

const URL_SB = 'https://keiydgyountsuzjybsng.supabase.co';
const KEY_SB = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtlaXlkZ3lvdW50c3V6anlic25nIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI1ODY1MTksImV4cCI6MjA5ODE2MjUxOX0.Cd3TqUBZsNWV00AZGkrElJVmNlWPccDgtl-n95BVwjg';

const DB = 'agro_intelligence_offline';
const STORE = 'dados';

let sb = null;
let ctx = null;

// =====================================================
// BANCO LOCAL - INDEXEDDB
// =====================================================

function openDB() {
    return new Promise((ok, no) => {
        const r = indexedDB.open(DB, 1);

        r.onupgradeneeded = () => {
            if (!r.result.objectStoreNames.contains(STORE)) {
                r.result.createObjectStore(STORE, { keyPath: 'key' });
            }
        };

        r.onsuccess = () => ok(r.result);
        r.onerror = () => no(r.error);
    });
}

async function get(k) {
    const d = await openDB();

    return new Promise((ok, no) => {
        const r = d.transaction(STORE).objectStore(STORE).get(k);
        r.onsuccess = () => ok(r.result?.value ?? null);
        r.onerror = () => no(r.error);
    });
}

async function put(k, v) {
    const d = await openDB();

    return new Promise((ok, no) => {
        const r = d.transaction(STORE, 'readwrite')
            .objectStore(STORE)
            .put({ key: k, value: v });

        r.onsuccess = () => ok();
        r.onerror = () => no(r.error);
    });
}

async function all() {
    const d = await openDB();

    return new Promise((ok, no) => {
        const r = d.transaction(STORE).objectStore(STORE).getAll();
        r.onsuccess = () => ok(r.result.map(x => x.value));
        r.onerror = () => no(r.error);
    });
}

// =====================================================
// INTERFACE
// =====================================================

function status(m, t = '') {
    const e = document.getElementById('status');

    if (e) {
        e.textContent = m;
        e.className = 'status ' + t;
    }
}

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[c]));
}

function numero(v) {
    if (v === null || v === undefined || v === '') return null;

    const n = Number(v);

    return Number.isFinite(n) ? n : null;
}

function fmt(n, d = 2) {
    if (n === null || n === undefined || !Number.isFinite(Number(n))) {
        return '—';
    }

    return Number(n).toLocaleString('pt-BR', {
        minimumFractionDigits: d,
        maximumFractionDigits: d
    });
}

function media(valores) {
    const validos = valores.map(numero).filter(v => v !== null);

    return validos.length
        ? validos.reduce((a, b) => a + b, 0) / validos.length
        : null;
}

// =====================================================
// IDENTIFICAÇÃO DO CLIENTE
// =====================================================

async function identificarCliente(session) {
    const email = session.user.email || '';
    const whatsapp = email.replace('@app.ndvi', '').trim();

    if (!whatsapp) {
        throw new Error('Não foi possível obter o WhatsApp do usuário autenticado.');
    }

    let clienteId = null;
    let nomeUsuario = 'Cliente';

    const { data: usuario, error: erroUsuario } = await sb
        .from('usuarios')
        .select('cliente_id, nome')
        .eq('whatsapp', whatsapp)
        .maybeSingle();

    if (erroUsuario) {
        throw new Error('Erro ao consultar o vínculo do usuário: ' + erroUsuario.message);
    }

    if (usuario?.cliente_id) {
        clienteId = usuario.cliente_id;
        nomeUsuario = usuario.nome || 'Cliente';
    }

    if (!clienteId) {
        const { data: clienteDireto, error: erroCliente } = await sb
            .from('clientes')
            .select('id, nome')
            .eq('whatsapp', whatsapp)
            .maybeSingle();

        if (erroCliente) {
            throw new Error('Erro ao consultar o cadastro do cliente: ' + erroCliente.message);
        }

        if (clienteDireto) {
            clienteId = clienteDireto.id;
            nomeUsuario = clienteDireto.nome || 'Cliente';
        }
    }

    if (!clienteId) {
        throw new Error('Cliente não identificado. Verifique o vínculo do WhatsApp.');
    }

    const { data: cliente, error: erroPermissao } = await sb
        .from('clientes')
        .select('id, nome, mod_qualidade')
        .eq('id', clienteId)
        .single();

    if (erroPermissao) {
        throw new Error('Não foi possível validar o cadastro: ' + erroPermissao.message);
    }

    if (!cliente) {
        throw new Error('Cadastro do cliente não encontrado.');
    }

    if (cliente.mod_qualidade !== true) {
        throw new Error('Módulo Qualidade Agrícola não habilitado para este cliente.');
    }

    return {
        cliente_id: cliente.id,
        nome: cliente.nome || nomeUsuario
    };
}

// =====================================================
// INICIALIZAÇÃO
// =====================================================

async function init() {
    const cached = await get('contexto');

    if (!window.supabase) {
        throw new Error('Biblioteca Supabase não carregada.');
    }

    sb = window.supabase.createClient(URL_SB, KEY_SB, {
        auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
        }
    });

    const {
        data: { session },
        error: erroSessao
    } = await sb.auth.getSession();

    if (erroSessao) throw erroSessao;

    if (!session) {
        if (navigator.onLine) {
            location.href = '../../index.html';
            return;
        }

        if (!cached) {
            throw new Error('Faça login com internet antes de iniciar a coleta offline.');
        }

        ctx = cached;

    } else if (navigator.onLine) {
        ctx = await identificarCliente(session);

        const { data: talhoes, error: erroTalhoes } = await sb
            .from('talhoes')
            .select('id,codigo_talhao,codigo_bloco,nome_fazenda')
            .eq('cliente_id', ctx.cliente_id)
            .order('codigo_bloco')
            .order('codigo_talhao');

        if (erroTalhoes) {
            throw new Error('Erro ao carregar talhões: ' + erroTalhoes.message);
        }

        ctx.talhoes = talhoes || [];

        await put('contexto', ctx);

    } else {
        if (!cached) {
            throw new Error('Contexto do cliente não armazenado neste aparelho.');
        }

        ctx = cached;
    }

    const nome = document.getElementById('cliente-nome');

    if (nome) nome.textContent = ctx.nome || '';

    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    await sync();
    await refresh();

    window.addEventListener('online', async () => {
        try {
            await sync();
            await refresh();
            status('Conexão restabelecida. Dados atualizados.', 'ok');
        } catch (e) {
            status(e.message, 'error');
        }
    });

    status('Cliente identificado. Dados carregados.', 'ok');
}

// =====================================================
// TALHÕES
// =====================================================

function talhao(id) {
    return ctx?.talhoes?.find(t => t.id === id);
}

function fillTalhoes() {
    const s = document.getElementById('talhao_id');

    if (!s || !ctx) return;

    s.innerHTML =
        '<option value="">Selecione o talhão</option>' +
        (ctx.talhoes || []).map(t =>
            '<option value="' + esc(t.id) + '">' +
            esc([t.codigo_bloco, t.codigo_talhao].filter(Boolean).join(' / ')) +
            '</option>'
        ).join('');
}

// =====================================================
// GPS
// =====================================================

function gps() {
    return new Promise((ok, no) => {
        if (!navigator.geolocation) {
            return no(new Error('GPS não disponível neste dispositivo.'));
        }

        navigator.geolocation.getCurrentPosition(
            p => ok({
                latitude: p.coords.latitude,
                longitude: p.coords.longitude
            }),
            e => no(new Error(
                e.code === 1
                    ? 'Permita o acesso à localização.'
                    : 'Não foi possível obter GPS. Verifique a localização.'
            )),
            {
                enableHighAccuracy: true,
                timeout: 25000,
                maximumAge: 0
            }
        );
    });
}

// =====================================================
// SALVAR AVALIAÇÃO
// =====================================================

async function submit(e) {
    e.preventDefault();

    const f = e.currentTarget;
    const fd = new FormData(f);
    const t = talhao(fd.get('talhao_id'));

    if (!t) return status('Selecione o talhão.', 'error');

    const total = numero(fd.get('gemas_totais'));
    const mec = numero(fd.get('gemas_danos_mecanicos'));
    const broca = numero(fd.get('gemas_danos_broca'));

    if (total === null || mec === null || broca === null) {
        return status('Preencha os campos de gemas e danos.', 'error');
    }

    if (mec + broca > total) {
        return status('Danos não podem superar o total de gemas.', 'error');
    }

    const b = f.querySelector('[type=submit]');

    if (b) b.disabled = true;

    try {
        status('Capturando coordenadas GPS…');

        const p = await gps();

        const x = {
            local_id: crypto.randomUUID(),
            cliente_id: ctx.cliente_id,
            talhao_id: t.id,
            codigo_bloco: t.codigo_bloco || '',
            codigo_talhao: t.codigo_talhao,
            data_avaliacao: fd.get('data_avaliacao'),
            tipo_plantio: fd.get('tipo_plantio'),
            profundidade_sulco_cm: numero(fd.get('profundidade_sulco_cm')),
            espacamento_m: numero(fd.get('espacamento_m')),
            cobricao_cm: numero(fd.get('cobricao_cm')),
            gemas_totais: total,
            gemas_danos_mecanicos: mec,
            gemas_danos_broca: broca,
            peso_kg: numero(fd.get('peso_kg')),
            latitude: p.latitude,
            longitude: p.longitude,
            __pending: true
        };

        await put('av:' + x.local_id, x);

        f.reset();

        const data = document.getElementById('data_avaliacao');

        if (data) data.value = new Date().toISOString().slice(0, 10);

        status(
            navigator.onLine
                ? 'Avaliação salva. Sincronizando…'
                : 'Avaliação salva neste aparelho. Será enviada quando houver internet.',
            'ok'
        );

        await sync();
        await refresh();

    } catch (err) {
        status(err.message || String(err), 'error');

    } finally {
        if (b) b.disabled = false;

        await updateBadge();
    }
}

// =====================================================
// INDICADOR DE SINCRONIZAÇÃO
// =====================================================

async function updateBadge() {
    const e = document.getElementById('sync-count');

    if (e) {
        const pendentes = (await all()).filter(x =>
            x?.__pending && (!ctx || x.cliente_id === ctx.cliente_id)
        ).length;

        e.textContent = pendentes + ' pendente(s)';
        e.className = 'pill ' + (pendentes ? 'pending' : '');
    }
}

// =====================================================
// SINCRONIZAÇÃO
// =====================================================

async function sync() {
    if (!sb || !navigator.onLine || !ctx) return;

    const pend = (await all()).filter(x =>
        x?.__pending && x.cliente_id === ctx.cliente_id
    );

    for (const x of pend) {
        const p = { ...x };

        delete p.__pending;

        const { error } = await sb
            .from('avaliacoes_plantio')
            .upsert(p, { onConflict: 'local_id' });

        if (error) {
            status(
                'Registro preservado no aparelho. Falha ao sincronizar: ' + error.message,
                'warn'
            );

            continue;
        }

        x.__pending = false;

        await put('av:' + x.local_id, x);
    }

    await updateBadge();
}

// =====================================================
// CONSULTA DE AVALIAÇÕES
// =====================================================

async function rows() {
    const local = (await all()).filter(x =>
        x?.local_id && ctx && x.cliente_id === ctx.cliente_id
    );

    if (!sb || !navigator.onLine) return local;

    let remotos = [];
    const tamanhoPagina = 1000;

    for (let inicio = 0; ; inicio += tamanhoPagina) {
        const fim = inicio + tamanhoPagina - 1;

        const { data, error } = await sb
            .from('avaliacoes_plantio')
            .select('*')
            .eq('cliente_id', ctx.cliente_id)
            .order('data_avaliacao', { ascending: false })
            .range(inicio, fim);

        if (error) {
            status('Exibindo registros locais: ' + error.message, 'warn');
            return local;
        }

        remotos = remotos.concat(data || []);

        if (!data || data.length < tamanhoPagina) break;
    }

    const m = new Map();

    remotos.forEach((x, i) => {
        const chave = x.local_id || x.id || ('remoto-' + i);
        m.set(chave, x);
    });

    local.forEach((x, i) => {
        const chave = x.local_id || x.id || ('local-' + i);

        if (x.__pending || !m.has(chave)) {
            m.set(chave, x);
        }
    });

    return [...m.values()];
}

// =====================================================
// CÁLCULOS
// =====================================================

function valorGemasViaveis(x) {
    const salvo = numero(x.gemas_viaveis);

    if (salvo !== null) return salvo;

    const total = numero(x.gemas_totais);
    const mecanico = numero(x.gemas_danos_mecanicos);
    const broca = numero(x.gemas_danos_broca);

    if (total === null || mecanico === null || broca === null) {
        return null;
    }

    return total - mecanico - broca;
}

function valorIndicador(x, id) {
    switch (id) {
        case 'gemas_totais':
            return numero(x.gemas_totais);

        case 'gemas_viaveis':
            return valorGemasViaveis(x);

        case 'espacamento':
            return numero(x.espacamento_m);

        case 'cobricao':
            return numero(x.cobricao_cm);

        case 'profundidade_sulco':
            return numero(x.profundidade_sulco_cm);

        default:
            return null;
    }
}

// =====================================================
// ATUALIZAÇÃO DAS TELAS
// =====================================================

async function refresh() {
    if (!ctx) return;

    const r = await rows();
    const page = document.body.dataset.page;

    if (page === 'lancamentos') {
        fillTalhoes();

        const e = document.getElementById('recentes');

        if (e) {
            e.innerHTML = r.slice(0, 8).map(x =>
                '<tr>' +
                '<td>' + esc(x.data_avaliacao) + '</td>' +
                '<td>' + esc(x.codigo_bloco) + ' / ' + esc(x.codigo_talhao) + '</td>' +
                '<td>' + esc(x.tipo_plantio) + '</td>' +
                '<td>' + fmt(valorGemasViaveis(x), 0) + '</td>' +
                '<td>' +
                (x.__pending
                    ? '<span class="pill pending">Pendente</span>'
                    : '<span class="pill">Sincronizada</span>') +
                '</td></tr>'
            ).join('') ||
            '<tr><td colspan="5" class="empty">Nenhuma avaliação.</td></tr>';
        }
    }

    // A tela de resumo por talhão não recebe gráficos.
    if (page === 'resumo') {
        summary(r);
    }

    // Os cinco gráficos consolidados são exclusivos desta página.
    if (page === 'relatorios') {
        try {
            await report(r);

        } catch (e) {
            console.error('Erro ao gerar relatório:', e);

            const painel = document.getElementById('painel-geral');

            if (painel) {
                painel.innerHTML =
                    '<div class="status error">' +
                    'Não foi possível gerar os gráficos: ' +
                    esc(e.message || String(e)) +
                    '</div>';
            }
        }
    }

    if (page === 'mapa') {
        heat(r);
    }

    await updateBadge();
}

// =====================================================
// RESUMO POR TALHÃO - SEM GRÁFICOS
// =====================================================

function summary(r) {
    const grupos = {};

    r.forEach(x => {
        const chave = x.talhao_id ||
            (x.codigo_bloco + '-' + x.codigo_talhao);

        (grupos[chave] ||= []).push(x);
    });

    const e = document.getElementById('resumo-talhoes');

    if (e) {
        e.innerHTML = Object.values(grupos).map(a =>
            '<tr>' +
            '<td>' + esc(a[0].codigo_bloco) + ' / ' + esc(a[0].codigo_talhao) + '</td>' +
            '<td>' + a.length + '</td>' +
            '<td>' + fmt(media(a.map(x => x.profundidade_sulco_cm))) + ' cm</td>' +
            '<td>' + fmt(media(a.map(x => x.espacamento_m)), 3) + ' m</td>' +
            '<td>' + fmt(media(a.map(x => x.cobricao_cm))) + ' cm</td>' +
            '<td>' + fmt(media(a.map(x => x.gemas_totais)), 0) + '</td>' +
            '<td>' + fmt(media(a.map(valorGemasViaveis)), 0) + '</td>' +
            '<td>' + fmt(media(a.map(x => x.peso_kg))) + ' kg</td>' +
            '</tr>'
        ).join('') ||
        '<tr><td colspan="8" class="empty">Sem avaliações registradas.</td></tr>';
    }

    [
        ['total-avaliacoes', r.length],
        ['total-talhoes', Object.keys(grupos).length],
        ['total-pendentes', r.filter(x => x.__pending).length]
    ].forEach(([id, v]) => {
        const n = document.getElementById(id);

        if (n) n.textContent = v;
    });
}

// =====================================================
// RELATÓRIO CONSOLIDADO DO CLIENTE
// =====================================================

async function report(registros) {
    const area = document.getElementById('painel-geral');

    if (!area) return;

    const indicadores = [
        {
            id: 'gemas_totais',
            nome: 'Gemas totais',
            unidade: 'gemas',
            casas: 0
        },
        {
            id: 'gemas_viaveis',
            nome: 'Gemas viáveis',
            unidade: 'gemas',
            casas: 0
        },
        {
            id: 'espacamento',
            nome: 'Espaçamento',
            unidade: 'm',
            casas: 3
        },
        {
            id: 'cobricao',
            nome: 'Cobrição',
            unidade: 'cm',
            casas: 2
        },
        {
            id: 'profundidade_sulco',
            nome: 'Profundidade do sulco',
            unidade: 'cm',
            casas: 2
        }
    ];

    let faixas = [];
    let erroFaixas = null;

    if (sb && navigator.onLine) {
        const resposta = await sb
            .from('qualidade_faixas')
            .select(
                'indicador, limite_critico_inferior, ideal_minimo, ideal_maximo, limite_critico_superior, ativo'
            )
            .eq('cliente_id', ctx.cliente_id)
            .eq('modulo', 'plantio')
            .eq('ativo', true);

        faixas = resposta.data || [];
        erroFaixas = resposta.error;
    }

    const configuracoes = {};

    faixas.forEach(f => {
        configuracoes[f.indicador] = f;
    });

    function limitesValidos(f) {
        if (!f) return false;

        const ci = numero(f.limite_critico_inferior);
        const imin = numero(f.ideal_minimo);
        const imax = numero(f.ideal_maximo);
        const cs = numero(f.limite_critico_superior);

        return [ci, imin, imax, cs].every(v => v !== null) &&
            ci <= imin &&
            imin <= imax &&
            imax <= cs;
    }

    function classificar(v, f) {
        const ci = Number(f.limite_critico_inferior);
        const imin = Number(f.ideal_minimo);
        const imax = Number(f.ideal_maximo);
        const cs = Number(f.limite_critico_superior);

        if (v < ci) return 0;
        if (v < imin) return 1;
        if (v <= imax) return 2;
        if (v <= cs) return 3;

        return 4;
    }

    const nomesFaixas = [
        'Crítico inferior',
        'Atenção inferior',
        'Ideal',
        'Atenção superior',
        'Crítico superior'
    ];

    const classesFaixas = [
        'critico',
        'atencao',
        'ideal',
        'atencao',
        'critico'
    ];

    const gruposTalhao = {};
    const gruposFazenda = {};

    registros.forEach(x => {
        const talhaoInfo = talhao(x.talhao_id);

        const fazenda =
            x.nome_fazenda ||
            talhaoInfo?.nome_fazenda ||
            'Fazenda não identificada';

        const chaveTalhao =
            x.talhao_id ||
            (x.codigo_bloco + '-' + x.codigo_talhao);

        (gruposTalhao[chaveTalhao] ||= []).push(x);
        (gruposFazenda[fazenda] ||= []).push(x);
    });

    const fazendasIdentificadas = new Set(
        registros
            .map(x =>
                x.nome_fazenda ||
                talhao(x.talhao_id)?.nome_fazenda
            )
            .filter(Boolean)
    );

    const talhoesIdentificados = new Set(
        registros.map(x =>
            x.talhao_id ||
            [x.codigo_bloco, x.codigo_talhao].join('-')
        )
    );

    const totalPendentes = registros.filter(x => x.__pending).length;

    let html = `
        <div class="painel-cabecalho">
            <div>
                <h2>Visão geral do plantio</h2>
                <p>
                    Consolidado de todas as fazendas e talhões
                    vinculados a este cliente.
                </p>
            </div>

            <span class="painel-atualizado">
                ${registros.length} avaliações consideradas
            </span>
        </div>

        <div class="kpis-gerais">
            <article class="kpi-geral">
                <span>Fazendas avaliadas</span>
                <strong>${fazendasIdentificadas.size}</strong>
            </article>

            <article class="kpi-geral">
                <span>Talhões avaliados</span>
                <strong>${talhoesIdentificados.size}</strong>
            </article>

            <article class="kpi-geral">
                <span>Total de avaliações</span>
                <strong>${registros.length}</strong>
            </article>

            <article class="kpi-geral">
                <span>Pendentes de sincronização</span>
                <strong>${totalPendentes}</strong>
            </article>
        </div>

        <div class="titulo-graficos">
            <h2>Distribuição dos indicadores de qualidade</h2>

            <p>
                Cada avaliação válida é classificada individualmente
                conforme os limites configurados pelo cliente.
                O percentual é calculado sobre as avaliações válidas
                daquele indicador.
            </p>
        </div>
    `;

    if (erroFaixas) {
        html += `
            <div class="status warn">
                Erro ao carregar as faixas configuradas:
                ${esc(erroFaixas.message)}
            </div>
        `;
    }

    html += '<div class="graficos-gerais">';

    indicadores.forEach(ind => {
        const faixa = configuracoes[ind.id];

        const valores = registros
            .map(x => valorIndicador(x, ind.id))
            .filter(v => v !== null);

        const mediaIndicador = media(valores);

        if (!faixa || !limitesValidos(faixa)) {
            html += `
                <article class="indicador-card">

                    <div class="indicador-topo">
                        <div>
                            <h3>${ind.nome}</h3>
                            <p>
                                ${valores.length}
                                avaliação(ões) com valor válido
                            </p>
                        </div>

                        <strong>
                            ${fmt(mediaIndicador, ind.casas)}
                            ${ind.unidade}
                        </strong>
                    </div>

                    <div class="sem-configuracao">
                        ${
                            !faixa
                                ? 'Faixa ainda não configurada para este indicador.'
                                : 'Os limites configurados precisam ser revisados.'
                        }
                    </div>

                </article>
            `;

            return;
        }

        const contagem = [0, 0, 0, 0, 0];

        valores.forEach(v => {
            contagem[classificar(v, faixa)]++;
        });

        const totalValidos = valores.length;

        const segmentos = contagem.map((qtd, i) => {
            const percentual = totalValidos
                ? qtd / totalValidos * 100
                : 0;

            return `
                <div
                    class="segmento ${classesFaixas[i]}"
                    style="width:${percentual}%"
                    title="${nomesFaixas[i]}: ${qtd} (${fmt(percentual, 1)}%)">
                </div>
            `;
        }).join('');

        const legenda = contagem.map((qtd, i) => {
            const percentual = totalValidos
                ? qtd / totalValidos * 100
                : 0;

            return `
                <div class="faixa-item">

                    <span class="faixa-cor ${classesFaixas[i]}"></span>

                    <div class="faixa-texto">
                        <span>${nomesFaixas[i]}</span>

                        <strong>
                            ${qtd}
                            <small>(${fmt(percentual, 1)}%)</small>
                        </strong>
                    </div>

                </div>
            `;
        }).join('');

        html += `
            <article class="indicador-card">

                <div class="indicador-topo">
                    <div>
                        <h3>${ind.nome}</h3>
                        <p>
                            ${totalValidos}
                            avaliação(ões) válidas
                        </p>
                    </div>

                    <div class="media-indicador">
                        <strong>
                            ${fmt(mediaIndicador, ind.casas)}
                        </strong>

                        <small>${ind.unidade} · média</small>
                    </div>
                </div>

                <div class="barra-distribuicao">
                    ${
                        totalValidos
                            ? segmentos
                            : '<div class="sem-amostras">Sem amostras válidas</div>'
                    }
                </div>

                <div class="legenda-faixas">
                    ${legenda}
                </div>

                <div class="limites-indicador">
                    <span>
                        Crítico inferior:
                        ${fmt(faixa.limite_critico_inferior, ind.casas)}
                    </span>

                    <span>
                        Ideal:
                        ${fmt(faixa.ideal_minimo, ind.casas)}
                        a
                        ${fmt(faixa.ideal_maximo, ind.casas)}
                    </span>

                    <span>
                        Crítico superior:
                        ${fmt(faixa.limite_critico_superior, ind.casas)}
                    </span>
                </div>

            </article>
        `;
    });

    html += '</div>';

    // =================================================
    // RESUMO POR FAZENDA
    // =================================================

    html += `
        <div class="titulo-graficos">
            <h2>Resumo por fazenda</h2>

            <p>
                Quantidade de avaliações e talhões avaliados
                em cada fazenda.
            </p>
        </div>

        <div class="table-wrap">
            <table>
                <thead>
                    <tr>
                        <th>Fazenda</th>
                        <th>Talhões avaliados</th>
                        <th>Avaliações</th>
                        <th>Gemas viáveis (média)</th>
                    </tr>
                </thead>

                <tbody>
    `;

    const fazendasOrdenadas = Object.entries(gruposFazenda).sort(
        (a, b) => a[0].localeCompare(b[0], 'pt-BR')
    );

    fazendasOrdenadas.forEach(([nome, itens]) => {
        const talhoes = new Set(
            itens.map(x => x.talhao_id || x.codigo_talhao)
        );

        html += `
            <tr>
                <td>${esc(nome)}</td>
                <td>${talhoes.size}</td>
                <td>${itens.length}</td>
                <td>${fmt(media(itens.map(valorGemasViaveis)), 0)}</td>
            </tr>
        `;
    });

    if (!fazendasOrdenadas.length) {
        html += `
            <tr>
                <td colspan="4" class="empty">
                    Nenhuma avaliação encontrada.
                </td>
            </tr>
        `;
    }

    html += `
                </tbody>
            </table>
        </div>
    `;

    // =================================================
    // RESUMO POR TALHÃO
    // =================================================

    html += `
        <div class="titulo-graficos">
            <h2>Resumo por talhão</h2>

            <p>
                Médias calculadas a partir das avaliações
                de cada talhão.
            </p>
        </div>

        <div class="table-wrap">
            <table>
                <thead>
                    <tr>
                        <th>Fazenda</th>
                        <th>Bloco</th>
                        <th>Talhão</th>
                        <th>Avaliações</th>
                        <th>Gemas viáveis</th>
                        <th>Espaçamento</th>
                        <th>Cobrição</th>
                        <th>Profundidade</th>
                    </tr>
                </thead>

                <tbody>
    `;

    Object.values(gruposTalhao).forEach(itens => {
        const primeiro = itens[0];

        const fazenda =
            primeiro.nome_fazenda ||
            talhao(primeiro.talhao_id)?.nome_fazenda ||
            '—';

        html += `
            <tr>
                <td>${esc(fazenda)}</td>
                <td>${esc(primeiro.codigo_bloco)}</td>
                <td>${esc(primeiro.codigo_talhao)}</td>
                <td>${itens.length}</td>
                <td>${fmt(media(itens.map(valorGemasViaveis)), 0)}</td>
                <td>${fmt(media(itens.map(x => x.espacamento_m)), 3)}</td>
                <td>${fmt(media(itens.map(x => x.cobricao_cm)))}</td>
                <td>${fmt(media(itens.map(x => x.profundidade_sulco_cm)))}</td>
            </tr>
        `;
    });

    if (!Object.keys(gruposTalhao).length) {
        html += `
            <tr>
                <td colspan="8" class="empty">
                    Nenhum talhão avaliado.
                </td>
            </tr>
        `;
    }

    html += '</tbody></table></div>';

    area.innerHTML = html;

    // =================================================
    // TABELA DETALHADA DAS AVALIAÇÕES
    // =================================================

    const tabela = document.getElementById('relatorio-linhas');

    if (tabela) {
        tabela.innerHTML = registros.map(x =>
            '<tr>' +
            '<td>' + esc(x.data_avaliacao) + '</td>' +
            '<td>' + esc(x.codigo_bloco) + ' / ' + esc(x.codigo_talhao) + '</td>' +
            '<td>' + esc(x.tipo_plantio) + '</td>' +
            '<td>' + fmt(x.profundidade_sulco_cm) + '</td>' +
            '<td>' + fmt(x.espacamento_m, 3) + '</td>' +
            '<td>' + fmt(x.cobricao_cm) + '</td>' +
            '<td>' + fmt(x.gemas_totais, 0) + '</td>' +
            '<td>' + fmt(x.gemas_danos_mecanicos, 0) + '</td>' +
            '<td>' + fmt(x.gemas_danos_broca, 0) + '</td>' +
            '<td>' + fmt(valorGemasViaveis(x), 0) + '</td>' +
            '<td>' + fmt(x.peso_kg) + '</td>' +
            '</tr>'
        ).join('') ||
        '<tr><td colspan="11" class="empty">Nenhum registro encontrado.</td></tr>';
    }
}

// =====================================================
// MAPA DE CALOR
// =====================================================

function heat(r) {
    const e = document.getElementById('heatmap');

    if (!e) return;

    const pontos = r.filter(x =>
        numero(x.latitude) !== null &&
        numero(x.longitude) !== null
    );

    const contador = document.getElementById('pontos-mapa');

    if (contador) {
        contador.textContent =
            pontos.length + ' pontos georreferenciados';
    }

    if (!pontos.length) {
        e.innerHTML =
            '<div class="empty">Sem avaliações georreferenciadas.</div>';

        return;
    }

    const latitudes = pontos.map(x => Number(x.latitude));
    const longitudes = pontos.map(x => Number(x.longitude));

    const minLat = Math.min(...latitudes);
    const maxLat = Math.max(...latitudes);
    const minLon = Math.min(...longitudes);
    const maxLon = Math.max(...longitudes);

    const dy = maxLat - minLat || 0.00001;
    const dx = maxLon - minLon || 0.00001;

    const dots = pontos.map(x => {
        const xx =
            30 + (Number(x.longitude) - minLon) / dx * 940;

        const yy =
            30 + (maxLat - Number(x.latitude)) / dy * 440;

        const viaveis = valorGemasViaveis(x);
        const total = numero(x.gemas_totais);

        const percentual =
            total && viaveis !== null
                ? viaveis / total
                : 0;

        const cor = percentual >= .8
            ? '#4ade80'
            : percentual >= .6
                ? '#facc15'
                : '#f87171';

        return (
            '<circle cx="' + xx + '" cy="' + yy + '" r="19" fill="' + cor + '" opacity=".25"/>' +
            '<circle cx="' + xx + '" cy="' + yy + '" r="7" fill="' + cor + '">' +
            '<title>' + esc(x.codigo_talhao) +
            ' | viáveis: ' + fmt(viaveis, 0) +
            '</title></circle>'
        );
    }).join('');

    e.innerHTML =
        '<svg viewBox="0 0 1000 500">' +
        '<defs><pattern id="g" width="40" height="40" patternUnits="userSpaceOnUse">' +
        '<path d="M40 0H0V40" fill="none" stroke="#8ab79a" stroke-opacity=".15"/>' +
        '</pattern></defs>' +
        '<rect width="1000" height="500" fill="url(#g)"/>' +
        dots +
        '</svg>';
}

// =====================================================
// EXPORTAÇÃO CSV
// =====================================================

async function csv() {
    const r = await rows();

    const keys = [
        'data_avaliacao',
        'codigo_bloco',
        'codigo_talhao',
        'tipo_plantio',
        'profundidade_sulco_cm',
        'espacamento_m',
        'cobricao_cm',
        'gemas_totais',
        'gemas_danos_mecanicos',
        'gemas_danos_broca',
        'gemas_viaveis',
        'peso_kg',
        'latitude',
        'longitude'
    ];

    const cabecalhos = [
        'Data',
        'Bloco',
        'Talhão',
        'Plantio',
        'Sulco cm',
        'Espaçamento m',
        'Cobrição cm',
        'Gemas totais',
        'Danos mecânicos',
        'Danos broca',
        'Gemas viáveis',
        'Peso kg',
        'Latitude',
        'Longitude'
    ];

    const conteudo = [
        cabecalhos,
        ...r.map(x =>
            keys.map(k =>
                k === 'gemas_viaveis'
                    ? (valorGemasViaveis(x) ?? '')
                    : (x[k] ?? '')
            )
        )
    ].map(a =>
        a.map(v =>
            '"' + String(v).replace(/"/g, '""') + '"'
        ).join(';')
    ).join('\r\n');

    const a = document.createElement('a');

    a.href = URL.createObjectURL(
        new Blob(['\ufeff' + conteudo], {
            type: 'text/csv;charset=utf-8'
        })
    );

    a.download = 'relatorio_plantio.csv';
    a.click();

    URL.revokeObjectURL(a.href);
}

// =====================================================
// FUNÇÕES DISPONÍVEIS
// =====================================================

window.PlantioAI = {
    submit,
    csv,
    refresh
};

// =====================================================
// INICIALIZAÇÃO DA PÁGINA
// =====================================================

document.addEventListener('DOMContentLoaded', () => {
    const f = document.getElementById('form-avaliacao');

    if (f) {
        f.addEventListener('submit', submit);
    }

    const d = document.getElementById('data_avaliacao');

    if (d) {
        d.value = new Date().toISOString().slice(0, 10);
    }

    init().catch(e => {
        console.error('Erro ao iniciar Plantio:', e);
        status(e.message || String(e), 'error');

        const painel = document.getElementById('painel-geral');

        if (painel) {
            painel.innerHTML =
                '<div class="status error">' +
                'Erro ao carregar o painel: ' +
                esc(e.message || String(e)) +
                '</div>';
        }
    });
});

})();
