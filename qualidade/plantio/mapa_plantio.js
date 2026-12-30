/* Mapa geográfico das avaliações de plantio (mesmo padrão dos mapas do módulo Agro Intelligence).
   - Polígonos dos talhões, coloridos pelo percentual de gemas viáveis do talhão.
   - Avaliação com GPS: ponto no local da coleta.
   - Avaliação sem GPS: ponto no centro do talhão.
   Depende de window.PlantioAI.getMapData() (plantio.js). */
(function () {
    'use strict';

    const CONFIG = { centro: [-15.5, -49.5], zoom: 5, tentativas: 40, intervalo: 1500 };
    let mapa = null, camadaTalhoes = null, camadaPontos = null;
    let talhoes = [], registros = [];

    const el = id => document.getElementById(id);
    const num = v => {
        if (v === null || v === undefined || v === '') return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
    };
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
    const fmtPct = v => v == null ? '—' : v.toFixed(1).replace('.', ',') + '%';
    const chave = (bloco, talhao) => (String(bloco || '') + '-' + String(talhao || '')).toUpperCase();

    function status(texto, tipo) {
        const s = el('status');
        if (!s) return;
        s.textContent = texto;
        s.className = 'status' + (tipo ? ' ' + tipo : '');
        s.style.display = texto ? 'block' : 'none';
    }

    /* Gemas viáveis: valor salvo ou total - danos mecânicos - danos de broca */
    function viaveis(r) {
        let v = num(r.gemas_viaveis);
        const t = num(r.gemas_totais);
        if (v === null && t !== null) {
            const m = num(r.gemas_danos_mecanicos), b = num(r.gemas_danos_broca);
            if (m !== null && b !== null) v = t - m - b;
        }
        return v;
    }
    function pctViaveis(r) {
        const t = num(r.gemas_totais), v = viaveis(r);
        if (t === null || t <= 0 || v === null) return null;
        return v / t * 100;
    }
    function corPct(p) {
        if (p === null) return '#64748b';
        if (p >= 80) return '#22c55e';
        if (p >= 60) return '#eab308';
        return '#ef4444';
    }

    /* Centro do talhão: média dos vértices do anel externo (Polygon ou MultiPolygon) */
    function centroide(geom) {
        if (!geom || !geom.coordinates) return null;
        const anel = geom.type === 'MultiPolygon' ? geom.coordinates[0][0] : geom.coordinates[0];
        if (!anel || !anel.length) return null;
        return {
            lat: anel.reduce((s, p) => s + p[1], 0) / anel.length,
            lng: anel.reduce((s, p) => s + p[0], 0) / anel.length
        };
    }

    /* Coordenada válida da avaliação, ou null */
    function gps(r) {
        const lat = num(r.latitude), lng = num(r.longitude);
        if (lat === null || lng === null) return null;
        if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
        if (lat === 0 && lng === 0) return null;
        return { lat, lng };
    }

    function talhaoDaAvaliacao(r) {
        if (r.talhao_id) {
            const porId = talhoes.find(t => String(t.id) === String(r.talhao_id));
            if (porId) return porId;
        }
        return talhoes.find(t => chave(t.codigo_bloco, t.codigo_talhao) === chave(r.codigo_bloco, r.codigo_talhao)) || null;
    }

    function filtrados() {
        const faz = el('filtro-fazenda') ? el('filtro-fazenda').value : '';
        if (!faz) return registros;
        return registros.filter(r => {
            const t = talhaoDaAvaliacao(r);
            return ((t && t.nome_fazenda) || r.nome_fazenda || '') === faz;
        });
    }

    function desenhar() {
        if (!window.L) {
            el('map').innerHTML = '<p class="sub" style="padding:14px">Mapa indisponível sem conexão.</p>';
            return;
        }
        if (!mapa) {
            mapa = L.map('map').setView(CONFIG.centro, CONFIG.zoom);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(mapa);
        }
        if (camadaTalhoes) mapa.removeLayer(camadaTalhoes);
        if (camadaPontos) mapa.removeLayer(camadaPontos);

        const lista = filtrados();
        const faz = el('filtro-fazenda') ? el('filtro-fazenda').value : '';

        /* percentual médio por talhão (ponderado pelas gemas) */
        const porTalhao = new Map();
        lista.forEach(r => {
            const t = talhaoDaAvaliacao(r);
            if (!t) return;
            const k = String(t.id);
            const x = porTalhao.get(k) || { tot: 0, via: 0, n: 0 };
            const tot = num(r.gemas_totais), via = viaveis(r);
            if (tot !== null && via !== null && tot > 0) { x.tot += tot; x.via += via; }
            x.n++;
            porTalhao.set(k, x);
        });

        const poligonos = talhoes.filter(t => t.geom && (!faz || t.nome_fazenda === faz));
        camadaTalhoes = L.geoJSON({
            type: 'FeatureCollection',
            features: poligonos.map(t => {
                const x = porTalhao.get(String(t.id));
                const p = x && x.tot > 0 ? x.via / x.tot * 100 : null;
                return {
                    type: 'Feature',
                    properties: { codigo: chave(t.codigo_bloco, t.codigo_talhao), fazenda: t.nome_fazenda || '', area: num(t.area_hectares), pct: p, n: x ? x.n : 0 },
                    geometry: t.geom
                };
            })
        }, {
            style: f => {
                const p = f.properties.pct;
                return { color: '#ffffff', weight: 1.5, opacity: .8, fillColor: corPct(p), fillOpacity: p === null ? .12 : .38 };
            },
            onEachFeature: (f, layer) => {
                const p = f.properties;
                layer.bindTooltip(
                    `<b>${esc(p.codigo)}</b> · ${esc(p.fazenda)}<br>` +
                    (p.area ? `${p.area.toFixed(2).replace('.', ',')} ha<br>` : '') +
                    (p.pct === null ? 'Sem avaliação' : `Gemas viáveis: ${fmtPct(p.pct)} · ${p.n} avaliação(ões)`),
                    { sticky: true }
                );
            }
        }).addTo(mapa);

        /* pontos: GPS quando existe; senão, centro do talhão */
        camadaPontos = L.layerGroup().addTo(mapa);
        let comGps = 0, semGps = 0;
        lista.forEach(r => {
            const t = talhaoDaAvaliacao(r);
            let coord = gps(r), origem = 'GPS';
            if (coord) comGps++;
            else {
                coord = t ? centroide(t.geom) : null;
                origem = 'centro do talhão';
                if (!coord) return;
                semGps++;
            }
            const p = pctViaveis(r);
            const m = L.circleMarker([coord.lat, coord.lng], {
                radius: 6, color: '#ffffff', weight: 1.5,
                fillColor: corPct(p), fillOpacity: .95,
                dashArray: origem === 'GPS' ? null : '3 3'
            });
            m.bindPopup(
                `<b>${esc(t ? chave(t.codigo_bloco, t.codigo_talhao) : (r.codigo_talhao || '—'))}</b><br>` +
                `${esc(t ? t.nome_fazenda : (r.nome_fazenda || ''))}<br>` +
                `Data: ${esc(String(r.data_avaliacao || '').slice(0, 10))}<br>` +
                `Gemas viáveis: ${fmtPct(p)}<br>` +
                `Localização: ${origem}`
            );
            m.addTo(camadaPontos);
        });

        /* indicadores */
        const talhoesAvaliados = new Set(lista.map(r => { const t = talhaoDaAvaliacao(r); return t ? String(t.id) : null; }).filter(Boolean));
        const fazendas = new Set(talhoes.map(t => t.nome_fazenda).filter(Boolean));
        el('k-avaliacoes').textContent = lista.length.toLocaleString('pt-BR');
        el('k-gps').textContent = comGps.toLocaleString('pt-BR');
        el('k-centro').textContent = semGps.toLocaleString('pt-BR');
        el('k-talhoes').textContent = talhoesAvaliados.size.toLocaleString('pt-BR') + ' de ' + poligonos.length.toLocaleString('pt-BR');
        el('k-fazendas').textContent = fazendas.size.toLocaleString('pt-BR');

        const b = camadaTalhoes.getBounds();
        if (b.isValid()) mapa.fitBounds(b, { padding: [20, 20] });
    }

    function preencherFiltro() {
        const f = el('filtro-fazenda');
        if (!f) return;
        const fazendas = [...new Set(talhoes.map(t => t.nome_fazenda).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
        f.innerHTML = '<option value="">Todas</option>' + fazendas.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
        f.onchange = desenhar;
    }

    async function carregar() {
        if (!window.PlantioAI || typeof window.PlantioAI.getMapData !== 'function') return false;
        const res = await window.PlantioAI.getMapData();
        if (!res || res.pronto !== true) return false;
        registros = Array.isArray(res.registros) ? res.registros : [];
        talhoes = Array.isArray(res.talhoes) ? res.talhoes : [];
        preencherFiltro();
        desenhar();
        status(registros.length ? '' : 'Ainda não há avaliações cadastradas para o mapa.', '');
        return true;
    }

    async function iniciar() {
        let ok = false;
        for (let i = 0; i < CONFIG.tentativas && !ok; i++) {
            try { ok = await carregar(); } catch (e) { console.error(e); }
            if (!ok) await new Promise(r => setTimeout(r, CONFIG.intervalo));
        }
        if (!ok) status('Não foi possível carregar os dados do mapa. Verifique a conexão e atualize a página.', 'error');
    }

    document.addEventListener('DOMContentLoaded', () => { iniciar(); });
})();
