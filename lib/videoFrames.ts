export interface Frame {
  index: number;
  time: number | null;
  blob: Blob;
  url: string;
}

const FRAME_WIDTH = 768;
const QUALITY = 0.7;
export const MAX_FRAMES = 16;

function toJpeg(source: CanvasImageSource, width: number, height: number): Promise<Blob> {
  const scale = Math.min(1, FRAME_WIDTH / width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot process images.");
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not create a frame."))), "image/jpeg", QUALITY));
}

function once(video: HTMLVideoElement, event: "loadedmetadata" | "loadeddata" | "seeked"): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = window.setTimeout(() => reject(new Error("Could not read the video.")), 15_000);
    video.addEventListener(event, () => { window.clearTimeout(t); resolve(); }, { once: true });
    video.addEventListener("error", () => { window.clearTimeout(t); reject(new Error("This video format can’t be read here. Try recording again.")); }, { once: true });
  });
}

/** Client-side frame sampling: one frame every 2–3 s, at most 16, 768 px wide JPEG at 0.7. */
export async function extractVideoFrames(file: Blob, onProgress?: (done: number, total: number) => void, startIndex = 0): Promise<Frame[]> {
  const src = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = src;
  try {
    await once(video, "loadeddata");
    let duration = video.duration;
    if (!Number.isFinite(duration)) {
      // MediaRecorder WebM files report Infinity until the end is seeked.
      video.currentTime = 1e7;
      await once(video, "seeked");
      duration = video.duration;
    }
    if (!Number.isFinite(duration) || duration <= 0) duration = 1;
    const interval = Math.max(2, Math.min(3, duration / MAX_FRAMES));
    const times: number[] = [];
    for (let t = Math.min(0.5, duration / 2); t < duration && times.length < MAX_FRAMES; t += interval) times.push(t);
    if (times.length === 0) times.push(0);

    const frames: Frame[] = [];
    for (const [i, time] of times.entries()) {
      video.currentTime = time;
      await once(video, "seeked");
      const blob = await toJpeg(video, video.videoWidth, video.videoHeight);
      frames.push({ index: startIndex + i, time: Math.round(time * 10) / 10, blob, url: URL.createObjectURL(blob) });
      onProgress?.(i + 1, times.length);
    }
    return frames;
  } finally {
    URL.revokeObjectURL(src);
  }
}

export async function imageToFrame(file: Blob, index: number): Promise<Frame> {
  const bitmap = await createImageBitmap(file);
  try {
    const blob = await toJpeg(bitmap, bitmap.width, bitmap.height);
    return { index, time: null, blob, url: URL.createObjectURL(blob) };
  } finally {
    bitmap.close();
  }
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] ?? "");
    reader.onerror = () => reject(new Error("Could not read the frame."));
    reader.readAsDataURL(blob);
  });
}
