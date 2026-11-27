export const BRIGHTNESS_MIN = 40;
export const BRIGHTNESS_MAX = 225;
export const BLUR_MIN = 60;

export type QualityResult = { ok: true } | { ok: false; message: string };

export async function checkPhotoQuality(blob: Blob): Promise<QualityResult> {
  const image = await createImageBitmap(blob);
  const scale = Math.min(1, 256 / image.width);
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    image.close();
    return { ok: false, message: "Could not check the photo. Please try again." };
  }
  context.drawImage(image, 0, 0, width, height);
  image.close();

  const pixels = context.getImageData(0, 0, width, height).data;
  const gray = new Float32Array(width * height);
  let total = 0;
  for (let pixel = 0; pixel < gray.length; pixel += 1) {
    const offset = pixel * 4;
    const luminance = 0.299 * pixels[offset] + 0.587 * pixels[offset + 1] + 0.114 * pixels[offset + 2];
    gray[pixel] = luminance;
    total += luminance;
  }

  const brightness = total / gray.length;
  if (brightness < BRIGHTNESS_MIN) return { ok: false, message: "Too dark: turn on the light." };
  if (brightness > BRIGHTNESS_MAX) return { ok: false, message: "Too bright: avoid direct light." };

  const laplacians: number[] = [];
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const center = y * width + x;
      const value = 8 * gray[center]
        - gray[center - width - 1] - gray[center - width] - gray[center - width + 1]
        - gray[center - 1] - gray[center + 1]
        - gray[center + width - 1] - gray[center + width] - gray[center + width + 1];
      laplacians.push(value);
    }
  }
  const mean = laplacians.reduce((sum, value) => sum + value, 0) / Math.max(1, laplacians.length);
  const variance = laplacians.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, laplacians.length);
  return variance < BLUR_MIN
    ? { ok: false, message: "Blurry: hold still and tap to focus." }
    : { ok: true };
}