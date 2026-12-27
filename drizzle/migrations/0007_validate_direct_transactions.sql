-- Confere no banco o que até aqui só a tela exigia: comprovante, cliente e
-- categoria. Vale para o que é gravado direto pelo app (papel authenticated).
--
-- Estorno e movimento aprovado pelo Auditor passam por funções SECURITY DEFINER,
-- que rodam com outro papel e têm as próprias regras; por isso a função abaixo
-- NÃO pode virar SECURITY DEFINER: perderia a distinção.
CREATE FUNCTION public.validate_direct_transaction() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public'
AS $function$
DECLARE
  _description text := btrim(COALESCE(NEW.description, ''));
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;

  -- Campos que só o sistema preenche: a hora, a conferência do Pix e o estorno.
  NEW.created_at := now();
  NEW.pix_reviewed_by := NULL;
  NEW.pix_reviewed_at := NULL;
  NEW.pix_status := CASE
    WHEN NEW.payment_method = 'Pix' AND NEW.transaction_type = 'income' THEN 'pending'
    WHEN NEW.payment_method = 'Pix' THEN 'paid'
  END;
  IF NEW.reverses_transaction_id IS NOT NULL OR NEW.reversed_at IS NOT NULL
     OR NEW.reversed_by IS NOT NULL THEN
    RAISE EXCEPTION 'Use a opção de estorno para cancelar um lançamento.';
  END IF;

  IF NEW.amount IS NULL OR NEW.amount <= 0 OR NEW.amount > 1000000 THEN
    RAISE EXCEPTION 'Valor do lançamento fora do limite permitido.';
  END IF;
  IF char_length(_description) > 600 THEN
    RAISE EXCEPTION 'Descrição acima do limite permitido.';
  END IF;

  IF NEW.transaction_type = 'income' THEN
    IF NEW.category::text NOT IN
         ('Bebida', 'Assinatura Nova', 'Renovação', 'Upgrade', 'Serviços', 'Produtos')
       OR NEW.payment_method IS NULL THEN
      RAISE EXCEPTION 'Categoria ou pagamento inválido para uma entrada.';
    END IF;
    IF char_length(btrim(COALESCE(NEW.client_name, ''))) NOT BETWEEN 3 AND 120 THEN
      RAISE EXCEPTION 'Informe nome e sobrenome do cliente.';
    END IF;
  ELSIF NEW.category::text = 'Troco' THEN
    IF NEW.payment_method IS NULL OR NEW.payment_method::text NOT IN ('Dinheiro', 'Pix') THEN
      RAISE EXCEPTION 'Forma de troco inválida.';
    END IF;
  ELSIF NEW.category::text IN ('Despesa', 'Sangria') THEN
    IF NEW.payment_method IS NOT NULL THEN
      RAISE EXCEPTION 'Saída da gaveta não tem forma de pagamento.';
    END IF;
    IF NEW.category::text = 'Despesa' AND char_length(_description) < 3 THEN
      RAISE EXCEPTION 'Descreva a despesa.';
    END IF;
  ELSE
    RAISE EXCEPTION 'Categoria inválida para uma saída.';
  END IF;

  IF NEW.photo_url IS NULL THEN
    IF NEW.payment_method::text = 'Pix' OR NEW.category::text IN ('Despesa', 'Sangria') THEN
      RAISE EXCEPTION 'A foto do comprovante é obrigatória neste lançamento.';
    END IF;
  ELSE
    -- A foto precisa existir e ter sido enviada para este mesmo turno.
    IF NEW.photo_url NOT LIKE NEW.unit_id::text || '/' || NEW.shift_id::text || '/_%'
       OR NOT EXISTS (
         SELECT 1 FROM storage.objects o
         WHERE o.bucket_id = 'receipts' AND o.name = NEW.photo_url
       ) THEN
      RAISE EXCEPTION 'Comprovante não encontrado. Envie a foto de novo.';
    END IF;
  END IF;

  RETURN NEW;
END; $function$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.validate_direct_transaction() FROM PUBLIC, anon, authenticated, service_role;
--> statement-breakpoint
-- Roda depois de transactions_set_pix_status (ordem alfabética).
CREATE TRIGGER transactions_validate_direct BEFORE INSERT ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.validate_direct_transaction();
