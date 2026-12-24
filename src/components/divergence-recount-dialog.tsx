import { useEffect, useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import {
  OffShiftMovementsForm,
  readMovementDrafts,
  type ClosedPeriod,
  type MovementDraft,
  type MovementWithFile,
} from "@/components/off-shift-movements-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Props = {
  open: boolean;
  attempts: number;
  submitting?: boolean;
  onRecount: () => void;
  /** Só no repasse: dias em que o caixa esteve fechado. */
  closedPeriod?: ClosedPeriod | null;
  onConfirm: (reason: string, movements: MovementWithFile[]) => void;
  onCancel: () => void;
};

export function DivergenceRecountDialog({
  open,
  attempts,
  submitting,
  closedPeriod,
  onRecount,
  onConfirm,
  onCancel,
}: Props) {
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [drafts, setDrafts] = useState<MovementDraft[]>([]);
  const [draftError, setDraftError] = useState<string | null>(null);
  // Na primeira vez o destaque é recontar; depois, seguir em frente.
  const recounted = attempts > 1;
  // O movimento informado já é a explicação; o texto passa a ser complemento.
  const reasonOptional = drafts.length > 0;
  const validReason = reasonOptional || reason.trim().length >= 10;

  useEffect(() => {
    if (!open) {
      setConfirming(false);
      setReason("");
      setDrafts([]);
      setDraftError(null);
    }
  }, [open]);

  function confirm() {
    if (!closedPeriod) return onConfirm(reason.trim(), []);
    const read = readMovementDrafts(drafts, closedPeriod);
    if (read.ok) onConfirm(reason.trim(), read.movements);
    else setDraftError(read.error);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !submitting && onCancel()}>
      <DialogContent className="max-h-[95dvh] overflow-y-auto border-destructive/70 sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex size-11 items-center justify-center rounded-full bg-destructive/15 text-destructive">
            <AlertTriangle className="size-6" aria-hidden />
          </div>
          <DialogTitle className="text-destructive">A contagem não confere</DialogTitle>
          <DialogDescription>
            Conte de novo todas as cédulas e moedas, com calma. O sistema não mostra o valor
            esperado, nem se falta ou sobra dinheiro.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <strong>Tentativa {attempts}</strong>
          <p className="mt-1 text-xs text-muted-foreground">
            Cada tentativa fica registrada para a Auditoria.
          </p>
        </div>

        <div className="rounded-lg border border-border/60 bg-muted/40 p-3 text-sm">
          <strong>Recontou e deu o mesmo valor?</strong>
          <p className="mt-1 text-muted-foreground">
            Não precisa bater para continuar. Toque em “Continuar com justificativa” e escreva o que
            pode ter acontecido. Não mude a contagem só para tentar acertar.
          </p>
        </div>

        {confirming && closedPeriod ? (
          <OffShiftMovementsForm
            drafts={drafts}
            onChange={(next) => {
              setDrafts(next);
              setDraftError(null);
            }}
            period={closedPeriod}
          />
        ) : null}

        {confirming ? (
          <div className="space-y-2">
            <Label htmlFor="divergence-reason">
              {reasonOptional ? "Mais alguma explicação? (opcional)" : "Justificativa obrigatória"}
            </Label>
            <Textarea
              id="divergence-reason"
              autoFocus={!closedPeriod}
              maxLength={350}
              rows={4}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Ex.: contei três vezes e deu o mesmo valor. Não sei o motivo."
            />
            <p
              className={validReason ? "text-xs text-muted-foreground" : "text-xs text-destructive"}
            >
              {reasonOptional ? "" : "Mínimo de 10 caracteres · "}
              {reason.trim().length}/350
            </p>
            {draftError ? (
              <p role="alert" className="text-sm font-semibold text-destructive">
                {draftError}
              </p>
            ) : null}
          </div>
        ) : null}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant={recounted || confirming ? "outline" : "default"}
            disabled={submitting}
            onClick={onRecount}
          >
            <RefreshCw /> Recontar o dinheiro
          </Button>
          {confirming ? (
            <Button type="button" disabled={!validReason || submitting} onClick={confirm}>
              Confirmar contagem
            </Button>
          ) : (
            <Button
              type="button"
              variant={recounted ? "default" : "outline"}
              disabled={submitting}
              onClick={() => setConfirming(true)}
            >
              Continuar com justificativa
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
