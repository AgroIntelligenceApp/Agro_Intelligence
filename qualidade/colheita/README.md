# Frente de Colheita — Agro Intelligence

## Implantação
1. Execute `001_colheita.sql` no SQL Editor do Supabase.
2. Publique os arquivos desta pasta em `qualidade/colheita/`.
3. Substitua `qualidade/modulo_qualidade.html` pelo arquivo de integração incluído no pacote.
4. Acesse a Central de Qualidade e abra Frente de Colheita.

## Metodologia
- Amostra fixa de 10 m².
- Registrar em kg: ponteiro, soqueira, inteira, tolete, pedaço e estilhaço.
- Para cada material, o valor em kg da amostra equivale numericamente a t/ha.
- Pisoteio: contar ruas pisadas em 10 ruas; percentual = ruas pisadas × 10.
- GPS obrigatório no lançamento.
- Banco local IndexedDB separado do Plantio e sincronização posterior.

## Segurança
A tabela de avaliações usa `fn_cliente_id_do_usuario()` e `criado_por = auth.uid()` nas políticas RLS. Não desative RLS.
