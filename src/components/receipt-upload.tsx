import { useEffect, useRef, useState } from "react";
import { Camera, ImageIcon, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { compressImage } from "@/lib/image-compress";

type Props = {
  file: File | null;
  onChange: (file: File | null) => void;
  required: boolean;
  label?: string;
};

const MAX_BYTES = 10 * 1024 * 1024;

export function ReceiptUpload({ file, onChange, required, label = "Foto do comprovante" }: Props) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  async function handleFile(next: File | null) {
    setError(null);
    if (!next) {
      setPreview(null);
      onChange(null);
      return;
    }
    if (!next.type.startsWith("image/")) {
      setError("Envie um arquivo de imagem.");
      return;
    }
    setPreparing(true);
    try {
      // Reduz a foto no próprio aparelho antes do envio (fotos de câmera têm 8–15 MB).
      const light = await compressImage(next);
      if (light.size > MAX_BYTES) {
        setError("A imagem deve ter no máximo 10 MB.");
        return;
      }
      setPreview(URL.createObjectURL(light));
      onChange(light);
    } finally {
      setPreparing(false);
    }
  }

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0] ?? null;
    // Permite escolher o mesmo arquivo de novo depois de remover.
    e.target.value = "";
    if (picked) void handleFile(picked);
  }

  return (
    <div className="space-y-2">
      <Label>
        {label}
        {required ? <span className="ml-1 text-destructive">*obrigatória</span> : " (opcional)"}
      </Label>

      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        data-testid="receipt-camera-input"
        onChange={onPick}
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        className="hidden"
        data-testid="receipt-gallery-input"
        onChange={onPick}
      />

      {preparing ? (
        <div className="flex h-16 items-center justify-center gap-2 rounded-lg border border-border text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Preparando a foto...
        </div>
      ) : preview ? (
        <div className="relative overflow-hidden rounded-lg border border-border">
          <img
            src={preview}
            alt="Pré-visualização do comprovante"
            className="h-40 w-full object-cover"
          />
          <Button
            type="button"
            size="icon"
            variant="secondary"
            className="absolute right-2 top-2"
            onClick={() => void handleFile(null)}
            aria-label="Remover foto"
          >
            <X className="size-4" />
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-16 w-full"
            onClick={() => cameraRef.current?.click()}
          >
            <Camera className="size-5" />
            Tirar foto
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-16 w-full"
            onClick={() => galleryRef.current?.click()}
          >
            <ImageIcon className="size-5" />
            Escolher da galeria
          </Button>
        </div>
      )}

      {file && !preview && !preparing ? (
        <p className="text-xs text-muted-foreground">{file.name}</p>
      ) : null}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
