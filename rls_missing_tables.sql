-- RLS policies para 4 tabelas sem policies: auth_attempts, cpf_docs_finais, cron_secrets, deposit_events
-- Rodar no Supabase SQL Editor

-- auth_attempts: rate-limit table, managed by RPC functions (service_role)
-- anon/authenticated should NOT read/write directly
CREATE POLICY "auth_attempts_service_only" ON public.auth_attempts
  FOR ALL USING (false);

-- cpf_docs_finais: bloqueio antifraude — users can read own, insert own
CREATE POLICY "cpf_docs_finais_select_own" ON public.cpf_docs_finais
  FOR SELECT USING (auth.uid() IS NOT NULL AND user_email = auth.jwt()->>'email');

CREATE POLICY "cpf_docs_finais_insert_own" ON public.cpf_docs_finais
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND user_email = auth.jwt()->>'email');

-- cron_secrets: internal config, no client access
CREATE POLICY "cron_secrets_deny_all" ON public.cron_secrets
  FOR ALL USING (false);

-- deposit_events: webhook events, read-only for authenticated users on their deposits
CREATE POLICY "deposit_events_select_own" ON public.deposit_events
  FOR SELECT USING (
    auth.uid() IS NOT NULL
    AND deposit_id IN (SELECT id FROM public.deposits WHERE user_id = auth.uid())
  );

CREATE POLICY "deposit_events_insert_service" ON public.deposit_events
  FOR INSERT WITH CHECK (false);
