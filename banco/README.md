# Banco de dados (Supabase) — Agro Intelligence

Scripts SQL que descrevem as mudanças aplicadas no banco, numerados em ordem.
Eles **não são carregados pelo site**: servem para registro e para recriar o banco do zero.

| Arquivo | O que faz | Situação |
|---|---|---|
| `001_faixas_qualidade_plantio.sql` | Faixas de qualidade do plantio (`qualidade_faixas`) | Aplicado |
| `002_colheita_politicas_privilegios.sql` | Políticas RLS e privilégios da colheita | Aplicado |
| `003_talhao_safra_importacoes.sql` | TCH/ATR por talhão e safra; funções de importação | Aplicado |
| `004_cadastro_tch_planejado_e_safras.sql` | Cadastro do talhão aceita TCH planejado | Aplicado |
| `005_pragas_migracao_offline_sphenophorus.sql` | Migração do módulo de pragas (Sphenophorus, offline) | Verificar antes de reaplicar |

## Regras
- Cada mudança no banco vira um arquivo novo com o próximo número. Não editar arquivos já aplicados.
- Mudanças são aditivas: criar o que falta, nunca apagar dados do plantio.
- Nunca colocar a chave `service_role` em arquivos do site.
