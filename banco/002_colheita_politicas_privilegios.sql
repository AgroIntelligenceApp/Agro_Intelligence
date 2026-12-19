-- Qualidade da Colheita — políticas RLS, índices e privilégios.
-- JÁ APLICADO no projeto de produção em dezembro/2026 (migrações "endurecer_privilegios_public" e
-- "colheita_politicas_e_indices"). Mantido aqui para recriar o ambiente. É idempotente.
--
-- Pré-requisito: a tabela public.avaliacoes_colheita, a coluna public.clientes.mod_colheita e as funções
-- agro_cliente_id(), agro_sou_admin() e colheita_salvar_faixa() já existem no banco (ver README).

-- 1) Segunda camada de proteção (o RLS continua sendo a primeira).
--    O app não usa TRUNCATE/TRIGGER/REFERENCES e nenhuma tela pública escreve como "anon".
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;
revoke insert, update, delete on all tables in schema public from anon;

-- 2) avaliacoes_colheita: mesmas regras do plantio (autoria validada + exclusão do próprio cliente)
drop policy if exists ac_insert on public.avaliacoes_colheita;
create policy ac_insert on public.avaliacoes_colheita for insert to authenticated
  with check (cliente_id::text = public.agro_cliente_id() and criado_por = auth.uid());

drop policy if exists ac_update on public.avaliacoes_colheita;
create policy ac_update on public.avaliacoes_colheita for update to authenticated
  using (cliente_id::text = public.agro_cliente_id())
  with check (cliente_id::text = public.agro_cliente_id() and criado_por = auth.uid());

drop policy if exists ac_delete on public.avaliacoes_colheita;
create policy ac_delete on public.avaliacoes_colheita for delete to authenticated
  using (cliente_id::text = public.agro_cliente_id());

-- 3) Índices duplicados (permanecem: avaliacoes_colheita_local_id_key e idx_avaliacoes_colheita_cliente_safra)
drop index if exists public.avaliacoes_colheita_local_uq;
drop index if exists public.uq_avaliacoes_colheita_local_id;
drop index if exists public.idx_avaliacoes_colheita_safra;

-- 4) Tabela legada sem uso (as faixas da colheita ficam em qualidade_faixas, modulo = 'colheita').
--    Só apaga se estiver vazia.
do $$
begin
  if to_regclass('public.qualidade_colheita_faixas') is not null
     and exists (select 1 from public.qualidade_colheita_faixas) then
    raise exception 'qualidade_colheita_faixas possui dados; nada foi apagado.';
  end if;
end $$;
drop table if exists public.qualidade_colheita_faixas;
