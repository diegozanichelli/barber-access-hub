-- Cada conferência de contagem de caixa, inclusive as que não bateram.
--
-- Sem isto, quem errava, recontava e acertava não deixava rastro: só a última
-- contagem ia para cash_counts. Nenhum turno ou contagem existente é alterado.
CREATE TABLE public.cash_count_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id uuid NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  -- Nulo na abertura (o turno ainda não existe). Apagar um turno não apaga o rastro.
  shift_id uuid REFERENCES public.shifts(id) ON DELETE SET NULL,
  count_type text NOT NULL CHECK (count_type IN ('opening', 'closing', 'handover')),
  counted_by uuid NOT NULL,
  quantities jsonb NOT NULL,
  counted_total numeric(12, 2) NOT NULL,
  expected_total numeric(12, 2),
  matched boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX cash_count_attempts_recent ON public.cash_count_attempts (created_at DESC);
--> statement-breakpoint
CREATE INDEX cash_count_attempts_shift ON public.cash_count_attempts (shift_id);
--> statement-breakpoint
ALTER TABLE public.cash_count_attempts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Os privilégios padrão do projeto dão tudo a anon e authenticated.
REVOKE ALL ON public.cash_count_attempts FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.cash_count_attempts TO authenticated;
--> statement-breakpoint
-- O servidor só acrescenta e lê: nem ele altera ou apaga uma tentativa.
REVOKE ALL ON public.cash_count_attempts FROM service_role;
--> statement-breakpoint
GRANT SELECT, INSERT ON public.cash_count_attempts TO service_role;
--> statement-breakpoint
-- Só o Auditor lê: a linha contém o valor esperado, que quem conta não pode ver.
CREATE POLICY cash_count_attempts_auditor_select ON public.cash_count_attempts
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'auditor'));
--> statement-breakpoint
NOTIFY pgrst, 'reload schema';
