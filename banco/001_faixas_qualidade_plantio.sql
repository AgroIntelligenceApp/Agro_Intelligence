-- =====================================================================
-- AGRO INTELLIGENCE - Módulo Qualidade / Plantio
-- Faixas de qualidade configuráveis por cliente.
-- ONDE RODAR: Supabase > SQL Editor (cole o arquivo inteiro). Pode rodar de novo sem problema.
-- NÃO altera avaliacoes_plantio nem as políticas RLS que já existem.
-- Faixas (limites inclusivos como abaixo):
--   Crítico inferior : valor <  limite_critico_inferior
--   Atenção inferior : limite_critico_inferior <= valor < ideal_minimo
--   Ideal            : ideal_minimo <= valor <= ideal_maximo
--   Atenção superior : ideal_maximo < valor <= limite_critico_superior
--   Crítico superior : valor >  limite_critico_superior
-- =====================================================================

-- 1) Administradores da plataforma
create table if not exists public.agro_admins (user_id uuid primary key);
alter table public.agro_admins enable row level security;   -- sem políticas: só funções internas leem
-- O administrador NÃO é mais cadastrado aqui com um UUID fixo (o valor anterior estava errado e não
-- correspondia a nenhum usuário). Cadastre o seu usuário real, por exemplo:
--   insert into public.agro_admins (user_id)
--   select id from auth.users where email = '<whatsapp>@app.ndvi' on conflict do nothing;

create or replace function public.agro_sou_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.agro_admins where user_id = auth.uid())
$$;

-- 2) Cliente do usuário logado (login = WHATSAPP@app.ndvi)
create or replace function public.agro_cliente_id() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select u.cliente_id::text from public.usuarios u
      where u.whatsapp = split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1) limit 1),
    (select c.id::text from public.clientes c
      where c.whatsapp = split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1) limit 1))
$$;

-- 3) Tabela de faixas (uma linha por cliente + módulo + indicador)
create table if not exists public.qualidade_faixas (
  id uuid primary key default gen_random_uuid(),
  cliente_id text not null,
  modulo text not null default 'plantio',
  indicador text not null check (indicador in
    ('gemas_totais','gemas_viaveis','espacamento','cobricao','profundidade_sulco')),
  unidade text,
  limite_critico_inferior numeric not null,
  ideal_minimo numeric not null,
  ideal_maximo numeric not null,
  limite_critico_superior numeric not null,
  ativo boolean not null default true,
  origem text not null default 'planilha',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint qualidade_faixas_ordem check (
    limite_critico_inferior >= 0
    and limite_critico_inferior <= ideal_minimo
    and ideal_minimo <= ideal_maximo
    and ideal_maximo <= limite_critico_superior),
  constraint qualidade_faixas_uq unique (cliente_id, modulo, indicador)
);

-- 4) Segurança: cada cliente só LÊ as próprias faixas; a gravação é feita só pela função abaixo
alter table public.qualidade_faixas enable row level security;
drop policy if exists qf_leitura on public.qualidade_faixas;
create policy qf_leitura on public.qualidade_faixas for select to authenticated
  using (cliente_id = public.agro_cliente_id() or public.agro_sou_admin());
revoke all on public.qualidade_faixas from anon;
revoke insert, update, delete on public.qualidade_faixas from authenticated;
grant select on public.qualidade_faixas to authenticated;

-- 5) Importação da planilha (valida tudo no servidor e grava de forma atômica)
create or replace function public.qualidade_importar_faixas(p_modulo text, p_itens jsonb, p_whatsapp text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cliente text;
  v_w text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  it jsonb; ind text; ci numeric; imin numeric; imax numeric; cs numeric;
  n int := 0; v_des int := 0; v_un text;
begin
  if auth.uid() is null then raise exception 'Faça login para continuar.'; end if;
  if p_modulo is distinct from 'plantio' then raise exception 'Módulo não suportado: %', p_modulo; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Nenhum indicador para gravar.';
  end if;

  if v_w <> '' then
    if not public.agro_sou_admin() then raise exception 'Somente administradores podem configurar outro cliente.'; end if;
    select c.id::text into v_cliente from public.clientes c where c.whatsapp = v_w limit 1;
    if v_cliente is null then raise exception 'Cliente não encontrado para este WhatsApp.'; end if;
  else
    v_cliente := public.agro_cliente_id();
    if v_cliente is null then raise exception 'Não foi possível identificar o seu cliente.'; end if;
  end if;

  for it in select value from jsonb_array_elements(p_itens) loop
    ind := it ->> 'indicador';
    if ind is null or ind not in ('gemas_totais','gemas_viaveis','espacamento','cobricao','profundidade_sulco') then
      raise exception 'Indicador não permitido: %', coalesce(ind, '(vazio)');
    end if;
    ci := (it ->> 'limite_critico_inferior')::numeric;  imin := (it ->> 'ideal_minimo')::numeric;
    imax := (it ->> 'ideal_maximo')::numeric;           cs := (it ->> 'limite_critico_superior')::numeric;
    if ci is null or imin is null or imax is null or cs is null then
      raise exception 'Indicador %: preencha os 4 limites.', ind;
    end if;
    if ci < 0 or not (ci <= imin and imin <= imax and imax <= cs) then
      raise exception 'Indicador %: os limites devem ser positivos e estar em ordem crescente.', ind;
    end if;
    v_un := case ind when 'gemas_totais' then 'unidades' when 'gemas_viaveis' then 'unidades'
                     when 'espacamento' then 'm' else 'cm' end;
    insert into public.qualidade_faixas
      (cliente_id, modulo, indicador, unidade, limite_critico_inferior, ideal_minimo, ideal_maximo, limite_critico_superior, ativo, origem, atualizado_em)
    values (v_cliente, p_modulo, ind, v_un, ci, imin, imax, cs, true, 'planilha', now())
    on conflict (cliente_id, modulo, indicador) do update set
      unidade = excluded.unidade, limite_critico_inferior = excluded.limite_critico_inferior,
      ideal_minimo = excluded.ideal_minimo, ideal_maximo = excluded.ideal_maximo,
      limite_critico_superior = excluded.limite_critico_superior,
      ativo = true, origem = 'planilha', atualizado_em = now();
    n := n + 1;
  end loop;

  -- indicador em branco na planilha = não usado: desativa os que não vieram
  update public.qualidade_faixas f set ativo = false, atualizado_em = now()
   where f.cliente_id = v_cliente and f.modulo = p_modulo and f.ativo
     and f.indicador not in (select x.value ->> 'indicador' from jsonb_array_elements(p_itens) x);
  get diagnostics v_des = row_count;

  return jsonb_build_object('ok', true, 'cliente_id', v_cliente, 'gravados', n, 'desativados', v_des);
end $$;

-- 6) Acompanhamento para o administrador: quais clientes já configuraram
create or replace function public.qualidade_faixas_status(p_modulo text default 'plantio')
returns table (cliente_id text, nome text, whatsapp text, configurados int, ultima_atualizacao timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.agro_sou_admin() then raise exception 'Sem permissão'; end if;
  return query
    select c.id::text, c.nome::text, c.whatsapp::text,
           (count(f.id) filter (where f.ativo))::int, max(f.atualizado_em)
      from public.clientes c
      left join public.qualidade_faixas f on f.cliente_id = c.id::text and f.modulo = p_modulo
     group by c.id, c.nome, c.whatsapp
     order by max(f.atualizado_em) desc nulls last, c.nome;
end $$;

-- 7) Permissões de execução
revoke all on function public.agro_sou_admin() from public, anon;
revoke all on function public.agro_cliente_id() from public, anon;
revoke all on function public.qualidade_importar_faixas(text, jsonb, text) from public, anon;
revoke all on function public.qualidade_faixas_status(text) from public, anon;
grant execute on function public.agro_sou_admin() to authenticated;
grant execute on function public.agro_cliente_id() to authenticated;
grant execute on function public.qualidade_importar_faixas(text, jsonb, text) to authenticated;
grant execute on function public.qualidade_faixas_status(text) to authenticated;

-- Conferência (deve listar a política qf_leitura com cmd = SELECT)
select policyname, cmd, roles from pg_policies
 where schemaname = 'public' and tablename = 'qualidade_faixas';
