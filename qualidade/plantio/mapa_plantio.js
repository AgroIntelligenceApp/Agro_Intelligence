
/* =========================================================
   AGRO INTELLIGENCE
   MAPA GEOGRÁFICO DAS AVALIAÇÕES DE PLANTIO

   Arquivo: qualidade/plantio/mapa_plantio.js

   Integração:
   - plantio.js
   - Leaflet 1.9.4
   - OpenStreetMap
   - Dados da tabela avaliacoes_plantio
   ========================================================= */

(function () {
    'use strict';

    const CONFIG = {
        centroInicial: [-15.5, -49.5],
        zoomInicial: 5,
        intervaloAtualizacao: 3000,
        limiteTentativas: 40
    };

    let mapa = null;
    let camadaPontos = null;
    let controleCamadas = null;
    let inicializado = false;
    let ultimaQuantidade = -1;

    const elementos = {};

    /* =====================================================
       ELEMENTOS DA TELA
       ===================================================== */

    function localizarElementos() {
        elementos.mapa = document.getElementById('map');
        elementos.status = document.getElementById('status');
        elementos.totalPontos = document.getElementById('total-pontos');
        elementos.totalFazendas = document.getElementById('total-fazendas');
        elementos.totalTalhoes = document.getElementById('total-talhoes');
        elementos.sync = document.getElementById('sync-count');
    }

    /* =====================================================
       MENSAGENS
       ===================================================== */

    function mensagem(texto, tipo) {
        if (!elementos.status) return;

        elementos.status.textContent = texto;
        elementos.status.className = 'status';

        if (tipo) {
            elementos.status.classList.add(tipo);
        }
    }

    /* =====================================================
       TRATAMENTO DOS DADOS
       ===================================================== */

    function numero(valor) {
        if (valor === null || valor === undefined || valor === '') {
            return null;
        }

        const n = Number(
            String(valor).replace(',', '.')
        );

        return Number.isFinite(n) ? n : null;
    }

    function texto(valor) {
        if (valor === null || valor === undefined || valor === '') {
            return 'Não informado';
        }

        return String(valor);
    }

    function escapar(valor) {
        return String(valor ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function obterGemasViaveis(registro) {
        const salvo = numero(registro.gemas_viaveis);

        if (salvo !== null) {
            return salvo;
        }

        const total = numero(registro.gemas_totais);
        const mecanico = numero(registro.gemas_danos_mecanicos);
        const broca = numero(registro.gemas_danos_broca);

        if (
            total === null ||
            mecanico === null ||
            broca === null
        ) {
            return null;
        }

        return total - mecanico - broca;
    }

    function obterPercentualViaveis(registro) {
        const total = numero(registro.gemas_totais);
        const viaveis = obterGemasViaveis(registro);

        if (
            total === null ||
            total <= 0 ||
            viaveis === null
        ) {
            return null;
        }

        return (viaveis / total) * 100;
    }

    function obterCor(registro) {
        const percentual = obterPercentualViaveis(registro);

        if (percentual === null) {
            return '#94a3b8';
        }

        if (percentual >= 80) {
            return '#22c55e';
        }

        if (percentual >= 60) {
            return '#eab308';
        }

        return '#ef4444';
    }

    /* =====================================================
       VALIDAÇÃO DAS COORDENADAS
       ===================================================== */

    function obterCoordenadas(registro) {
        const latitude = numero(registro.latitude);
        const longitude = numero(registro.longitude);

        if (latitude === null || longitude === null) {
            return null;
        }

        if (latitude < -90 || latitude > 90) {
            return null;
        }

        if (longitude < -180 || longitude > 180) {
            return null;
        }

        if (latitude === 0 && longitude === 0) {
            return null;
        }

        return [latitude, longitude];
    }

    /* =====================================================
       MAPA LEAFLET
       ===================================================== */

    function criarMapa() {
        if (mapa) return;

        if (!elementos.mapa) {
            throw new Error('Elemento do mapa não encontrado.');
        }

        if (typeof L === 'undefined') {
            throw new Error('Biblioteca Leaflet não foi carregada.');
        }

        mapa = L.map('map', {
            center: CONFIG.centroInicial,
            zoom: CONFIG.zoomInicial,
            zoomControl: true,
            scrollWheelZoom: true
        });

        L.tileLayer(
            'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
            {
                attribution:
                    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
                maxZoom: 19
            }
        ).addTo(mapa);

        camadaPontos = L.layerGroup().addTo(mapa);

        controleCamadas = L.control.layers(
            null,
            {
                'Avaliações de plantio': camadaPontos
            },
            {
                collapsed: true
            }
        ).addTo(mapa);

        setTimeout(function () {
            mapa.invalidateSize();
        }, 300);
    }

    /* =====================================================
       POPUP DA AVALIAÇÃO
       ===================================================== */

    function montarPopup(registro) {
        const percentual = obterPercentualViaveis(registro);
        const viaveis = obterGemasViaveis(registro);

        const percentualTexto = percentual === null
            ? 'Não calculado'
            : percentual.toFixed(1).replace('.', ',') + '%';

        const viaveisTexto = viaveis === null
            ? 'Não informado'
            : viaveis.toFixed(0);

        const pendencia = registro.__pending
            ? '<div style="color:#fbbf24;margin-top:6px;">Registro aguardando sincronização</div>'
            : '';

        return `
            <div style="min-width:210px;">

                <div class="popup-titulo">
                    Avaliação de Plantio
                </div>

                <strong>Data:</strong>
                ${escapar(texto(registro.data_avaliacao))}
                <br>

                <strong>Fazenda:</strong>
                ${escapar(texto(registro.nome_fazenda))}
                <br>

                <strong>Bloco:</strong>
                ${escapar(texto(registro.codigo_bloco))}
                <br>

                <strong>Talhão:</strong>
                ${escapar(texto(registro.codigo_talhao))}
                <br>

                <strong>Tipo de plantio:</strong>
                ${escapar(texto(registro.tipo_plantio))}
                <br>

                <hr style="border:0;border-top:1px solid rgba(255,255,255,.2);">

                <strong>Gemas totais:</strong>
                ${escapar(texto(registro.gemas_totais))}
                <br>

                <strong>Gemas viáveis:</strong>
                ${escapar(viaveisTexto)}
                <br>

                <strong>Viabilidade:</strong>
                <span style="font-weight:800;">
                    ${escapar(percentualTexto)}
                </span>
                <br>

                <strong>Espaçamento:</strong>
                ${escapar(texto(registro.espacamento_m))} m
                <br>

                <strong>Cobrição:</strong>
                ${escapar(texto(registro.cobricao_cm))} cm
                <br>

                <strong>Profundidade:</strong>
                ${escapar(texto(registro.profundidade_sulco_cm))} cm

                ${pendencia}

            </div>
        `;
    }

    /* =====================================================
       MARCADOR GEOGRÁFICO
       ===================================================== */

    function criarMarcador(registro, coordenadas) {
        const cor = obterCor(registro);

        const marcador = L.circleMarker(coordenadas, {
            radius: 9,
            color: '#ffffff',
            weight: 2,
            opacity: 1,
            fillColor: cor,
            fillOpacity: 0.9
        });

        marcador.bindPopup(
            montarPopup(registro),
            {
                maxWidth: 300
            }
        );

        marcador.addTo(camadaPontos);

        return marcador;
    }

    /* =====================================================
       ATUALIZAÇÃO DOS INDICADORES
       ===================================================== */

    function atualizarResumo(registros, georreferenciados) {
        const fazendas = new Set();
        const talhoes = new Set();

        georreferenciados.forEach(function (item) {
            const registro = item.registro;

            const fazenda = registro.nome_fazenda;

            if (fazenda) {
                fazendas.add(String(fazenda).trim());
            }

            const talhaoId = registro.talhao_id ||
                [
                    registro.codigo_bloco || '',
                    registro.codigo_talhao || ''
                ].join('-');

            if (talhaoId) {
                talhoes.add(String(talhaoId));
            }
        });

        if (elementos.totalPontos) {
            elementos.totalPontos.textContent =
                georreferenciados.length +
                ' avaliações georreferenciadas';
        }

        if (elementos.totalFazendas) {
            elementos.totalFazendas.textContent =
                fazendas.size + ' fazendas';
        }

        if (elementos.totalTalhoes) {
            elementos.totalTalhoes.textContent =
                talhoes.size + ' talhões';
        }

        if (elementos.sync) {
            const pendentes = registros.filter(function (r) {
                return r.__pending === true;
            }).length;

            elementos.sync.textContent =
                pendentes + ' pendente(s)';

            elementos.sync.className =
                'pill ' + (pendentes ? 'pending' : '');
        }
    }

    /* =====================================================
       DESENHAR PONTOS NO MAPA
       ===================================================== */

    function desenharPontos(registros) {
        camadaPontos.clearLayers();

        const georreferenciados = [];

        registros.forEach(function (registro) {
            const coordenadas = obterCoordenadas(registro);

            if (!coordenadas) return;

            georreferenciados.push({
                registro: registro,
                coordenadas: coordenadas
            });
        });

        georreferenciados.forEach(function (item) {
            criarMarcador(
                item.registro,
                item.coordenadas
            );
        });

        atualizarResumo(registros, georreferenciados);

        if (georreferenciados.length > 0) {
            const limites = L.latLngBounds(
                georreferenciados.map(function (item) {
                    return item.coordenadas;
                })
            );

            mapa.fitBounds(limites, {
                padding: [40, 40],
                maxZoom: 17
            });

            mensagem(
                georreferenciados.length +
                ' avaliações localizadas no mapa.',
                'success'
            );

        } else {
            mapa.setView(
                CONFIG.centroInicial,
                CONFIG.zoomInicial
            );

            mensagem(
                registros.length
                    ? 'Existem avaliações cadastradas, mas nenhuma possui coordenadas GPS válidas.'
                    : 'Nenhuma avaliação de plantio encontrada para este cliente.',
                'warn'
            );
        }

        setTimeout(function () {
            mapa.invalidateSize();
        }, 200);
    }

    /* =====================================================
       BUSCAR DADOS DO PLANTIO.JS
       ===================================================== */

    async function carregarDados() {
        if (
            !window.PlantioAI ||
            typeof window.PlantioAI.getMapData !== 'function'
        ) {
            return false;
        }

        const resultado = await window.PlantioAI.getMapData();

        if (!resultado || resultado.pronto !== true) {
            return false;
        }

        const registros = Array.isArray(resultado.registros)
            ? resultado.registros
            : [];

        desenharPontos(registros);

        ultimaQuantidade = registros.length;

        return true;
    }

    /* =====================================================
       INICIALIZAÇÃO
       ===================================================== */

    async function iniciar() {
        localizarElementos();

        if (!elementos.mapa) {
            return;
        }

        try {
            criarMapa();

            mensagem(
                'Aguardando carregamento das avaliações de plantio…'
            );

            let tentativas = 0;

            const verificar = async function () {
                tentativas++;

                try {
                    const carregou = await carregarDados();

                    if (carregou) {
                        inicializado = true;
                        return;
                    }

                    if (tentativas >= CONFIG.limiteTentativas) {
                        mensagem(
                            'Não foi possível carregar os dados do Plantio. Verifique a inicialização do módulo.',
                            'error'
                        );
                        return;
                    }

                    setTimeout(verificar, CONFIG.intervaloAtualizacao);

                } catch (erro) {
                    console.error(
                        'Erro ao carregar avaliações:',
                        erro
                    );

                    if (tentativas >= CONFIG.limiteTentativas) {
                        mensagem(
                            'Erro ao carregar avaliações: ' +
                            (erro.message || String(erro)),
                            'error'
                        );
                        return;
                    }

                    setTimeout(verificar, CONFIG.intervaloAtualizacao);
                }
            };

            verificar();

        } catch (erro) {
            console.error('Erro ao iniciar mapa de plantio:', erro);

            mensagem(
                erro.message || 'Não foi possível iniciar o mapa.',
                'error'
            );
        }
    }

    /* =====================================================
       ATUALIZAÇÃO MANUAL
       ===================================================== */

    window.MapaPlantioAI = {
        atualizar: async function () {
            try {
                await carregarDados();
            } catch (erro) {
                console.error(erro);

                mensagem(
                    'Erro ao atualizar o mapa.',
                    'error'
                );
            }
        },

        centralizar: function () {
            if (mapa) {
                mapa.setView(
                    CONFIG.centroInicial,
                    CONFIG.zoomInicial
                );
            }
        },

        estado: function () {
            return {
                inicializado: inicializado,
                quantidade: ultimaQuantidade
            };
        }
    };

    /* =====================================================
       EVENTO DE INICIALIZAÇÃO
       ===================================================== */

    if (document.readyState === 'loading') {
        document.addEventListener(
            'DOMContentLoaded',
            iniciar
        );
    } else {
        iniciar();
    }

})();
