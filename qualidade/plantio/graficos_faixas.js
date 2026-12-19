/* Agro Intelligence — Qualidade / Plantio
   Gráficos por faixa (5 barras) usando os limites configurados por cada cliente.
   Arquivo independente: não altera o plantio.js. Lê:
   - public.qualidade_faixas   (limites do cliente; ver banco/001_faixas_qualidade_plantio.sql)
   - public.avaliacoes_plantio (avaliações já sincronizadas com o servidor)            */
(function () {
  'use strict';
  const SB_URL = 'https://keiydgyountsuzjybsng.supabase.co';
  const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtlaXlkZ3lvdW50c3V6anlic25nIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI1ODY1MTksImV4cCI6MjA5ODE2MjUxOX0.Cd3TqUBZsNWV00AZGkrElJVmNlWPccDgtl-n95BVwjg';

  const INDICADORES = [
    { k: 'gemas_totais',       nome: 'Gemas totais',          campo: 'gemas_totais',          un: 'unidades' },
    { k: 'gemas_viaveis',      nome: 'Gemas viáveis',         campo: 'gemas_viaveis',         un: 'unidades' },
    { k: 'espacamento',        nome: 'Espaçamento',           campo: 'espacamento_m',         un: 'm' },
    { k: 'cobricao',           nome: 'Cobrição',              campo: 'cobricao_cm',           un: 'cm' },
    { k: 'profundidade_sulco', nome: 'Profundidade do sulco', campo: 'profundidade_sulco_cm', un: 'cm' }
  ];
  const BANDAS = [
    { nome: 'Crítico inferior', cor: '#ef4444' },
    { nome: 'Atenção inferior', cor: '#facc15' },
    { nome: 'Ideal',            cor: '#22c55e' },
    { nome: 'Atenção superior', cor: '#facc15' },
    { nome: 'Crítico superior', cor: '#ef4444' }
  ];

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d = 2) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: d });
  const numero = (v) => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };

  let sb = null, cliente = null, avaliacoes = [], faixas = {}, erro = '';

  // Regras (limites inclusivos como definidos na planilha):
  //  0 Crítico inferior: v <  crítico_inferior
  //  1 Atenção inferior: crítico_inferior <= v < ideal_mínimo
  //  2 Ideal:            ideal_mínimo <= v <= ideal_máximo
  //  3 Atenção superior: ideal_máximo < v <= crítico_superior
  //  4 Crítico superior: v > crítico_superior
  function classificar(v, f) {
    if (v < f.limite_critico_inferior) return 0;
    if (v < f.ideal_minimo) return 1;
    if (v <= f.ideal_maximo) return 2;
    if (v <= f.limite_critico_superior) return 3;
    return 4;
  }

  async function paginar(montar) {
    let tudo = [], de = 0;
    for (;;) {
      const { data, error } = await montar().range(de, de + 999);
      if (error) throw error;
      tudo = tudo.concat(data || []);
      if (!data || data.length < 1000) break;
      de += 1000;
    }
    return tudo;
  }

  async function garantirSessao() {
    const r = await sb.auth.getSession();
    if (r.data && r.data.session) return r.data.session;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!/auth|supabase|sb-/i.test(k)) continue;
        let o; try { o = JSON.parse(localStorage.getItem(k)); } catch (_) { continue; }
        const t = o && (o.currentSession || o);
        if (t && t.access_token && t.refresh_token) {
          const x = await sb.auth.setSession({ access_token: t.access_token, refresh_token: t.refresh_token });
          if (x.data && x.data.session) return x.data.session;
        }
      }
    } catch (e) { console.warn('[GraficosFaixas] sessão:', e); }
    return null;
  }

  async function descobrirCliente() {
    try { const { data, error } = await sb.rpc('agro_cliente_id'); if (!error && data) return String(data); } catch (_) {}
    const session = await garantirSessao();
    if (!session) return null;
    const w = (session.user.email || '').replace(/@app\.ndvi$/i, '');
    const { data: u } = await sb.from('usuarios').select('cliente_id').eq('whatsapp', w).maybeSingle();
    if (u && u.cliente_id) return String(u.cliente_id);
    const { data: c } = await sb.from('clientes').select('id').eq('whatsapp', w).maybeSingle();
    return c ? String(c.id) : null;
  }

  async function carregar() {
    erro = '';
    const raiz = $('gf-root');
    raiz.textContent = 'Carregando gráficos…';
    try {
      const session = await garantirSessao();
      if (!session) throw new Error('Sessão não encontrada. Saia do sistema, entre novamente e abra os Relatórios de novo.');
      cliente = await descobrirCliente();
      if (!cliente) throw new Error('Não foi possível identificar o cliente deste usuário.');

      const { data: fx, error: fe } = await sb.from('qualidade_faixas')
        .select('indicador,limite_critico_inferior,ideal_minimo,ideal_maximo,limite_critico_superior')
        .eq('cliente_id', cliente).eq('modulo', 'plantio').eq('ativo', true);
      if (fe) throw new Error('Não foi possível ler as faixas (' + fe.message + '). Rode o arquivo banco/001_faixas_qualidade_plantio.sql no Supabase.');
      faixas = {};
      (fx || []).forEach((f) => { faixas[f.indicador] = { limite_critico_inferior: Number(f.limite_critico_inferior), ideal_minimo: Number(f.ideal_minimo), ideal_maximo: Number(f.ideal_maximo), limite_critico_superior: Number(f.limite_critico_superior) }; });

      const lista = await paginar(() => sb.from('avaliacoes_plantio')
        .select('id,talhao_id,codigo_bloco,codigo_talhao,data_avaliacao,profundidade_sulco_cm,espacamento_m,cobricao_cm,gemas_totais,gemas_viaveis')
        .eq('cliente_id', cliente).order('data_avaliacao', { ascending: false }).order('id'));
      avaliacoes = lista.map((a) => {
        const nome = [a.codigo_bloco, a.codigo_talhao].filter(Boolean).join('-') || String(a.talhao_id || '—');
        return { ...a, __nome: nome, __t: String(a.talhao_id || nome) };
      });
    } catch (e) { erro = e.message || String(e); console.error('[GraficosFaixas]', e); }
    console.log('[GraficosFaixas] cliente=', cliente, '| avaliações=', avaliacoes.length, '| faixas=', Object.keys(faixas));
    montar();
  }

  function montar() {
    const raiz = $('gf-root');
    if (erro) { raiz.innerHTML = `<p class="gf-erro">${esc(erro)}</p>`; return; }
    const mapa = new Map();
    avaliacoes.forEach((a) => { if (!mapa.has(a.__t)) mapa.set(a.__t, a.__nome); });
    const opcoes = [...mapa.entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR', { numeric: true }));
    raiz.innerHTML = `
      <div class="gf-head">
        <div><h2 class="gf-titulo">Qualidade por faixa</h2>
          <p class="gf-sub">Distribuição das avaliações nas faixas definidas pela sua empresa.</p></div>
        <div class="gf-ctl no-print">
          <label for="gf-talhao">Talhão</label>
          <select id="gf-talhao"><option value="">Todos</option>${opcoes.map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join('')}</select>
          <button type="button" id="gf-atualizar" class="btn ghost">Atualizar</button>
        </div>
      </div>
      <p class="gf-info" id="gf-info"></p>
      <div class="gf-grid" id="gf-grid"></div>
      <div class="gf-leg">${BANDAS.map((b) => `<span><i style="background:${b.cor}"></i>${b.nome}</span>`).join('')}</div>
      <p class="gf-diag">Diagnóstico: ${avaliacoes.length} avaliação(ões) lida(s) · ${Object.keys(faixas).length} de 5 indicador(es) com faixas configuradas.</p>`;
    $('gf-talhao').addEventListener('change', desenhar);
    $('gf-atualizar').addEventListener('click', carregar);
    sincronizarComFiltroExistente(true);
    desenhar();
  }

  // Acompanha o filtro "Talhão" que já existe na página de relatórios (pelo texto ou valor da opção)
  function sincronizarComFiltroExistente(inicial) {
    const ext = $('filtro-talhao'), meu = $('gf-talhao');
    if (!ext || !meu) return;
    const op = ext.options[ext.selectedIndex];
    if (!op || !ext.value) { if (!inicial) meu.value = ''; return; }
    const alvoTxt = op.textContent.trim().toLowerCase();
    const achou = [...meu.options].find((o) => o.value === ext.value || o.textContent.trim().toLowerCase() === alvoTxt);
    if (achou) meu.value = achou.value;
  }

  function desenhar() {
    const meu = $('gf-talhao'), tid = meu ? meu.value : '';
    const base = tid ? avaliacoes.filter((a) => a.__t === tid) : avaliacoes;
    $('gf-info').textContent = `${base.length} avaliação(ões) ${tid ? 'no talhão selecionado' : 'em todos os talhões'}.`;
    const grid = $('gf-grid');
    if (!base.length) { grid.innerHTML = '<p class="gf-vazio">Ainda não há avaliações sincronizadas para este filtro.</p>'; return; }
    if (!Object.keys(faixas).length) {
      grid.innerHTML = '<p class="gf-vazio"><b>Nenhuma faixa configurada ainda.</b> Importe a planilha de faixas para ver os gráficos: <a href="configurar_faixas.html">Configurar faixas</a>.</p>';
      return;
    }
    grid.innerHTML = INDICADORES.map((ind) => cartao(ind, base)).join('');
  }

  function cartao(ind, base) {
    const f = faixas[ind.k];
    if (!f) {
      return `<article class="gf-card"><h3>${ind.nome} <small>${ind.un}</small></h3>
        <p class="gf-vazio">Faixas não configuradas para este indicador. <a href="configurar_faixas.html">Configurar faixas</a></p></article>`;
    }
    const vals = base.map((a) => numero(a[ind.campo])).filter((v) => v !== null);
    const cont = [0, 0, 0, 0, 0];
    vals.forEach((v) => cont[classificar(v, f)]++);
    const total = vals.length, max = Math.max(1, ...cont);
    const a = fmt(f.limite_critico_inferior), b = fmt(f.ideal_minimo), c = fmt(f.ideal_maximo), d = fmt(f.limite_critico_superior);
    const rng = [`< ${a}`, a === b ? '—' : `${a} a < ${b}`, `${b} a ${c}`, c === d ? '—' : `> ${c} a ${d}`, `> ${d}`];
    const media = total ? fmt(vals.reduce((s, v) => s + v, 0) / total) : '—';
    const colunas = cont.map((n, i) => {
      const h = n ? Math.max(4, Math.round((n / max) * 140)) : 0;
      const pct = total ? (n * 100 / total).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '0,0';
      return `<div class="gf-col"><div class="gf-val"><b>${n}</b><span>${pct}%</span></div>
        <div class="gf-bar" style="height:${h}px;background:${BANDAS[i].cor}" role="img" aria-label="${BANDAS[i].nome}: ${n} avaliações, ${pct}%"></div>
        <div class="gf-nome">${BANDAS[i].nome}</div><div class="gf-rng">${rng[i]}</div></div>`;
    }).join('');
    const semValor = base.length - total;
    return `<article class="gf-card"><h3>${ind.nome} <small>${ind.un}</small></h3>
      <div class="gf-bars">${colunas}</div>
      <p class="gf-foot">${total} avaliação(ões) com valor · média ${media}${semValor ? ` · ${semValor} sem valor` : ''}</p></article>`;
  }

  function estilos() {
    const css = `
.gf-head{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap;margin-bottom:8px}
.gf-titulo{margin:0 0 2px;font-size:1.15rem}.gf-sub,.gf-info{margin:0;font-size:.85rem;opacity:.75}.gf-info{margin:4px 0 12px}
.gf-ctl{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.gf-ctl label{font-size:.8rem;opacity:.75}
.gf-ctl select{padding:8px 10px;border-radius:8px;min-width:140px}
.gf-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:14px}
.gf-card{border:1px solid rgba(128,128,128,.3);border-radius:14px;padding:14px;break-inside:avoid}
.gf-card h3{margin:0 0 10px;font-size:1rem}.gf-card h3 small{font-weight:400;opacity:.65;font-size:.78rem}
.gf-bars{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;align-items:end;border-bottom:1px solid rgba(128,128,128,.4);padding-bottom:0}
.gf-col{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;text-align:center;min-width:0}
.gf-val{font-size:.78rem;line-height:1.25;margin-bottom:4px}.gf-val b{display:block;font-size:.95rem}.gf-val span{opacity:.75}
.gf-bar{width:70%;max-width:46px;border-radius:6px 6px 0 0}
.gf-nome{font-size:.68rem;font-weight:700;margin-top:6px;line-height:1.2}.gf-rng{font-size:.66rem;opacity:.7;margin-bottom:2px}
.gf-foot{margin:10px 0 0;font-size:.78rem;opacity:.75}.gf-diag{margin:10px 0 0;font-size:.7rem;opacity:.55}
.gf-vazio,.gf-erro{margin:6px 0;font-size:.88rem;opacity:.85}.gf-erro{color:#ef4444;opacity:1}
.gf-leg{display:flex;gap:14px;flex-wrap:wrap;margin-top:12px;font-size:.78rem;opacity:.85}.gf-leg i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px}
@media(max-width:480px){.gf-grid{grid-template-columns:1fr}.gf-nome{font-size:.6rem}}`;
    const el = document.createElement('style');
    el.textContent = css;
    document.head.appendChild(el);
  }

  function iniciar() {
    if (!$('gf-root') || typeof supabase === 'undefined') return;
    estilos();
    sb = supabase.createClient(SB_URL, SB_KEY, { auth: { autoRefreshToken: false } });
    const ext = $('filtro-talhao');
    if (ext) ext.addEventListener('change', () => { sincronizarComFiltroExistente(false); if ($('gf-talhao')) desenhar(); });
    carregar();
  }
  window.GraficosFaixas = { recarregar: carregar };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
