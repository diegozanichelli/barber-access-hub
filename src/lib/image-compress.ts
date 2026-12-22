/** Lado maior da foto depois de reduzida: suficiente para ler um comprovante. */
export const MAX_PHOTO_SIDE = 1600;
const JPEG_QUALITY = 0.72;
/** Abaixo disso a foto já é leve; não vale recomprimir. */
const SKIP_BELOW_BYTES = 400 * 1024;

/** Reduz as dimensões mantendo a proporção; nunca amplia. */
export function fitWithin(
  width: number,
  height: number,
  maxSide: number = MAX_PHOTO_SIDE,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (!(longest > 0) || longest <= maxSide) return { width, height };
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

type Drawable = { source: CanvasImageSource; width: number; height: number; release: () => void };

async function decode(file: File): Promise<Drawable> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      // cai para <img> abaixo
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

/**
 * Redimensiona e comprime a foto no próprio aparelho antes do envio.
 * Se o navegador não conseguir (formato não suportado, pouca memória), devolve
 * o arquivo original — nunca impede o atendente de anexar o comprovante.
 */
export async function compressImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  if (file.size <= SKIP_BELOW_BYTES) return file;

  try {
    const drawable = await decode(file);
    try {
      const size = fitWithin(drawable.width, drawable.height);
      const canvas = document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;
      // Fundo branco: JPEG não tem transparência.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, size.width, size.height);
      ctx.drawImage(drawable.source, 0, 0, size.width, size.height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
      );
      canvas.width = 0;
      canvas.height = 0;
      if (!blob || blob.size >= file.size) return file;
      const baseName = file.name.replace(/\.[^.]*$/, "") || "comprovante";
      return new File([blob], `${baseName}.jpg`, {
        type: "image/jpeg",
        lastModified: file.lastModified,
      });
    } finally {
      drawable.release();
    }
  } catch {
    return file;
  }
}
