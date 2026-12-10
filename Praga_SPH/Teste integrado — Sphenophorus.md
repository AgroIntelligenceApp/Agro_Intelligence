# Teste integrado — Sphenophorus

## Arquivos a publicar

Coloque estes arquivos no mesmo diretório raiz do GitHub Pages:

- `modulo_pragas.html`
- `lancamento_sphenophorus.html`
- `relatorio_sphenophorus.html`
- `mapa_sphenophorus.html`
- `offline-db.js`
- `supabase.min.js`
- `sw.js`

Mantenha também os arquivos existentes que o projeto já usa, como `pagina_inicial.html`, `login-cadastro.html`, `logo.png` e páginas de navegação do sistema. O site precisa ser servido em HTTPS (o GitHub Pages oferece HTTPS) para o service worker funcionar.

## Preparação obrigatória do Supabase

Antes do teste offline, execute uma única vez o conteúdo de `migracao_offline_sphenophorus.sql` no SQL Editor do Supabase. A coluna `id_offline` e o índice único parcial são usados para impedir que um envio repetido crie duas avaliações. A migração não altera as políticas de acesso (RLS) existentes.

## Teste online

1. Publique todos os arquivos e abra o site conectado à internet.
2. Entre com o usuário que fará o trabalho de campo e abra **Pragas e Doenças**. Isso atualiza o cache local da lista de talhões e instala o service worker.
3. Recarregue uma vez a página após a instalação do service worker. Abra um talhão e confira os dados exibidos no formulário.
4. Faça um lançamento conectado. Confirme que aparece a mensagem de sincronização concluída e que a avaliação aparece no relatório e no mapa.
5. No relatório, confira filtros, média ponderada, evolução mensal, lista de talhões pendentes e use **Imprimir / Salvar como PDF** para abrir a impressão do navegador.
6. No mapa, confira se os polígonos aparecem. Cinza significa sem amostragem; verde, amarelo e vermelho representam as faixas indicativas do formulário, não uma prescrição de manejo.

## Teste offline

1. Ainda conectado, abra o módulo e certifique-se de que os talhões que serão visitados aparecem na tabela.
2. Recarregue a página depois que o service worker estiver instalado. Em seguida, desligue a rede (modo avião) e volte ao módulo. O aviso deve indicar que a lista veio do cache.
3. Abra um talhão e registre uma amostragem. A tela deve confirmar que foi guardada neste dispositivo, sem afirmar que já foi enviada ao servidor.
4. Feche e reabra a tela enquanto ainda estiver offline: o formulário e a página devem carregar; o lançamento continuará na fila local.
5. Reconecte. A página de lançamento tenta enviar automaticamente; se estiver no painel, ele também verifica a fila. Se houver erro, o aviso mantém o dado local e oferece **Sincronizar novamente**.
6. Depois da confirmação de envio, confira no relatório ou no Supabase que existe apenas um registro para aquela avaliação.

## Limites importantes desta versão

O primeiro carregamento, login, lista de talhões e autenticação precisam ser preparados online no mesmo navegador/dispositivo. O cache de talhões é atualizado quando o painel é aberto online. Lançamentos pendentes ficam armazenados localmente neste navegador; limpar dados do site/navegador pode removê-los antes da sincronização. O envio é retomado quando a aplicação volta a estar aberta e conectada (ou quando a tela do lançamento detecta o evento de rede), não há garantia de envio enquanto o navegador estiver totalmente fechado.

Relatórios e mapas consultam o Supabase e precisam de conexão para buscar dados atuais. A geração de PDF usa a impressão do próprio navegador; no diálogo de impressão escolha **Salvar como PDF**.
