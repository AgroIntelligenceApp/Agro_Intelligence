
(function () {
'use strict';

const URL_SB = window.AGRO_CONFIG.SUPABASE_URL;
const KEY_SB = 'sb_publishable_VlVmDrL1fusCD8SCmhHMKA_Y37An3Ic';

const DB = 'agro_intelligence_offline';
const STORE = 'dados';

let sb = null;
let ctx = null;
let safrasPorId = {};
let filtroSafraAtual = 'todas';
let filtroTipoPlantioAtual = 'todos';
let registrosRelatorio = [];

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
            .objectStore(STORE).put({ key:k, value:v });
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

function status(m, t = '') {
    const e = document.getElementById('status');
    if (e) {
        e.textContent = m;
        e.className = 'status ' + t;
    }
}

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({
        '&':'&amp;', '<':'&lt;', '>':'&gt;',
        '"':'&quot;', "'":'&#39;'
    }[c]));
}

function numero(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

function fmt(n, d = 2) {
    if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—';
    return Number(n).toLocaleString('pt-BR', {
        minimumFractionDigits:d,
        maximumFractionDigits:d
    });
}

function media(valores) {
    const validos = valores.map(numero).filter(v => v !== null);
    return validos.length
        ? validos.reduce((a,b) => a+b,0) / validos.length
        : null;
}

async function identificarCliente(session) {
    const email = session.user.email || '';
    const whatsapp = email.replace('@app.ndvi', '').trim();

    if (!whatsapp) {
        throw new Error('Não foi possível obter o WhatsApp do usuário autenticado.');
    }

    let clienteId = null;
    let nomeUsuario = 'Cliente';

    const { data:usuario, error:erroUsuario } = await sb
        .from('usuarios')
        .select('cliente_id,nome')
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
        const { data:clienteDireto, error:erroCliente } = await sb
            .from('clientes')
            .select('id,nome')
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

    const { data:cliente, error:erroPermissao } = await sb
        .from('clientes')
        .select('id,nome,mod_qualidade')
        .eq('id', clienteId)
        .single();

    if (erroPermissao) {
        throw new Error('Não foi possível validar o cadastro: ' + erroPermissao.message);
    }

    if (!cliente) throw new Error('Cadastro do cliente não encontrado.');

    if (cliente.mod_qualidade !== true) {
        throw new Error('Módulo Qualidade Agrícola não habilitado para este cliente.');
    }

    return {
        cliente_id:cliente.id,
        nome:cliente.nome || nomeUsuario
    };
}

/* =========================================================
   SAFRAS
   ========================================================= */

async function carregarSafras() {
    let lista = Array.isArray(ctx?.safras) ? ctx.safras : [];

    if (sb && navigator.onLine) {
        const { data, error } = await sb
            .from('safras')
            .select('id,nome,ativa')
            .eq('cliente_id', ctx.cliente_id)
            .order('nome');

        if (error) {
            console.warn('Erro ao carregar safras:', error.message);
            status('Não foi possível carregar os nomes das safras: ' + error.message, 'warn');
        } else {
            lista = data || [];
            ctx.safras = lista;
            await put('contexto', ctx);
        }
    }

    safrasPorId = {};
    lista.forEach(s => {
        if (s?.id) safrasPorId[s.id] = s.nome || 'Safra sem nome';
    });
}

function nomeSafra(x) {
    if (!x?.safra_id) return 'Sem safra vinculada';
    return safrasPorId[x.safra_id] || 'Safra não identificada';
}

function atualizarFiltroSafra(registros) {
    const select = document.getElementById('filtro-safra');
    if (!select) return;

    const valorAnterior = filtroSafraAtual;
    const temSemSafra = registros.some(x => !x.safra_id);

    const opcoes = [
        '<option value="todas">Todas as safras</option>',
        ...Object.entries(safrasPorId)
            .sort((a,b) => a[1].localeCompare(b[1], 'pt-BR'))
            .map(([id,nome]) =>
                '<option value="' + esc(id) + '">' + esc(nome) + '</option>'
            )
    ];

    if (temSemSafra) {
        opcoes.push('<option value="sem_safra">Sem safra vinculada</option>');
    }

    select.innerHTML = opcoes.join('');

    const existe = Array.from(select.options).some(o => o.value === valorAnterior);
    filtroSafraAtual = existe ? valorAnterior : 'todas';
    select.value = filtroSafraAtual;

    atualizarInfoFiltros();
}

function atualizarInfoFiltros() {
    const info = document.getElementById('filtro-safra-info');
    if (!info) return;

    const nomeSafra = filtroSafraAtual === 'todas'
        ? 'Todas as safras'
        : filtroSafraAtual === 'sem_safra'
            ? 'Sem safra vinculada'
            : (safrasPorId[filtroSafraAtual] || 'Safra selecionada');

    const nomeTipo = filtroTipoPlantioAtual === 'todos'
        ? 'Todos os tipos'
        : filtroTipoPlantioAtual;

    info.textContent = 'Exibindo: ' + nomeSafra + ' · ' + nomeTipo;
}

function filtrarRegistrosSafra(registros) {
    if (filtroSafraAtual === 'todas') return registros;

    if (filtroSafraAtual === 'sem_safra') {
        return registros.filter(x => !x.safra_id);
    }

    return registros.filter(x => x.safra_id === filtroSafraAtual);
}

function filtrarRegistrosRelatorio(registros) {
    let filtrados = filtrarRegistrosSafra(registros);

    if (filtroTipoPlantioAtual !== 'todos') {
        const tipoSelecionado = filtroTipoPlantioAtual
            .trim()
            .toLocaleLowerCase('pt-BR');

        filtrados = filtrados.filter(x =>
            String(x.tipo_plantio || '')
                .trim()
                .toLocaleLowerCase('pt-BR') === tipoSelecionado
        );
    }

    return filtrados;
}

/* =========================================================
   INICIALIZAÇÃO
   ========================================================= */

async function init() {
    const cached = await get('contexto');

    if (!window.supabase) {
        throw new Error('Biblioteca Supabase não carregada.');
    }

    sb = window.supabase.createClient(URL_SB, KEY_SB, {
        auth:{
            persistSession:true,
            autoRefreshToken:true,
            detectSessionInUrl:true
        }
    });

    const {
        data:{session},
        error:erroSessao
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

        const { data:talhoes, error:erroTalhoes } = await sb
            .from('talhoes')
            .select('id,codigo_talhao,codigo_bloco,nome_fazenda,area_hectares,geom')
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

    await carregarSafras();

    const nome = document.getElementById('cliente-nome');
    if (nome) nome.textContent = ctx.nome || '';

    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    await refresh();
    status('Avaliações e painel carregados.', 'ok');

    sync()
        .then(async () => {
            await refresh();
            status('Avaliações e painel atualizados.', 'ok');
        })
        .catch(e => {
            console.error('Erro na sincronização em segundo plano:', e);
            status('Painel carregado. Sincronização pendente: ' + (e.message || String(e)), 'warn');
        });

    window.addEventListener('online', async () => {
        status('Conexão restabelecida. Sincronizando dados…');
        try {
            await carregarSafras();
            await sync();
            await refresh();
            status('Conexão restabelecida. Dados atualizados.', 'ok');
        } catch (e) {
            console.error('Erro ao sincronizar após reconexão:', e);
            status('Não foi possível concluir a sincronização: ' + (e.message || String(e)), 'warn');
        }
    });
}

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
            esc([t.codigo_bloco,t.codigo_talhao].filter(Boolean).join(' / ')) +
            '</option>'
        ).join('');
}

/* =========================================================
   LANÇAMENTO E GPS
   ========================================================= */

function gps() {
    return new Promise((ok,no) => {
        if (!navigator.geolocation) {
            return no(new Error('GPS não disponível neste dispositivo.'));
        }

        navigator.geolocation.getCurrentPosition(
            p => ok({
                latitude:p.coords.latitude,
                longitude:p.coords.longitude
            }),
            e => no(new Error(
                e.code === 1
                    ? 'Permita o acesso à localização.'
                    : 'Não foi possível obter GPS. Verifique a localização.'
            )),
            { enableHighAccuracy:true, timeout:25000, maximumAge:0 }
        );
    });
}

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
            local_id:crypto.randomUUID(),
            cliente_id:ctx.cliente_id,
            talhao_id:t.id,
            codigo_bloco:t.codigo_bloco || '',
            codigo_talhao:t.codigo_talhao,
            data_avaliacao:fd.get('data_avaliacao'),
            tipo_plantio:fd.get('tipo_plantio'),
            profundidade_sulco_cm:numero(fd.get('profundidade_sulco_cm')),
            espacamento_m:numero(fd.get('espacamento_m')),
            cobricao_cm:numero(fd.get('cobricao_cm')),
            gemas_totais:total,
            gemas_danos_mecanicos:mec,
            gemas_danos_broca:broca,
            peso_kg:numero(fd.get('peso_kg')),
            latitude:p.latitude,
            longitude:p.longitude,
            __pending:true
        };

        await put('av:' + x.local_id, x);
        f.reset();

        const data = document.getElementById('data_avaliacao');
        if (data) data.value = new Date().toISOString().slice(0,10);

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
            .upsert(p, { onConflict:'local_id' });

        if (error) {
            status('Registro preservado no aparelho. Falha ao sincronizar: ' + error.message, 'warn');
            continue;
        }

        x.__pending = false;
        await put('av:' + x.local_id, x);
    }

    await updateBadge();
}

/* =========================================================
   LEITURA DOS REGISTROS
   ========================================================= */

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
            .order('data_avaliacao', { ascending:false })
            .range(inicio, fim);

        if (error) {
            status('Exibindo registros locais: ' + error.message, 'warn');
            return local;
        }

        remotos = remotos.concat(data || []);
        if (!data || data.length < tamanhoPagina) break;
    }

    const m = new Map();

    remotos.forEach((x,i) => {
        const chave = x.local_id || x.id || ('remoto-' + i);
        m.set(chave, x);
    });

    local.forEach((x,i) => {
        const chave = x.local_id || x.id || ('local-' + i);
        if (x.__pending || !m.has(chave)) m.set(chave, x);
    });

    return [...m.values()];
}

function valorGemasViaveis(x) {
    const salvo = numero(x.gemas_viaveis);
    if (salvo !== null) return salvo;

    const total = numero(x.gemas_totais);
    const mecanico = numero(x.gemas_danos_mecanicos);
    const broca = numero(x.gemas_danos_broca);

    if (total === null || mecanico === null || broca === null) return null;
    return total - mecanico - broca;
}

function valorIndicador(x,id) {
    switch (id) {
        case 'gemas_totais': return numero(x.gemas_totais);
        case 'gemas_viaveis': return valorGemasViaveis(x);
        case 'espacamento': return numero(x.espacamento_m);
        case 'cobricao': return numero(x.cobricao_cm);
        case 'profundidade_sulco': return numero(x.profundidade_sulco_cm);
        default: return null;
    }
}

/* =========================================================
   ATUALIZAÇÃO DAS TELAS
   ========================================================= */

async function refresh() {
    if (!ctx) return;

    const r = await rows();
    const page = document.body.dataset.page;

    if (page === 'lancamentos') {
        fillTalhoes();

        const e = document.getElementById('recentes');
        if (e) {
            e.innerHTML = r.slice(0,8).map(x =>
                '<tr>' +
                '<td>' + esc(x.data_avaliacao) + '</td>' +
                '<td>' + esc(x.codigo_bloco) + ' / ' + esc(x.codigo_talhao) + '</td>' +
                '<td>' + esc(x.tipo_plantio) + '</td>' +
                '<td>' + fmt(valorGemasViaveis(x),0) + '</td>' +
                '<td>' + (x.__pending
                    ? '<span class="pill pending">Pendente</span>'
                    : '<span class="pill">Sincronizada</span>') +
                '</td></tr>'
            ).join('') ||
            '<tr><td colspan="5" class="empty">Nenhuma avaliação.</td></tr>';
        }
    }

    if (page === 'resumo') summary(r);

    if (page === 'relatorios') {
        try {
            registrosRelatorio = r;
            atualizarFiltroSafra(r);
            await report(filtrarRegistrosRelatorio(r));
        } catch (e) {
            console.error('Erro ao gerar relatório:', e);
            const painel = document.getElementById('painel-geral');
            if (painel) {
                painel.innerHTML =
                    '<div class="status error">Não foi possível gerar os gráficos: ' +
                    esc(e.message || String(e)) + '</div>';
            }
        }
    }

    if (page === 'mapa') heat(r);
    await updateBadge();
}

function summary(r) {
    const grupos = {};

    r.forEach(x => {
        const chave = x.talhao_id || (x.codigo_bloco + '-' + x.codigo_talhao);
        (grupos[chave] ||= []).push(x);
    });

    const e = document.getElementById('resumo-talhoes');

    if (e) {
        e.innerHTML = Object.values(grupos).map(a =>
            '<tr>' +
            '<td>' + esc(a[0].codigo_bloco) + ' / ' + esc(a[0].codigo_talhao) + '</td>' +
            '<td>' + a.length + '</td>' +
            '<td>' + fmt(media(a.map(x => x.profundidade_sulco_cm))) + ' cm</td>' +
            '<td>' + fmt(media(a.map(x => x.espacamento_m)),3) + ' m</td>' +
            '<td>' + fmt(media(a.map(x => x.cobricao_cm))) + ' cm</td>' +
            '<td>' + fmt(media(a.map(x => x.gemas_totais)),0) + '</td>' +
            '<td>' + fmt(media(a.map(valorGemasViaveis)),0) + '</td>' +
            '<td>' + fmt(media(a.map(x => x.peso_kg))) + ' kg</td>' +
            '</tr>'
        ).join('') ||
        '<tr><td colspan="8" class="empty">Sem avaliações registradas.</td></tr>';
    }

    [
        ['total-avaliacoes',r.length],
        ['total-talhoes',Object.keys(grupos).length],
        ['total-pendentes',r.filter(x => x.__pending).length]
    ].forEach(([id,v]) => {
        const n = document.getElementById(id);
        if (n) n.textContent = v;
    });
}

/* =========================================================
   RELATÓRIO E GRÁFICOS
   ========================================================= */

async function report(registros) {
    const area = document.getElementById('painel-geral');
    if (!area) return;

    const indicadores = [
        { id:'gemas_totais', nome:'Gemas totais', unidade:'gemas', casas:0 },
        { id:'gemas_viaveis', nome:'Gemas viáveis', unidade:'gemas', casas:0 },
        { id:'espacamento', nome:'Espaçamento', unidade:'m', casas:3 },
        { id:'cobricao', nome:'Cobrição', unidade:'cm', casas:2 },
        { id:'profundidade_sulco', nome:'Profundidade do sulco', unidade:'cm', casas:2 }
    ];

    let faixas = [];
    let erroFaixas = null;

    if (sb && navigator.onLine) {
        const resposta = await sb
            .from('qualidade_faixas')
            .select('indicador,limite_critico_inferior,ideal_minimo,ideal_maximo,limite_critico_superior,ativo')
            .eq('cliente_id',ctx.cliente_id)
            .eq('modulo','plantio')
            .eq('ativo',true);

        faixas = resposta.data || [];
        erroFaixas = resposta.error;
    }

    const configuracoes = {};
    faixas.forEach(f => configuracoes[f.indicador] = f);

    function limitesValidos(f) {
        if (!f) return false;
        const ci = numero(f.limite_critico_inferior);
        const imin = numero(f.ideal_minimo);
        const imax = numero(f.ideal_maximo);
        const cs = numero(f.limite_critico_superior);
        return [ci,imin,imax,cs].every(v => v !== null) &&
            ci <= imin && imin <= imax && imax <= cs;
    }

    function classificar(v,f) {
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
        'Crítico inferior','Atenção inferior','Ideal',
        'Atenção superior','Crítico superior'
    ];
    const classesFaixas = ['critico','atencao','ideal','atencao','critico'];

    const soma = valores => valores.map(numero)
        .filter(v => v !== null)
        .reduce((a,b) => a+b,0);

    const mediaPesoKg = media(registros.map(x => x.peso_kg));
    const tmh = mediaPesoKg === null ? null : mediaPesoKg * 6.667;

    const totalGemas = soma(registros.map(x => x.gemas_totais));
    const totalViaveis = soma(registros.map(valorGemasViaveis));
    const totalMecanicas = soma(registros.map(x => x.gemas_danos_mecanicos));
    const totalBroca = soma(registros.map(x => x.gemas_danos_broca));

    function percentual(parte,total) {
        return total > 0 ? (parte / total) * 100 : null;
    }

    const pctViaveis = percentual(totalViaveis,totalGemas);
    const pctMecanicas = percentual(totalMecanicas,totalGemas);
    const pctBroca = percentual(totalBroca,totalGemas);

    const mediaGemasTotais = media(registros.map(x => x.gemas_totais));
    const mediaGemasViaveis = media(registros.map(valorGemasViaveis));
    const mediaGemasMecanicas = media(registros.map(x => x.gemas_danos_mecanicos));
    const mediaGemasBroca = media(registros.map(x => x.gemas_danos_broca));

    function resumoItem(rotulo,valor,unidade,casas=2) {
        return '<div class="resumo-item"><span>' + rotulo + '</span><strong>' +
            (valor === null ? '—' : fmt(valor,casas)) + ' ' + unidade +
            '</strong></div>';
    }

    const nomeSafraFiltro = filtroSafraAtual === 'todas'
        ? 'Todas as safras'
        : filtroSafraAtual === 'sem_safra'
            ? 'Sem safra vinculada'
            : (safrasPorId[filtroSafraAtual] || 'Safra selecionada');

    const nomeTipoFiltro = filtroTipoPlantioAtual === 'todos'
        ? 'Todos os tipos'
        : filtroTipoPlantioAtual;

    const nomeFiltro = nomeSafraFiltro + ' · ' + nomeTipoFiltro;

    let html = `
        <div class="painel-cabecalho">
            <div><h2>Visão geral do plantio</h2></div>
            <span class="painel-atualizado">
                ${registros.length} avaliações consideradas · ${esc(nomeFiltro)}
            </span>
        </div>

        <section class="resumo-plantio">
            <div class="resumo-secao">
                <h3>Resumo dos resultados</h3>
                <p class="resumo-ajuda">Médias por ponto amostral, considerando apenas os valores válidos.</p>
                <div class="resumo-grade">
                    ${resumoItem('Espaçamento',media(registros.map(x => x.espacamento_m)),'m',3)}
                    ${resumoItem('Profundidade do sulco',media(registros.map(x => x.profundidade_sulco_cm)),'cm',2)}
                    ${resumoItem('Cobrição',media(registros.map(x => x.cobricao_cm)),'cm',2)}
                    ${resumoItem('Gemas totais',mediaGemasTotais,'gemas',1)}
                    ${resumoItem('TMH estimada',tmh,'t/ha',2)}
                    ${resumoItem('Gemas viáveis',mediaGemasViaveis,'gemas',1)}
                    ${resumoItem('Danos mecânicos',mediaGemasMecanicas,'gemas',1)}
                    ${resumoItem('Danos por broca',mediaGemasBroca,'gemas',1)}
                </div>
                <p class="resumo-nota">TMH estimada = peso médio por metro (kg) × 6,667. Cada ponto amostral representa 1 metro de plantio; a projeção considera 6.667 metros por hectare.</p>
            </div>

            <div class="resumo-secao resumo-percentuais">
                <h3>Composição percentual das gemas</h3>
                <p class="resumo-ajuda">Percentuais calculados sobre o total de gemas de todas as avaliações válidas.</p>
                <div class="resumo-grade resumo-grade-percentual">
                    ${resumoItem('Gemas viáveis',pctViaveis,'% ',1)}
                    ${resumoItem('Danos mecânicos',pctMecanicas,'% ',1)}
                    ${resumoItem('Danos por broca',pctBroca,'% ',1)}
                </div>
            </div>
        </section>

        <div class="titulo-graficos">
            <h2>Distribuição dos indicadores de qualidade</h2>
            <p>Distribuição percentual das avaliações válidas. Os percentuais aparecem dentro das barras coloridas.</p>
        </div>
    `;

    if (erroFaixas) {
        html += '<div class="status warn">Erro ao carregar as faixas configuradas: ' +
            esc(erroFaixas.message) + '</div>';
    }

    html += '<div class="graficos-gerais">';

    indicadores.forEach(ind => {
        const faixa = configuracoes[ind.id];
        const valores = registros.map(x => valorIndicador(x,ind.id))
            .filter(v => v !== null);
        const mediaIndicador = media(valores);

        if (!faixa || !limitesValidos(faixa)) {
            html += `
                <article class="indicador-card">
                    <div class="indicador-topo">
                        <div><h3>${ind.nome}</h3>
                        <p>${valores.length} avaliação(ões) com valor válido</p></div>
                        <strong>${fmt(mediaIndicador,ind.casas)} ${ind.unidade}</strong>
                    </div>
                    <div class="sem-configuracao">
                        ${!faixa
                            ? 'Faixa ainda não configurada para este indicador.'
                            : 'Os limites configurados precisam ser revisados.'}
                    </div>
                </article>`;
            return;
        }

        const contagem = [0,0,0,0,0];
        valores.forEach(v => contagem[classificar(v,faixa)]++);
        const totalValidos = valores.length;

        const segmentos = contagem.map((qtd,i) => {
            const pct = totalValidos ? qtd / totalValidos * 100 : 0;
            const rotulo = pct >= 8 ? fmt(pct,1) + '%' : '';

            return `
                <div class="segmento ${classesFaixas[i]}"
                    style="width:${pct}%;display:flex;align-items:center;justify-content:center;overflow:hidden"
                    title="${nomesFaixas[i]}: ${qtd} (${fmt(pct,1)}%)"
                    aria-label="${nomesFaixas[i]}: ${qtd} avaliações, ${fmt(pct,1)} por cento">
                    ${rotulo ? `<span style="color:#fff;font-size:12px;line-height:1;font-weight:800;white-space:nowrap;text-shadow:0 1px 3px rgba(0,0,0,.8);padding:0 3px">${rotulo}</span>` : ''}
                </div>`;
        }).join('');

        const legenda = nomesFaixas.map((nome,i) => `
            <div class="faixa-item">
                <span class="faixa-cor ${classesFaixas[i]}"></span>
                <div class="faixa-texto"><span>${nome}</span></div>
            </div>`).join('');

        html += `
            <article class="indicador-card">
                <div class="indicador-topo">
                    <div><h3>${ind.nome}</h3>
                    <p>${totalValidos} avaliação(ões) válidas</p></div>
                    <div class="media-indicador">
                        <strong>${fmt(mediaIndicador,ind.casas)}</strong>
                        <small>${ind.unidade} · média</small>
                    </div>
                </div>
                <div class="barra-distribuicao">
                    ${totalValidos ? segmentos : '<div class="sem-amostras">Sem amostras válidas</div>'}
                </div>
                <div class="legenda-faixas">${legenda}</div>
                <div class="limites-indicador">
                    <span>Crítico inferior: ${fmt(faixa.limite_critico_inferior,ind.casas)}</span>
                    <span>Ideal: ${fmt(faixa.ideal_minimo,ind.casas)} a ${fmt(faixa.ideal_maximo,ind.casas)}</span>
                    <span>Crítico superior: ${fmt(faixa.limite_critico_superior,ind.casas)}</span>
                </div>
            </article>`;
    });

    html += '</div>';
    area.innerHTML = html;

    const tabela = document.getElementById('relatorio-linhas');

    if (tabela) {
        tabela.innerHTML = registros.map(x =>
            '<tr>' +
            '<td>' + esc(x.data_avaliacao) + '</td>' +
            '<td>' + esc(nomeSafra(x)) + '</td>' +
            '<td>' + esc(x.nome_fazenda || talhao(x.talhao_id)?.nome_fazenda || '—') + '</td>' +
            '<td>' + esc(x.codigo_bloco) + ' / ' + esc(x.codigo_talhao) + '</td>' +
            '<td>' + esc(x.tipo_plantio) + '</td>' +
            '<td>' + fmt(x.profundidade_sulco_cm) + '</td>' +
            '<td>' + fmt(x.espacamento_m,3) + '</td>' +
            '<td>' + fmt(x.cobricao_cm) + '</td>' +
            '<td>' + fmt(x.gemas_totais,0) + '</td>' +
            '<td>' + fmt(x.gemas_danos_mecanicos,0) + '</td>' +
            '<td>' + fmt(x.gemas_danos_broca,0) + '</td>' +
            '<td>' + fmt(valorGemasViaveis(x),0) + '</td>' +
            '<td>' + fmt(x.peso_kg) + '</td>' +
            '<td>' + (x.__pending ? 'Pendente' : 'Sincronizada') + '</td>' +
            '</tr>'
        ).join('') ||
        '<tr><td colspan="14" class="empty">Nenhum registro encontrado.</td></tr>';
    }

    const totalDetalhes = document.getElementById('total-detalhes');
    if (totalDetalhes) {
        totalDetalhes.textContent = registros.length + ' registro(s) · ' + nomeFiltro;
    }
}

/* =========================================================
   MAPA DE CALOR ANTIGO
   ========================================================= */

function heat(r) {
    const e = document.getElementById('heatmap');
    if (!e) return;

    const pontos = r.filter(x =>
        numero(x.latitude) !== null && numero(x.longitude) !== null
    );

    const contador = document.getElementById('pontos-mapa');
    if (contador) contador.textContent = pontos.length + ' pontos georreferenciados';

    if (!pontos.length) {
        e.innerHTML = '<div class="empty">Sem avaliações georreferenciadas.</div>';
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
        const xx = 30 + (Number(x.longitude)-minLon) / dx * 940;
        const yy = 30 + (maxLat-Number(x.latitude)) / dy * 440;
        const viaveis = valorGemasViaveis(x);
        const total = numero(x.gemas_totais);
        const percentual = total && viaveis !== null ? viaveis / total : 0;
        const cor = percentual >= .8 ? '#4ade80'
            : percentual >= .6 ? '#facc15' : '#f87171';

        return '<circle cx="' + xx + '" cy="' + yy + '" r="19" fill="' + cor + '" opacity=".25"/>' +
            '<circle cx="' + xx + '" cy="' + yy + '" r="7" fill="' + cor + '">' +
            '<title>' + esc(x.codigo_talhao) + ' | viáveis: ' + fmt(viaveis,0) +
            '</title></circle>';
    }).join('');

    e.innerHTML =
        '<svg viewBox="0 0 1000 500">' +
        '<defs><pattern id="g" width="40" height="40" patternUnits="userSpaceOnUse">' +
        '<path d="M40 0H0V40" fill="none" stroke="#8ab79a" stroke-opacity=".15"/>' +
        '</pattern></defs><rect width="1000" height="500" fill="url(#g)"/>' +
        dots + '</svg>';
}

/* =========================================================
   DETALHAMENTO E EXPORTAÇÃO
   ========================================================= */

function abrirDetalhamento() {
    const modal = document.getElementById('modal-detalhamento');
    if (!modal) return;
    if (typeof modal.showModal === 'function') modal.showModal();
    else modal.setAttribute('open','');
}

function fecharDetalhamento() {
    const modal = document.getElementById('modal-detalhamento');
    if (!modal) return;
    if (typeof modal.close === 'function') modal.close();
    else modal.removeAttribute('open');
}

async function csv() {
    const todos = await rows();
    atualizarFiltroSafra(todos);
    const r = filtrarRegistrosRelatorio(todos);

    const cabecalhos = [
        'Data',
        'Safra',
        'Fazenda',
        'Bloco',
        'Talhão',
        'Plantio',
        'Profundidade do sulco (cm)',
        'Espaçamento (m)',
        'Cobrição (cm)',
        'Gemas totais',
        'Danos mecânicos',
        'Danos broca',
        'Gemas viáveis',
        'Peso (kg)',
        'Latitude',
        'Longitude',
        'Sincronização'
    ];

    const conteudo = [
        cabecalhos,
        ...r.map(x => [
            x.data_avaliacao ?? '',
            nomeSafra(x),
            x.nome_fazenda || talhao(x.talhao_id)?.nome_fazenda || '',
            x.codigo_bloco ?? '',
            x.codigo_talhao ?? '',
            x.tipo_plantio ?? '',
            x.profundidade_sulco_cm ?? '',
            x.espacamento_m ?? '',
            x.cobricao_cm ?? '',
            x.gemas_totais ?? '',
            x.gemas_danos_mecanicos ?? '',
            x.gemas_danos_broca ?? '',
            valorGemasViaveis(x) ?? '',
            x.peso_kg ?? '',
            x.latitude ?? '',
            x.longitude ?? '',
            x.__pending ? 'Pendente' : 'Sincronizada'
        ])
    ].map(linha =>
        linha.map(v => '"' + String(v).replace(/"/g,'""') + '"').join(';')
    ).join('\r\n');

    const blob = new Blob(['\ufeff' + conteudo], {
        type:'text/csv;charset=utf-8'
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const sufixoSafra = filtroSafraAtual === 'todas'
        ? 'todas_as_safras'
        : filtroSafraAtual === 'sem_safra'
            ? 'sem_safra'
            : 'safra_selecionada';

    const sufixoTipo = filtroTipoPlantioAtual === 'todos'
        ? 'todos_os_tipos'
        : filtroTipoPlantioAtual.toLocaleLowerCase('pt-BR');

    a.download = 'detalhamento_avaliacoes_plantio_' +
        sufixoSafra + '_' + sufixoTipo + '.csv';

    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

/* =========================================================
   API PÚBLICA
   ========================================================= */

window.PlantioAI = {
    submit,
    csv,
    abrirDetalhamento,
    fecharDetalhamento,
    refresh,

    getMapData: async function () {
        if (!ctx) {
            return {
                pronto: false,
                registros: []
            };
        }

        // Sem conexão, o mapa utiliza os registros locais disponíveis.
        if (!sb || !navigator.onLine) {
            const locais = (await all()).filter(x =>
                x?.local_id &&
                x.cliente_id === ctx.cliente_id
            );

            return {
                pronto: true,
                registros: locais,
                talhoes: ctx.talhoes || []
            };
        }

        try {
            // Com internet, o Supabase é a fonte oficial dos registros.
            let registros = [];
            const tamanhoPagina = 1000;

            for (let inicio = 0; ; inicio += tamanhoPagina) {
                const fim = inicio + tamanhoPagina - 1;

                const { data, error } = await sb
                    .from('avaliacoes_plantio')
                    .select('*')
                    .eq('cliente_id', ctx.cliente_id)
                    .order('data_avaliacao', {
                        ascending:false
                    })
                    .range(inicio, fim);

                if (error) {
                    throw error;
                }

                registros = registros.concat(data || []);

                if (!data || data.length < tamanhoPagina) {
                    break;
                }
            }

            // Acrescenta apenas avaliações locais ainda não sincronizadas.
            const locais = await all();

            const pendentes = locais.filter(x =>
                x?.local_id &&
                x.cliente_id === ctx.cliente_id &&
                x.__pending === true
            );

            const chavesRemotas = new Set(
                registros
                    .map(x => x.local_id || x.id)
                    .filter(Boolean)
                    .map(String)
            );

            pendentes.forEach(x => {
                const chave = x.local_id || x.id;

                if (!chave || !chavesRemotas.has(String(chave))) {
                    registros.push(x);
                }
            });

            return {
                pronto: true,
                registros: registros,
                talhoes: ctx.talhoes || []
            };

        } catch (erro) {
            console.error(
                'Erro ao buscar avaliações atuais para o mapa:',
                erro
            );

            // Não usar registros locais sincronizados como alternativa:
            // isso poderia trazer de volta avaliações excluídas do banco.
            return {
                pronto: false,
                registros: [],
                erro: erro.message || String(erro)
            };
        }
    }
};

/* =========================================================
   EVENTOS
   ========================================================= */

document.addEventListener('DOMContentLoaded', () => {
    const filtro = document.getElementById('filtro-safra');

    if (filtro) {
        filtro.addEventListener('change', async () => {
            filtroSafraAtual = filtro.value || 'todas';
            atualizarFiltroSafra(registrosRelatorio);
            await report(filtrarRegistrosRelatorio(registrosRelatorio));
        });
    }

    const filtroTipo = document.getElementById('filtro-tipo-plantio');

    if (filtroTipo) {
        filtroTipo.addEventListener('change', async () => {
            filtroTipoPlantioAtual = filtroTipo.value || 'todos';
            atualizarInfoFiltros();
            await report(filtrarRegistrosRelatorio(registrosRelatorio));
        });
    }

    const f = document.getElementById('form-avaliacao');
    if (f) f.addEventListener('submit',submit);

    const d = document.getElementById('data_avaliacao');
    if (d) d.value = new Date().toISOString().slice(0,10);

    init().catch(e => {
        console.error('Erro ao iniciar Plantio:',e);
        status(e.message || String(e),'error');

        const painel = document.getElementById('painel-geral');
        if (painel) {
            painel.innerHTML =
                '<div class="status error">Erro ao carregar o painel: ' +
                esc(e.message || String(e)) + '</div>';
        }
    });
});

})();
