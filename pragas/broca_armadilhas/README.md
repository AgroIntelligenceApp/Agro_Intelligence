# Broca Armadilhas

Monitoramento da broca-da-cana por armadilhas de feromônio: instalação por localização no mapa, coleta de mariposas (com foto opcional), recomendação de controle por bloco e acompanhamento das aplicações.

## Telas
- `menu.html`: entrada do módulo (Mapa e coletas, Relatório, Controle).
- `mapa.html`: instalação de armadilhas tocando no mapa, coleta e reinstalação. Funciona sem internet (fila no aparelho).
- `relatorio.html`: talhões aptos ao monitoramento, situação das armadilhas e recomendações por bloco.
- `controle.html`: recomendações abertas, prazo e registro da aplicação com o residual do produto.

Os parâmetros do cliente (limites por mês, dias para entrar no talhão, produtos e residual, blocos e parâmetros gerais) ficam na Central de Importações, no card "Broca Armadilhas".

## Regras principais
- Cada armadilha cobre até 50 ha de talhões (limite em `broca_config`).
- Blocos reúnem talhões com o mesmo estágio de corte e maturação, até 500 ha.
- Recomendação: quando 60% das armadilhas com coleta do bloco passam do limite do mês, o bloco inteiro é liberado para aplicação, com prazo de 7 dias.
- Após a aplicação, o monitoramento volta ao bloco quando termina o residual do produto.

## Arquivos
- `broca.js`: regras compartilhadas pelas telas (ponto no talhão, aptidão, situação da armadilha, limite de área).

## Banco de dados
Tabelas `broca_*` (armadilhas, talhões cobertos, coletas, configuração, limites por mês, regras de entrada, blocos, produtos, recomendações e aplicações). Migrações em `banco/010` a `banco/014`.
