-- Executar uma única vez no Supabase SQL Editor antes de testar a sincronização offline.
-- A coluna guarda o UUID criado no dispositivo e o índice único evita duplicatas
-- se o servidor gravar a avaliação mas a confirmação de rede se perder.
ALTER TABLE public.monitoramentos_pragas
  ADD COLUMN IF NOT EXISTS id_offline uuid;

-- PostgreSQL permite múltiplos NULL em índice UNIQUE; por isso o índice completo
-- não afeta os registros antigos que não possuem id_offline.
CREATE UNIQUE INDEX IF NOT EXISTS monitoramentos_pragas_id_offline_uidx
  ON public.monitoramentos_pragas (id_offline);

-- Não altera políticas RLS existentes. A role autenticada continuará sujeita
-- às permissões já configuradas na tabela monitoramentos_pragas.
