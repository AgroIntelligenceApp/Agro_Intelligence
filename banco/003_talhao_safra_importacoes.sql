-- JÁ APLICADO no projeto de produção (migração "talhao_safra_tch_e_importacoes_talhoes").
-- Mantido aqui para recriar o ambiente. Pré-requisitos: tabelas talhoes e safras e as funções
-- agro_sou_admin() e agro_cliente_id().

-- 1) TCH e ATR por talhão e safra (a produtividade muda a cada safra)
create table if not exists public.talhao_safra (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null,
  talhao_id uuid not null references public.talhoes(id) on delete cascade,
  safra_id uuid not null references public.safras(id) on delete cascade,
  tch_planejado numeric,
  tch_realizado numeric,
  atr_planejado numeric,
  atr_realizado numeric,
  atualizado_em timestamptz not null default now(),
  constraint talhao_safra_unico unique (talhao_id, safra_id)
);
create index if not exists idx_talhao_safra_cliente on public.talhao_safra (cliente_id, safra_id);
alter table public.talhao_safra enable row level security;

drop policy if exists ts_admin on public.talhao_safra;
create policy ts_admin on public.talhao_safra for all to authenticated
  using (public.agro_sou_admin()) with check (public.agro_sou_admin());
drop policy if exists ts_cliente_le on public.talhao_safra;
create policy ts_cliente_le on public.talhao_safra for select to authenticated
  using (cliente_id::text = public.agro_cliente_id());

revoke all on public.talhao_safra from anon;
revoke insert, update, delete on public.talhao_safra from authenticated;
grant select on public.talhao_safra to authenticated;

-- 2) Cadastro básico do talhão (somente administrador; campos vazios não sobrescrevem)
-- Função: public.agro_importar_talhoes_cadastro(p_cliente_id uuid, p_linhas jsonb)
-- Campos: codigo_bloco, codigo_talhao, nome_fazenda, area_hectares, variedade, ambiente_producao,
-- tipo_plantio, numero_corte, data_plantio, data_ultimo_corte, maturacao.
-- Talhão novo exige nome_fazenda; talhão existente é atualizado apenas nos campos informados.
-- (Código completo aplicado via MCP; ver o histórico do projeto.)

-- 3) TCH/ATR por safra (somente administrador; a safra precisa pertencer ao cliente)
-- Função: public.agro_importar_talhao_safra(p_cliente_id uuid, p_safra_id uuid, p_linhas jsonb)
-- Upsert por (talhao_id, safra_id); campos vazios mantêm o valor já gravado.

-- 4) Permissões das funções: somente usuários autenticados (anon e public sem execução)
-- revoke execute on function public.agro_importar_talhoes_cadastro(uuid,jsonb) from public, anon;
-- revoke execute on function public.agro_importar_talhao_safra(uuid,uuid,jsonb) from public, anon;
-- grant execute on function public.agro_importar_talhoes_cadastro(uuid,jsonb) to authenticated;
-- grant execute on function public.agro_importar_talhao_safra(uuid,uuid,jsonb) to authenticated;
