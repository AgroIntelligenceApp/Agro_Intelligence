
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
        let r = indexedDB.open(DB, 1);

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
    let d = await openDB();

    return new Promise((ok, no) => {
        let r = d.transaction(STORE).objectStore(STORE).get(k);
        r.onsuccess = () => ok(r.result?.value ?? null);
        r.onerror = () => no(r.error);
    });
}

async function put(k, v) {
    let d = await openDB();

    return new Promise((ok, no) => {
        let r = d.transaction(STORE, 'readwrite')
            .objectStore(STORE)
            .put({ key: k, value: v });

        r.onsuccess = () => ok();
        r.onerror = () => no(r.error);
    });
}

async function all() {
    let d = await openDB();

    return new Promise((ok, no) => {
        let r = d.transaction(STORE).objectStore(STORE).getAll();
        r.onsuccess = () => ok(r.result.map(x => x.value));
        r.onerror = () => no(r.error);
    });
}

// =====================================================
// INTERFACE
// =====================================================

function status(m, t = '') {
    let e = document.getElementById('status');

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
        throw new Error(
            'Cliente não identificado. O WhatsApp do login não encontrou vínculo nas tabelas usuarios ou clientes.'
        );
    }

    const { data: cliente, error: erroPermissao } = await sb
        .from('clientes')
        .select('id, nome, mod_qualidade')
        .eq('id', clienteId)
        .single();

    if (erroPermissao) {
        throw new Error('Não foi possível validar o cadastro do cliente: ' + erroPermissao.message);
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
            throw new Error('Faça login na plataforma com internet antes de iniciar a coleta offline.');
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
            throw new Error('Contexto do cliente ainda não armazenado. Abra os lançamentos com internet antes de ir ao campo.');
        }

        ctx = cached;
    }

    const nome = document.getElementById('cliente-nome');
    if (nome) nome.textContent = ctx.nome || '';

    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    updateBadge();
    await sync();
    await refresh();

    window.addEventListener('online', async () => {
        try {
            await init();
            status('Conexão restabelecida. Dados atualizados.', 'ok');
        } catch (e) {
            status(e.message, 'error');
        }
    });

    status('Cliente identificado. Lançamentos disponíveis.', 'ok');
}

// =====================================================
// TALHÕES
// =====================================================

function talhao(id) {
    return ctx?.talhoes?.find(t => t.id === id);
}

function fillTalhoes() {
    let s = document.getElementById('talhao_id');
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
                    : 'Não foi possível obter GPS. Verifique a localização e tente novamente.'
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

    let f = e.currentTarget;
    let fd = new FormData(f);
    let t = talhao(fd.get('talhao_id'));

    if (!t) return status('Selecione o talhão.', 'error');

    const total = +fd.get('gemas_totais');
    const mec = +fd.get('gemas_danos_mecanicos');
    const broca = +fd.get('gemas_danos_broca');

    if (mec + broca > total) {
        return status('Danos não podem superar o total de gemas.', 'error');
    }

    let b = f.querySelector('[type=submit]');
    b.disabled = true;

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
            profundidade_sulco_cm: +fd.get('profundidade_sulco_cm'),
            espacamento_m: +fd.get('espacamento_m'),
            cobricao_cm: +fd.get('cobricao_cm'),
            gemas_totais: total,
            gemas_danos_mecanicos: mec,
            gemas_danos_broca: broca,
            peso_kg: +fd.get('peso_kg'),
            latitude: p.latitude,
            longitude: p.longitude,
            __pending: true
        };

        await put('av:' + x.local_id, x);

        f.reset();

        document.getElementById('data_avaliacao').value =
            new Date().toISOString().slice(0, 10);

        status(
            navigator.onLine
                ? 'Avaliação salva localmente. Sincronizando…'
                : 'Avaliação salva neste aparelho. Será enviada quando houver internet.',
            'ok'
        );

        await sync();
        await refresh();

    } catch (err) {
        status(err.message || String(err), 'error');

    } finally {
        b.disabled = false;
        await updateBadge();
    }
}

// =====================================================
// INDICADOR DE SINCRONIZAÇÃO
// =====================================================

async function updateBadge() {
    const e = document.getElementById('sync-count');

    if (e) {
        const n = (await all()).filter(x => x?.__pending).length;
        e.textContent = n + ' pendente(s)';
        e.className = 'pill ' + (n ? 'pending' : '');
    }
}

// =====================================================
// SINCRONIZAÇÃO COM SUPABASE
// =====================================================

async function sync() {
    if (!sb || !navigator.onLine || !ctx) return;

    const pend = (await all()).filter(x =>
        x?.__pending && x.cliente_id === ctx.cliente_id
    );

    for (const x of pend) {
        let p = { ...x };
        delete p.__pending;

        const { error } = await sb
            .from('avaliacoes_plantio')
            .upsert(p, { onConflict: 'local_id' });

        if (error) {
            status('Registro preservado no aparelho. Falha ao sincronizar: ' + error.message, 'warn');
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
        x?.local_id && x.cliente_id === ctx.cliente_id
    );

    if (!sb || !navigator.onLine) return local;

    const { data, error } = await sb
        .from('avaliacoes_plantio')
        .select('*')
        .eq('cliente_id', ctx.cliente_id)
        .order('data_avaliacao', { ascending: false })
        .limit(5000);

    if (error) {
        status('Exibindo registros locais: ' + error.message, 'warn');
        return local;
    }

    const m = new Map((data || []).map(x => [x.local_id, x]));

    local.forEach(x => {
        if (x.__pending || !m.has(x.local_id)) m.set(x.local_id, x);
    });

    return [...m.values()];
}

// =====================================================
// CÁLCULOS GERAIS
// =====================================================

function avg(a, k) {
    let v = a
        .map(x => x[k])
        .filter(x => x !== null && x !== undefined && x !== '')
        .map(Number)
        .filter(Number.isFinite);

    return v.length ? v.reduce((s, n) => s + n, 0) / v.length : 0;
}

function fmt(n, d = 2) {
    return Number(n || 0).toLocaleString('pt-BR', {
        minimumFractionDigits: d,
        maximumFractionDigits: d
    });
}

function valorGemasViaveis(x) {
    if (x.gemas_viaveis !== null && x.gemas_viaveis !== undefined) {
        return Number(x.gemas_viaveis);
    }

    return Number(x.gemas_totais || 0) -
        Number(x.gemas_danos_mecanicos || 0) -
        Number(x.gemas_danos_broca || 0);
}

// =====================================================
// ATUALIZAÇÃO DAS TELAS
// =====================================================

async function refresh() {
    if (!ctx) return;

    let r = await rows();
    let page = document.body.dataset.page;

    if (page === 'lancamentos') {
        fillTalhoes();

        let e = document.getElementById('recentes');

        if (e) {
            e.innerHTML = r.slice(0, 8).map(x =>
                '<tr>' +
                '<td>' + esc(x.data_avaliacao) + '</td>' +
                '<td>' + esc(x.codigo_bloco) + ' / ' + esc(x.codigo_talhao) + '</td>' +
                '<td>' + esc(x.tipo_plantio) + '</td>' +
                '<td>' + valorGemasViaveis(x) + '</td>' +
                '<td>' +
                (x.__pending
                    ? '<span class="pill pending">Pendente</span>'
                    : '<span class="pill">Sincronizada</span>') +
                '</td></tr>'
            ).join('') ||
            '<tr><td colspan="5" class="empty">Nenhuma avaliação.</td></tr>';
        }
    }

    if (page === 'resumo') summary(r);
    if (page === 'relatorios') await report(r);
    if (page === 'mapa') heat(r);

    await updateBadge();
}

// =====================================================
// RESUMO POR TALHÃO
// =====================================================

function summary(r) {
    let g = {};

    r.forEach(x => (g[x.talhao_id] ??= []).push(x));

    let e = document.getElementById('resumo-talhoes');

    if (e) {
        e.innerHTML = Object.values(g).map(a =>
            '<tr>' +
            '<td>' + esc(a[0].codigo_bloco) + ' / ' + esc(a[0].codigo_talhao) + '</td>' +
            '<td>' + a.length + '</td>' +
            '<td>' + fmt(avg(a, 'profundidade_sulco_cm')) + ' cm</td>' +
            '<td>' + fmt(avg(a, 'espacamento_m'), 3) + ' m</td>' +
            '<td>' + fmt(avg(a, 'cobricao_cm')) + ' cm</td>' +
            '<td>' + fmt(avg(a, 'gemas_totais'), 0) + '</td>' +
            '<td>' + fmt(
                avg(a, 'gemas_viaveis') ||
                avg(a, 'gemas_totais') -
                avg(a, 'gemas_danos_mecanicos') -
                avg(a, 'gemas_danos_broca'), 0
            ) + '</td>' +
            '<td>' + fmt(avg(a, 'peso_kg')) + ' kg</td>' +
            '</tr>'
        ).join('') ||
        '<tr><td colspan="8" class="empty">Sem avaliações registradas.</td></tr>';
    }

    [
        ['total-avaliacoes', r.length],
        ['total-talhoes', Object.keys(g).length],
        ['total-pendentes', r.filter(x => x.__pending).length]
    ].forEach(([id, v]) => {
        let n = document.getElementById(id);
        if (n) n.textContent = v;
    });
}

// =====================================================
// RELATÓRIOS - GRÁFICOS COM CINCO FAIXAS
// =====================================================

async function report(r) {
    let sel = document.getElementById('filtro-talhao');

    if (sel && !sel.dataset.ready) {
        sel.innerHTML =
            '<option value="">Todos os talhões</option>' +
            (ctx.talhoes || []).map(t =>
                '<option value="' + esc(t.id) + '">' +
                esc(t.codigo_bloco + ' / ' + t.codigo_talhao) +
                '</option>'
            ).join('');

        sel.dataset.ready = '1';
    }

    const filtro = sel?.value || '';
    const registros = r.filter(x => !filtro || x.talhao_id === filtro);

    // Busca as faixas definidas pelo cliente
    let faixas = [];
    let erroFaixas = null;

    if (sb && navigator.onLine) {
        const resposta = await sb
            .from('qualidade_faixas')
            .select('indicador, limite_critico_inferior, ideal_minimo, ideal_maximo, limite_critico_superior, ativo')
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

    const indicadores = [
        {
            id: 'gemas_totais',
            nome: 'Gemas totais',
            unidade: 'gemas',
            valor: x => x.gemas_totais
        },
        {
            id: 'gemas_viaveis',
            nome: 'Gemas viáveis',
            unidade: 'gemas',
            valor: valorGemasViaveis
        },
        {
            id: 'espacamento',
            nome: 'Espaçamento',
            unidade: 'm',
            valor: x => x.espacamento_m
        },
        {
            id: 'cobricao',
            nome: 'Cobrição',
            unidade: 'cm',
            valor: x => x.cobricao_cm
        },
        {
            id: 'profundidade_sulco',
            nome: 'Profundidade do sulco',
            unidade: 'cm',
            valor: x => x.profundidade_sulco_cm
        }
    ];

    function media(valores) {
        const validos = valores
            .filter(v => v !== null && v !== undefined && v !== '')
            .map(Number)
            .filter(Number.isFinite);

        return validos.length
            ? validos.reduce((a, b) => a + b, 0) / validos.length
            : null;
    }

    function limitesValidos(f) {
        if (!f) return false;

        const ci = Number(f.limite_critico_inferior);
        const imin = Number(f.ideal_minimo);
        const imax = Number(f.ideal_maximo);
        const cs = Number(f.limite_critico_superior);

        return [ci, imin, imax, cs].every(Number.isFinite) &&
            ci < imin && imin <= imax && imax < cs;
    }

    function classificar(valor, f) {
        const ci = Number(f.limite_critico_inferior);
        const imin = Number(f.ideal_minimo);
        const imax = Number(f.ideal_maximo);
        const cs = Number(f.limite_critico_superior);

        if (valor < ci) return 'Crítico inferior';
        if (valor < imin) return 'Atenção';
        if (valor <= imax) return 'Ideal';
        if (valor <= cs) return 'Atenção';
        return 'Crítico superior';
    }

    // Posiciona a média na escala de cinco segmentos.
    // Cada segmento representa uma das cinco classificações.
    function posicaoMarcador(valor, f) {
        const ci = Number(f.limite_critico_inferior);
        const imin = Number(f.ideal_minimo);
        const imax = Number(f.ideal_maximo);
        const cs = Number(f.limite_critico_superior);

        const amplitude = Math.max(cs - ci, 0.000001);
        const extensao = amplitude * 0.5;

        let p;

        if (valor < ci) {
            p = 20 * Math.max(0, 1 - (ci - valor) / extensao);
        } else if (valor < imin) {
            p = 20 * (valor - ci) / Math.max(imin - ci, 0.000001) + 20;
        } else if (valor <= imax) {
            p = 20 * (valor - imin) / Math.max(imax - imin, 0.000001) + 40;
        } else if (valor <= cs) {
            p = 20 * (valor - imax) / Math.max(cs - imax, 0.000001) + 60;
        } else {
            p = 80 + 20 * Math.min(1, (valor - cs) / extensao);
        }

        return Math.max(1, Math.min(99, p));
    }

    function graficoIndicador(ind, valor, faixa) {
        if (valor === null) {
            return '<div class="empty">Sem dados para este indicador.</div>';
        }

        if (!faixa) {
            return '<div class="status warn">Faixa ainda não configurada pelo cliente.</div>';
        }

        if (!limitesValidos(faixa)) {
            return '<div class="status warn">Os limites deste indicador precisam ser revisados na configuração de faixas.</div>';
        }

        const classificacao = classificar(valor, faixa);
        const pos = posicaoMarcador(valor, faixa);

        let corStatus = '#fca5a5';

        if (classificacao === 'Ideal') corStatus = '#86efac';
        if (classificacao === 'Atenção') corStatus = '#fcd34d';

        const cores = [
            '#d94848',
            '#e9a23b',
            '#35a66f',
            '#e9a23b',
            '#d94848'
        ];

        return `
            <div class="indicador-grafico">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:18px">
                    <strong>${ind.nome}</strong>
                    <strong style="font-size:1.15rem">${fmt(valor, 2)} ${ind.unidade}</strong>
                </div>

                <div style="position:relative;padding-top:21px">
                    <div style="
                        position:absolute;
                        left:${pos}%;
                        top:0;
                        transform:translateX(-50%);
                        white-space:nowrap;
                        font-size:12px;
                        font-weight:800;
                        color:var(--text, #fff);
                    ">▼ ${fmt(valor, 2)}</div>

                    <div style="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:3px;height:18px">
                        ${cores.map((cor, i) => `
                            <div style="
                                background:${cor};
                                border-radius:${i === 0 ? '6px 0 0 6px' : i === 4 ? '0 6px 6px 0' : '2px'};
                            "></div>
                        `).join('')}
                    </div>

                    <div style="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:3px;text-align:center;margin-top:7px">
                        <span style="font-size:10px;color:#fca5a5">Crítico</span>
                        <span style="font-size:10px;color:#fcd34d">Atenção</span>
                        <span style="font-size:10px;color:#86efac;font-weight:800">Ideal</span>
                        <span style="font-size:10px;color:#fcd34d">Atenção</span>
                        <span style="font-size:10px;color:#fca5a5">Crítico</span>
                    </div>
                </div>

                <div style="margin-top:13px;font-size:11px;line-height:1.7;color:var(--muted,#a8c2b2)">
                    Crítico inferior: ${fmt(faixa.limite_critico_inferior, 2)}<br>
                    Ideal: ${fmt(faixa.ideal_minimo, 2)} a ${fmt(faixa.ideal_maximo, 2)}<br>
                    Crítico superior: ${fmt(faixa.limite_critico_superior, 2)}
                </div>

                <div style="margin-top:9px;font-size:13px;font-weight:800;color:${corStatus}">
                    Classificação: ${classificacao}
                </div>
            </div>
        `;
    }

    // Agrupa as avaliações por talhão
    const grupos = {};

    registros.forEach(x => {
        const chave = x.talhao_id || (x.codigo_bloco + '-' + x.codigo_talhao);
        (grupos[chave] ||= []).push(x);
    });

    let html = `
        <section id="graficos-classificacao" style="margin:0 0 22px">
            <div style="margin-bottom:16px">
                <h2 style="margin:0 0 6px">Classificação da qualidade do plantio</h2>
                <p class="sub" style="margin:0">
                    Média das avaliações por talhão, comparada com as cinco faixas configuradas pelo cliente.
                </p>
            </div>
    `;

    if (erroFaixas) {
        html += `
            <div class="status warn" style="margin-bottom:14px">
                Não foi possível carregar as faixas configuradas: ${esc(erroFaixas.message)}
            </div>
        `;
    }

    const listaGrupos = Object.values(grupos);

    if (!listaGrupos.length) {
        html += '<div class="empty">Nenhuma avaliação encontrada para os filtros selecionados.</div>';
    }

    listaGrupos.forEach(a => {
        const primeiro = a[0];

        const nomeFazenda = primeiro.nome_fazenda ||
            ctx.talhoes?.find(t => t.id === primeiro.talhao_id)?.nome_fazenda ||
            '';

        html += `
            <article style="
                background:rgba(255,255,255,.035);
                border:1px solid var(--line, rgba(255,255,255,.12));
                border-radius:15px;
                padding:17px;
                margin-bottom:16px;
                break-inside:avoid;
            ">
                <div style="
                    display:flex;
                    justify-content:space-between;
                    align-items:center;
                    gap:10px;
                    flex-wrap:wrap;
                    border-bottom:1px solid var(--line, rgba(255,255,255,.12));
                    padding-bottom:12px;
                ">
                    <div>
                        <strong style="font-size:1.05rem">
                            Bloco ${esc(primeiro.codigo_bloco)} / Talhão ${esc(primeiro.codigo_talhao)}
                        </strong>
                        ${nomeFazenda ? `<div class="sub" style="font-size:12px;margin-top:4px">${esc(nomeFazenda)}</div>` : ''}
                        <div class="sub" style="font-size:12px;margin-top:4px">
                            Média calculada a partir de ${a.length} avaliação(ões)
                        </div>
                    </div>
                    <span class="pill">${a.length} pontos</span>
                </div>

                <div style="
                    display:grid;
                    grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));
                    gap:14px;
                    margin-top:14px;
                ">
                    ${indicadores.map(ind => {
                        const valor = media(a.map(ind.valor));

                        return `
                            <div style="
                                padding:14px;
                                background:rgba(0,0,0,.13);
                                border:1px solid var(--line, rgba(255,255,255,.12));
                                border-radius:12px;
                            ">
                                ${graficoIndicador(ind, valor, configuracoes[ind.id])}
                            </div>
                        `;
                    }).join('')}
                </div>
            </article>
        `;
    });

    html += '</section>';

    // Insere os gráficos antes da tabela detalhada
    let area = document.getElementById('graficos-classificacao');

    if (!area) {
        const tabela = document.querySelector('.table-wrap');

        if (tabela) {
            tabela.insertAdjacentHTML('beforebegin', html);
        }
    } else {
        area.outerHTML = html;
    }

    // Mantém a tabela detalhada de avaliações
    let e = document.getElementById('relatorio-linhas');

    if (e) {
        e.innerHTML = registros.map(x =>
            '<tr>' +
            '<td>' + esc(x.data_avaliacao) + '</td>' +
            '<td>' + esc(x.codigo_bloco) + ' / ' + esc(x.codigo_talhao) + '</td>' +
            '<td>' + esc(x.tipo_plantio) + '</td>' +
            '<td>' + fmt(x.profundidade_sulco_cm) + '</td>' +
            '<td>' + fmt(x.espacamento_m, 3) + '</td>' +
            '<td>' + fmt(x.cobricao_cm) + '</td>' +
            '<td>' + (x.gemas_totais ?? '') + '</td>' +
            '<td>' + (x.gemas_danos_mecanicos ?? '') + '</td>' +
            '<td>' + (x.gemas_danos_broca ?? '') + '</td>' +
            '<td>' + valorGemasViaveis(x) + '</td>' +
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
    let e = document.getElementById('heatmap');
    if (!e) return;

    let p = r.filter(x =>
        Number.isFinite(+x.latitude) &&
        Number.isFinite(+x.longitude)
    );

    let c = document.getElementById('pontos-mapa');
    if (c) c.textContent = p.length + ' pontos georreferenciados';

    if (!p.length) {
        e.innerHTML = '<div class="empty">Sem avaliações georreferenciadas.</div>';
        return;
    }

    let la = p.map(x => +x.latitude);
    let lo = p.map(x => +x.longitude);

    let a = Math.min(...la);
    let b = Math.max(...la);
    let c1 = Math.min(...lo);
    let d = Math.max(...lo);

    let dy = b - a || .00001;
    let dx = d - c1 || .00001;

    let dots = p.map(x => {
        let xx = 30 + (+x.longitude - c1) / dx * 940;
        let yy = 30 + (b - +x.latitude) / dy * 440;

        let v = valorGemasViaveis(x);
        let pct = x.gemas_totais ? v / x.gemas_totais : 0;

        let col = pct >= .8
            ? '#4ade80'
            : pct >= .6
                ? '#facc15'
                : '#f87171';

        return (
            '<circle cx="' + xx + '" cy="' + yy + '" r="19" fill="' + col + '" opacity=".25"/>' +
            '<circle cx="' + xx + '" cy="' + yy + '" r="7" fill="' + col + '">' +
            '<title>' + esc(x.codigo_talhao) + ' | viáveis: ' + v + '</title></circle>'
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
    let r = await rows();

    let keys = [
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

    let h = [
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

    let conteudo = [h, ...r.map(x =>
        keys.map(k => k === 'gemas_viaveis' ? valorGemasViaveis(x) : (x[k] ?? ''))
    )].map(a =>
        a.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(';')
    ).join('\r\n');

    let a = document.createElement('a');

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
// FUNÇÕES DISPONÍVEIS PARA AS TELAS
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
    let f = document.getElementById('form-avaliacao');

    if (f) {
        f.addEventListener('submit', submit);
    }

    let d = document.getElementById('data_avaliacao');

    if (d) {
        d.value = new Date().toISOString().slice(0, 10);
    }

    document
        .getElementById('filtro-talhao')
        ?.addEventListener('change', refresh);

    init().catch(e => {
        console.error('Erro ao iniciar Plantio:', e);
        status(e.message || String(e), 'error');
    });
});

})();
