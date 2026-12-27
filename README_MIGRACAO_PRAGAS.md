# Reorganização do módulo Pragas

Estrutura proposta:
- `pragas/modulo_pragas.html`: painel central/menu de pragas e talhões Sphenophorus.
- `pragas/sphenophorus/`: lançamento, relatório, mapa, cache offline, service worker e migração SQL de Sphenophorus.
- `pragas/cigarrinha/`, `broca_armadilha/`, `migdolus/`: pastas preparadas; recursos ainda indisponíveis continuam marcados “Em breve”.
- `modulo_pragas.html` na raiz: redirecionamento temporário para manter links antigos.

O `dashboard.html` publicado já aponta para `pragas/modulo_pragas.html`; não precisa ser substituído nesta etapa. Faça upload desta estrutura na raiz do repositório, confira o fluxo com login, então remova a pasta antiga `Praga_SPH/` após confirmar que todos os links estão funcionando. Os arquivos soltos antigos `lancamento_sphenophorus.html` e `modulo_pragas.html` podem ser removidos em limpeza posterior (mantendo por enquanto o redirect `modulo_pragas.html`).

A migração não altera o esquema do Supabase. Se `migracao_offline_sphenophorus.sql` ainda não foi executada, isso continua necessário para sincronização offline idempotente.
