-- Causa real de uma divergência, confirmada pelo Auditor depois de apurar.
--
-- É a memória da IA: estes casos entram como precedente nas próximas análises
-- e permitem medir quantas vezes o diagnóstico acertou. Nenhum turno é alterado.
CREATE TABLE public.shift_verdicts (
  shift_id uuid PRIMARY KEY REFERENCES public.shifts(id) ON DELETE CASCADE,
  -- Relatório que estava na tela; nulo se ele não foi salvo.
  investigation_id uuid REFERENCES public.shift_investigations(id) ON DELETE SET NULL,
  cause text NOT NULL CHECK (cause IN (
    'domingo_sem_turno', 'venda_errada', 'venda_nao_lancada', 'saida_nao_lancada',
    'troco', 'erro_contagem', 'erro_app', 'sem_explicacao', 'outra'
  )),
  note text NOT NULL CHECK (char_length(btrim(note)) BETWEEN 5 AND 500),
  ai_result text NOT NULL CHECK (ai_result IN ('acertou', 'parcial', 'errou')),
  decided_by uuid NOT NULL,
  decided_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX shift_verdicts_recent ON public.shift_verdicts (decided_at DESC);
--> statement-breakpoint
ALTER TABLE public.shift_verdicts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Os privilégios padrão do projeto dão tudo a anon e authenticated.
REVOKE ALL ON public.shift_verdicts FROM PUBLIC, anon, authenticated, service_role;
--> statement-breakpoint
GRANT SELECT ON public.shift_verdicts TO authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.shift_verdicts TO service_role;
--> statement-breakpoint
-- Só o Auditor lê; a gravação passa pelo servidor, que confere o papel.
CREATE POLICY shift_verdicts_auditor_select ON public.shift_verdicts
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'auditor'));
--> statement-breakpoint
NOTIFY pgrst, 'reload schema';
