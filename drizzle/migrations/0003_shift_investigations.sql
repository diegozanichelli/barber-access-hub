-- Diagnósticos de turno gerados pela IA, com histórico permanente.
--
-- Uma linha automática por turno e etapa (fechamento ou repasse); cada
-- "Analisar de novo" do Auditor acrescenta uma linha manual, sem apagar a
-- anterior. Nenhum turno, contagem ou lançamento é alterado por esta tabela.
CREATE TABLE public.shift_investigations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shift_id uuid NOT NULL REFERENCES public.shifts(id) ON DELETE CASCADE,
  stage text NOT NULL CHECK (stage IN ('fechamento', 'repasse')),
  origin text NOT NULL CHECK (origin IN ('auto', 'manual')),
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'failed')),
  attempts integer NOT NULL DEFAULT 1,
  risk text CHECK (risk IN ('baixo', 'medio', 'alto')),
  facts jsonb,
  report jsonb,
  error text,
  requested_by uuid,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shift_investigations_done_has_report CHECK (
    status <> 'done'
    OR (risk IS NOT NULL AND facts IS NOT NULL AND report IS NOT NULL AND completed_at IS NOT NULL)
  )
);
--> statement-breakpoint
-- É este índice que impede duas análises automáticas (e dois custos de IA)
-- para a mesma divergência quando operador e Auditor disparam juntos.
CREATE UNIQUE INDEX shift_investigations_one_auto_per_stage
  ON public.shift_investigations (shift_id, stage) WHERE origin = 'auto';
--> statement-breakpoint
CREATE INDEX shift_investigations_shift
  ON public.shift_investigations (shift_id, completed_at DESC);
--> statement-breakpoint
CREATE INDEX shift_investigations_recent
  ON public.shift_investigations (completed_at DESC) WHERE status = 'done';
--> statement-breakpoint
ALTER TABLE public.shift_investigations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Os privilégios padrão do projeto dão tudo a anon e authenticated.
REVOKE ALL ON public.shift_investigations FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.shift_investigations TO authenticated;
--> statement-breakpoint
GRANT ALL ON public.shift_investigations TO service_role;
--> statement-breakpoint
-- Só o Auditor lê: o relatório levanta hipóteses sobre pessoas da equipe.
-- Não há política de escrita; só o servidor (service_role) grava.
CREATE POLICY shift_investigations_auditor_select ON public.shift_investigations
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'auditor'));
--> statement-breakpoint
NOTIFY pgrst, 'reload schema';
