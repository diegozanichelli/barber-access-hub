-- O esperado do fechamento é gravado quando o turno fecha. Estornar, editar,
-- excluir ou relançar um lançamento depois disso mudava o caixa, mas não esse
-- número, e a diferença do turno ficava errada.
--
-- Soma-se só o efeito da mudança, em vez de recalcular o turno inteiro: há
-- fechamentos antigos com acertos próprios que um recálculo desfaria.
CREATE FUNCTION public.transaction_cash_effect(_t public.transactions) RETURNS numeric
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $function$
  -- A mesma regra de shift_expected_cash.
  SELECT CASE
    WHEN _t.reverses_transaction_id IS NOT NULL OR _t.reversed_at IS NOT NULL THEN 0
    WHEN _t.transaction_type = 'income' AND _t.payment_method = 'Dinheiro' THEN _t.amount
    WHEN _t.transaction_type = 'income' THEN 0
    WHEN _t.category::text = 'Troco' AND _t.payment_method = 'Pix' THEN _t.amount
    WHEN _t.category::text = 'Troco' THEN 0
    ELSE -_t.amount
  END;
$function$;
--> statement-breakpoint
CREATE FUNCTION public.sync_expected_closing() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _before numeric := 0;
  _after numeric := 0;
BEGIN
  IF TG_OP <> 'INSERT' THEN _before := public.transaction_cash_effect(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN _after := public.transaction_cash_effect(NEW); END IF;
  IF TG_OP = 'UPDATE' AND _before = _after
     AND OLD.shift_id = NEW.shift_id AND OLD.created_at = NEW.created_at THEN
    RETURN NULL;
  END IF;

  -- Turno aberto ainda não tem esperado gravado. Lançamento datado depois do
  -- fechamento (dinheiro movimentado com o caixa fechado) não passou pela contagem.
  IF _before <> 0 THEN
    UPDATE public.shifts SET expected_closing_total = ROUND(expected_closing_total - _before, 2)
    WHERE id = OLD.shift_id AND expected_closing_total IS NOT NULL AND OLD.created_at <= closed_at;
  END IF;
  IF _after <> 0 THEN
    UPDATE public.shifts SET expected_closing_total = ROUND(expected_closing_total + _after, 2)
    WHERE id = NEW.shift_id AND expected_closing_total IS NOT NULL AND NEW.created_at <= closed_at;
  END IF;
  RETURN NULL;
END; $function$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.transaction_cash_effect(public.transactions) FROM PUBLIC, anon, authenticated, service_role;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.sync_expected_closing() FROM PUBLIC, anon, authenticated, service_role;
--> statement-breakpoint
CREATE TRIGGER transactions_sync_expected_closing AFTER INSERT OR UPDATE OR DELETE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.sync_expected_closing();
--> statement-breakpoint
-- Conferência e gravação na mesma transação, com a sangria original travada:
-- duas abas abertas não conseguem relançar a mesma sangria duas vezes.
CREATE FUNCTION public.relaunch_safe_drop(_transaction_id uuid, _amount numeric, _reason text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _t public.transactions%ROWTYPE;
  _closed_at timestamptz;
  _ref text := 'ref. ' || left(_transaction_id::text, 8);
  _new uuid;
BEGIN
  IF _uid IS NULL OR NOT public.has_role(_uid, 'auditor') THEN
    RAISE EXCEPTION 'Somente o login master pode relançar uma sangria.';
  END IF;
  IF _amount IS NULL OR _amount <= 0 OR _amount > 1000000 OR _amount <> ROUND(_amount, 2) THEN
    RAISE EXCEPTION 'Informe um valor válido, com até duas casas decimais.';
  END IF;
  IF char_length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'Informe o motivo da correção.';
  END IF;

  SELECT * INTO _t FROM public.transactions WHERE id = _transaction_id FOR UPDATE;
  IF NOT FOUND OR _t.category::text <> 'Sangria' OR _t.transaction_type <> 'expense'
     OR _t.reverses_transaction_id IS NOT NULL THEN
    RAISE EXCEPTION 'Sangria não encontrada.';
  END IF;
  IF _t.reversed_at IS NULL THEN
    RAISE EXCEPTION 'Esta sangria não foi estornada. Use Editar sangria para corrigir o valor.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.transactions r
    WHERE r.shift_id = _t.shift_id AND r.category::text = 'Sangria'
      AND r.reverses_transaction_id IS NULL
      AND strpos(COALESCE(r.description, ''), 'Correção do master (' || _ref || ')') = 1
  ) THEN
    RAISE EXCEPTION 'Esta sangria já foi relançada com o valor correto.';
  END IF;

  SELECT closed_at INTO _closed_at FROM public.shifts WHERE id = _t.shift_id;
  INSERT INTO public.transactions (
    shift_id, unit_id, user_id, transaction_type, category, amount, description, photo_url, created_at
  ) VALUES (
    _t.shift_id, _t.unit_id, _uid, 'expense', 'Sangria', _amount,
    'Correção do master (' || _ref || '): ' || btrim(_reason), _t.photo_url,
    -- Logo depois da original, sem passar do fechamento (LEAST ignora turno aberto).
    GREATEST(_t.created_at, LEAST(_t.created_at + interval '1 second', _closed_at))
  ) RETURNING id INTO _new;
  RETURN _new;
END; $function$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.relaunch_safe_drop(uuid, numeric, text) FROM PUBLIC, anon, service_role;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.relaunch_safe_drop(uuid, numeric, text) TO authenticated;
