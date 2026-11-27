export const VIDEO_MAX_SECONDS = 15;
export const VIDEO_MAX_BYTES = 20 * 1024 * 1024;

export async function checkVideoFile(blob: Blob): Promise<void> {
  if (blob.size > VIDEO_MAX_BYTES) throw new Error("Video must be 20 MB or smaller.");
  const duration = await readDuration(blob);
  if (Number.isFinite(duration) && duration > VIDEO_MAX_SECONDS + 0.5) {
    throw new Error(`Video must be ${VIDEO_MAX_SECONDS} seconds or shorter.`);
  }
}

export async function createVideoThumbnail(blob: Blob): Promise<Blob> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement("video");
  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;
  video.src = url;
  try {
    await waitFor(video, "loadeddata");
    // Recorded WebM often reports Infinity until seeked, so seek to a small fixed offset.
    video.currentTime = Number.isFinite(video.duration) ? Math.min(0.5, video.duration / 2) : 0.1;
    await waitFor(video, "seeked");
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not create the video thumbnail.");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((result) => (result ? resolve(result) : reject(new Error("Could not create the video thumbnail."))), "image/jpeg", 0.85);
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function readDuration(blob: Blob): Promise<number> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement("video");
  video.preload = "metadata";
  video.src = url;
  try {
    await waitFor(video, "loadedmetadata");
    return video.duration;
  } catch {
    return Number.NaN;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function waitFor(video: HTMLVideoElement, event: "loadedmetadata" | "loadeddata" | "seeked"): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("Could not read the video.")), 10_000);
    video.addEventListener(event, () => { window.clearTimeout(timer); resolve(); }, { once: true });
    video.addEventListener("error", () => { window.clearTimeout(timer); reject(new Error("Could not read the video.")); }, { once: true });
  });
}

export function videoExtension(type: string): string {
  if (type.includes("mp4")) return "mp4";
  if (type.includes("quicktime")) return "mov";
  return "webm";
}
