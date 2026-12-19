# Qualidade da Colheita — Agro Intelligence

## Como funciona
- Amostra fixa de **10 m²**. Pesos em kg de ponteiro, soqueira, inteira, tolete, pedaço e estilhaço; **1 kg na amostra = 1 t/ha**.
- **Perda total** (`total_ton_perda`) = soma dos 6 materiais, em t/ha.
- **Pisoteio** = ruas pisadas (de 10) × 10, em %.
- Cada avaliação guarda **safra**, porte/turno/colhedora (opcionais), talhão e **GPS** (obrigatório ao criar).
- Funciona **offline** (IndexedDB) e sincroniza ao reconectar. Edição e exclusão disponíveis; excluir um registro já sincronizado exige internet.
- **Faixas** (crítico / atenção / ideal) ficam em `qualidade_faixas` (`modulo = 'colheita'`), por cliente, e colorem resumo, relatórios e mapa. Só o administrador as define (`configurar_faixas.html`, que chama a função `colheita_salvar_faixa`).
- Mapa: **calor** ou **pontos coloridos pela faixa**, por indicador. Filtros por safra, fazenda e período em resumo, relatórios e mapa.

## Banco de dados (Supabase)
Tabela `avaliacoes_colheita` (única por `local_id`), coluna `clientes.mod_colheita`, funções `colheita_salvar_faixa`,
`agro_importar_avaliacoes_colheita`, `agro_cliente_id`, `agro_sou_admin`. Políticas e privilégios: `banco/002_colheita_politicas_privilegios.sql`.
Não desative o RLS.

## Habilitar o módulo para um cliente
Pela tela do administrador `/admin_clientes.html` (marcar **Colheita** na linha do cliente). Essa tela também cadastra clientes e vincula usuários.

## Uso offline no campo
1. **Uma vez, com internet**, abra `lancamentos.html` e faça login. Isso guarda talhões, safras, faixas e os arquivos do módulo no aparelho.
2. No celular, use "Adicionar à tela inicial" para abrir o módulo como aplicativo.
3. No campo, lance as amostras normalmente (o GPS não precisa de internet). Ficam como **Pendente** e são enviadas sozinhas quando o sinal voltar.
4. Se a sessão expirar durante o dia, os lançamentos continuam salvos; basta entrar de novo, com internet, para enviar.
O mapa precisa de internet para desenhar o fundo (OpenStreetMap), mas os dados continuam salvos.

## Configuração
URL e chave pública (anon) do Supabase ficam em `/config.js`. Nunca coloque a `service_role` em arquivos do site.
