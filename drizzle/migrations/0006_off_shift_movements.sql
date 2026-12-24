-- Dinheiro que entrou ou saiu da gaveta com o caixa fechado, informado por quem
-- recebe o repasse e aprovado pelo Auditor.
--
-- O turno novo já abre com o valor contado, portanto com este dinheiro dentro.
-- Por isso o lançamento aprovado entra no turno ANTERIOR: aparece em Vendas e no
-- DRE sem mudar a gaveta. Os totais gravados no fechamento não são alterados.
CREATE TABLE public.off_shift_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Turno que estava fechado quando o dinheiro se moveu.
  shift_id uuid NOT NULL REFERENCES public.shifts(id) ON DELETE CASCADE,
  unit_id uuid NOT NULL REFERENCES public.units(id),
  reported_by uuid NOT NULL,
  transaction_type text NOT NULL CHECK (transaction_type IN ('income', 'expense')),
  category text NOT NULL,
  amount numeric NOT NULL CHECK (amount > 0 AND amount <= 100000),
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 5 AND 200),
  occurred_on date NOT NULL,
  photo_url text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by uuid,
  decided_at timestamptz,
  decision_note text,
  transaction_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (transaction_type = 'income' AND category IN
      ('Bebida', 'Assinatura Nova', 'Renovação', 'Upgrade', 'Serviços', 'Produtos'))
    OR (transaction_type = 'expense' AND category IN
      ('Limpeza e descartáveis', 'Copa e bebidas', 'Lanche/alimentação', 'Manutenção predial',
       'Adiantamento de comissão', 'Diária/pagamento de serviço', 'Transporte e entregas', 'Outros'))
  )
);
--> statement-breakpoint
CREATE INDEX off_shift_movements_shift ON public.off_shift_movements (shift_id);
--> statement-breakpoint
CREATE INDEX off_shift_movements_pending ON public.off_shift_movements (created_at)
  WHERE status = 'pending';
--> statement-breakpoint
ALTER TABLE public.off_shift_movements ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Os privilégios padrão do projeto dão tudo a anon e authenticated.
REVOKE ALL ON public.off_shift_movements FROM PUBLIC, anon, authenticated, service_role;
--> statement-breakpoint
GRANT SELECT ON public.off_shift_movements TO authenticated, service_role;
--> statement-breakpoint
-- Só o Auditor lê; a gravação passa apenas pelas duas funções abaixo.
CREATE POLICY off_shift_movements_auditor_select ON public.off_shift_movements
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'auditor'));
--> statement-breakpoint
-- Recebe o repasse e guarda os movimentos na mesma transação: ou grava tudo, ou nada.
CREATE FUNCTION public.receive_handover_with_movements(
  _pending_shift_id uuid, _quantities jsonb, _notes text, _movements jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _result jsonb;
  _shift public.shifts%ROWTYPE;
BEGIN
  IF jsonb_typeof(_movements) IS DISTINCT FROM 'array'
     OR jsonb_array_length(_movements) NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION 'Informe de 1 a 10 movimentos.';
  END IF;

  -- Confere sessão, unidade e situação do turno.
  _result := public.receive_handover(_pending_shift_id, _quantities, _notes);
  SELECT * INTO _shift FROM public.shifts WHERE id = _pending_shift_id;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(_movements) m
    WHERE (m->>'occurred_on') IS NULL
       OR (m->>'occurred_on')::date NOT BETWEEN
          (_shift.closed_at AT TIME ZONE 'America/Manaus')::date
          AND (now() AT TIME ZONE 'America/Manaus')::date
  ) THEN
    RAISE EXCEPTION 'A data do movimento deve ficar entre o fechamento e hoje.';
  END IF;

  INSERT INTO public.off_shift_movements (
    shift_id, unit_id, reported_by, transaction_type, category, amount,
    description, occurred_on, photo_url
  )
  SELECT _shift.id, _shift.unit_id, _uid, m->>'transaction_type', m->>'category',
         ROUND((m->>'amount')::numeric, 2), btrim(m->>'description'),
         (m->>'occurred_on')::date, NULLIF(m->>'photo_url', '')
  FROM jsonb_array_elements(_movements) m;

  RETURN _result;
END; $function$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.receive_handover_with_movements(uuid, jsonb, text, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.receive_handover_with_movements(uuid, jsonb, text, jsonb)
  TO authenticated;
--> statement-breakpoint
CREATE FUNCTION public.decide_off_shift_movement(
  _movement_id uuid, _approve boolean, _note text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _m public.off_shift_movements%ROWTYPE;
  _closed_at timestamptz;
  _tx uuid;
BEGIN
  IF _uid IS NULL OR NOT public.has_role(_uid, 'auditor') THEN
    RAISE EXCEPTION 'Acesso restrito ao auditor.';
  END IF;
  IF _approve IS NULL THEN RAISE EXCEPTION 'Decisão inválida.'; END IF;

  SELECT * INTO _m FROM public.off_shift_movements
  WHERE id = _movement_id AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Movimento não encontrado ou já decidido.'; END IF;
  IF NOT _approve AND char_length(btrim(COALESCE(_note, ''))) < 5 THEN
    RAISE EXCEPTION 'Explique por que o movimento foi recusado.';
  END IF;

  IF _approve THEN
    SELECT closed_at INTO _closed_at FROM public.shifts WHERE id = _m.shift_id;
    INSERT INTO public.transactions (
      shift_id, unit_id, user_id, transaction_type, category, payment_method,
      amount, description, photo_url, created_at
    ) VALUES (
      _m.shift_id, _m.unit_id, _m.reported_by, _m.transaction_type,
      (CASE WHEN _m.transaction_type = 'income' THEN _m.category ELSE 'Despesa' END)
        ::public.transaction_category,
      CASE WHEN _m.transaction_type = 'income' THEN 'Dinheiro'::public.payment_method END,
      _m.amount,
      CASE WHEN _m.transaction_type = 'expense' THEN '[' || _m.category || '] ' ELSE '' END
        || 'Com o caixa fechado: ' || _m.description,
      _m.photo_url,
      -- Meio-dia do dia informado, sempre depois do fechamento e nunca depois do aviso.
      LEAST(
        GREATEST(
          (_m.occurred_on + time '12:00') AT TIME ZONE 'America/Manaus',
          _closed_at + interval '1 second'
        ),
        _m.created_at
      )
    ) RETURNING id INTO _tx;
  END IF;

  UPDATE public.off_shift_movements
  SET status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
      decided_by = _uid, decided_at = now(),
      decision_note = NULLIF(btrim(COALESCE(_note, '')), ''), transaction_id = _tx
  WHERE id = _movement_id;
END; $function$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.decide_off_shift_movement(uuid, boolean, text)
  FROM PUBLIC, anon, authenticated, service_role;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.decide_off_shift_movement(uuid, boolean, text) TO authenticated;
--> statement-breakpoint
NOTIFY pgrst, 'reload schema';
