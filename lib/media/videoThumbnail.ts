export async function createVideoThumbnail(file: File): Promise<Blob> {
  if (file.size > 20 * 1024 * 1024) throw new Error("Video must be 20 MB or smaller.");
  const videoUrl = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "metadata";
  video.muted = true;
  video.src = videoUrl;

  try {
    await waitForVideoEvent(video, "loadedmetadata");
    if (video.duration > 15) throw new Error("Video must be 15 seconds or shorter.");
    video.currentTime = Math.min(0.5, video.duration / 2);
    await waitForVideoEvent(video, "seeked");
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not create the video thumbnail.");
    context.drawImage(video, 0, 0);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not create the video thumbnail.")), "image/jpeg", 0.85);
    });
  } finally {
    URL.revokeObjectURL(videoUrl);
  }
}

function waitForVideoEvent(video: HTMLVideoElement, event: "loadedmetadata" | "seeked"): Promise<void> {
  return new Promise((resolve, reject) => {
    video.addEventListener(event, () => resolve(), { once: true });
    video.addEventListener("error", () => reject(new Error("Could not read the video.")), { once: true });
  });
}