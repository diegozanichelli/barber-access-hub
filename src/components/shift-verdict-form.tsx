import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SHIFT_VERDICTS_KEY, useShiftVerdict } from "@/hooks/use-shift-verdicts";
import { friendlyError } from "@/lib/errors";
import {
  AI_RESULTS,
  VERDICT_CAUSES,
  type AiResult,
  type Verdict,
  type VerdictCause,
} from "@/lib/investigation-memory";
import { manausDateTime } from "@/lib/shift-investigation";
import { saveShiftVerdict } from "@/lib/shift-investigation.functions";

type Props = { shiftId: string; investigationId: string | null };

/** O Auditor registra o que de fato aconteceu; é disso que a IA aprende. */
export function ShiftVerdictForm({ shiftId, investigationId }: Props) {
  const { data: verdict, isLoading, isError } = useShiftVerdict(shiftId);
  const [editing, setEditing] = useState(false);

  if (isLoading) return null;
  if (isError) {
    return (
      <p className="text-xs text-destructive">
        Não foi possível carregar a causa confirmada deste turno.
      </p>
    );
  }
  return (
    <section className="rounded-lg border border-border/60 p-3 text-sm">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {verdict ? "Causa confirmada" : "Qual foi a causa real?"}
      </h3>
      {verdict && !editing ? (
        <div className="mt-2 space-y-1">
          <p className="font-semibold">{VERDICT_CAUSES[verdict.cause]}</p>
          <p>{verdict.note}</p>
          <p className="text-xs text-muted-foreground">
            Diagnóstico da IA: {AI_RESULTS[verdict.ai_result].toLowerCase()} · registrado em{" "}
            {manausDateTime(verdict.decided_at)}
          </p>
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)}>
            Corrigir
          </Button>
        </div>
      ) : (
        <Fields
          shiftId={shiftId}
          investigationId={investigationId}
          initial={verdict ?? null}
          onSaved={() => setEditing(false)}
        />
      )}
    </section>
  );
}

function Fields({
  shiftId,
  investigationId,
  initial,
  onSaved,
}: Props & { initial: Verdict | null; onSaved: () => void }) {
  const queryClient = useQueryClient();
  const save = useServerFn(saveShiftVerdict);
  const [cause, setCause] = useState<VerdictCause | "">(initial?.cause ?? "");
  const [aiResult, setAiResult] = useState<AiResult | "">(initial?.ai_result ?? "");
  const [note, setNote] = useState(initial?.note ?? "");

  const mutation = useMutation({
    mutationFn: async () => {
      if (!cause || !aiResult) return;
      await save({ data: { shiftId, investigationId, cause, aiResult, note } });
      await queryClient.invalidateQueries({ queryKey: [SHIFT_VERDICTS_KEY] });
    },
    onSuccess: () => {
      toast.success("Causa registrada", {
        description: "A IA usará este caso nas próximas análises.",
      });
      onSaved();
    },
    onError: (error: Error) =>
      toast.error("Erro ao registrar a causa", { description: friendlyError(error) }),
  });

  return (
    <div className="mt-2 space-y-3">
      <p className="text-xs text-muted-foreground">
        Preencha só depois de apurar. A IA usa a resposta como precedente: um palpite aqui a ensina
        errado.
      </p>
      <Select value={cause} onValueChange={(value) => setCause(value as VerdictCause)}>
        <SelectTrigger aria-label="Causa real">
          <SelectValue placeholder="Escolha a causa" />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(VERDICT_CAUSES).map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="space-y-1">
        <Label htmlFor="verdict-note">O que aconteceu</Label>
        <Textarea
          id="verdict-note"
          rows={2}
          maxLength={500}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
      <div role="group" aria-label="O diagnóstico da IA acertou?" className="space-y-1">
        <p className="text-sm font-medium">O diagnóstico da IA acertou?</p>
        <div className="flex flex-wrap gap-2">
          {Object.entries(AI_RESULTS).map(([value, label]) => (
            <Button
              key={value}
              type="button"
              size="sm"
              variant={aiResult === value ? "default" : "outline"}
              aria-pressed={aiResult === value}
              onClick={() => setAiResult(value as AiResult)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      <Button
        type="button"
        size="sm"
        disabled={!cause || !aiResult || note.trim().length < 5 || mutation.isPending}
        onClick={() => mutation.mutate()}
      >
        {mutation.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        Registrar causa
      </Button>
    </div>
  );
}
