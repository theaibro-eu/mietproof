"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { VIDEO_MAX_SECONDS } from "@/lib/media/videoThumbnail";

type Stage = "starting" | "ready" | "countdown" | "recording" | "review" | "error";

interface VideoRecorderProps {
  title: string;
  onUse: (blob: Blob) => Promise<void>;
  onClose: () => void;
}

const RING = 2 * Math.PI * 44;

function pickMimeType(): string {
  const options = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  return options.find((type) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)) ?? "";
}

export function VideoRecorder({ title, onUse, onClose }: VideoRecorderProps) {
  const liveRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const tickRef = useRef<number | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [stage, setStage] = useState<Stage>("starting");
  const [count, setCount] = useState(3);
  const [elapsed, setElapsed] = useState(0);
  const [clip, setClip] = useState<{ blob: Blob; url: string } | null>(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function start() {
      stopStream();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: true,
        });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        if (liveRef.current) {
          liveRef.current.srcObject = stream;
          await liveRef.current.play().catch(() => undefined);
        }
        setStage("ready");
      } catch {
        if (!cancelled) {
          setMessage("Camera not available. Allow camera and microphone access, or use “Upload video” instead.");
          setStage("error");
        }
      }
    }
    void start();
    return () => { cancelled = true; };
  }, [facing, stopStream]);

  useEffect(() => () => {
    stopStream();
    if (tickRef.current) window.clearInterval(tickRef.current);
  }, [stopStream]);

  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);

  function stopRecording() {
    if (tickRef.current) window.clearInterval(tickRef.current);
    tickRef.current = null;
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  function beginRecording() {
    const stream = streamRef.current;
    if (!stream) return;
    const mimeType = pickMimeType();
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 2_500_000 } : undefined);
    chunksRef.current = [];
    recorder.ondataavailable = (event) => { if (event.data.size > 0) chunksRef.current.push(event.data); };
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || mimeType || "video/webm" });
      setClip({ blob, url: URL.createObjectURL(blob) });
      setStage("review");
    };
    recorderRef.current = recorder;
    recorder.start(250);
    const startedAt = Date.now();
    setElapsed(0);
    setStage("recording");
    tickRef.current = window.setInterval(() => {
      const seconds = (Date.now() - startedAt) / 1000;
      setElapsed(seconds);
      if (seconds >= VIDEO_MAX_SECONDS) stopRecording();
    }, 100);
    navigator.vibrate?.(40);
  }

  function startCountdown() {
    setStage("countdown");
    setCount(3);
    let value = 3;
    const timer = window.setInterval(() => {
      value -= 1;
      if (value <= 0) {
        window.clearInterval(timer);
        beginRecording();
      } else {
        setCount(value);
      }
    }, 700);
  }

  function retake() {
    setClip(null);
    setElapsed(0);
    setStage("ready");
    if (liveRef.current && streamRef.current) {
      liveRef.current.srcObject = streamRef.current;
      void liveRef.current.play().catch(() => undefined);
    }
  }

  async function saveClip() {
    if (!clip) return;
    setSaving(true);
    setMessage("");
    try {
      await onUse(clip.blob);
      stopStream();
      onClose();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the video.");
    } finally {
      setSaving(false);
    }
  }

  const remaining = Math.max(0, VIDEO_MAX_SECONDS - elapsed);
  const progress = Math.min(1, elapsed / VIDEO_MAX_SECONDS);

  return (
    <div className="recorder" role="dialog" aria-modal="true" aria-label={`Record video: ${title}`}>
      <div className="recorder-top">
        <button className="recorder-chip" type="button" onClick={() => { stopRecording(); stopStream(); onClose(); }}>✕ Close</button>
        <span className="recorder-title">{title}</span>
        {stage !== "review" && stage !== "recording" && stage !== "countdown" && (
          <button className="recorder-chip" type="button" onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}>⟲ Flip camera</button>
        )}
      </div>

      <div className="recorder-stage">
        <video ref={liveRef} className="recorder-video" playsInline muted autoPlay hidden={stage === "review"} />
        {stage === "review" && clip && <video className="recorder-video" src={clip.url} playsInline controls autoPlay loop />}
        {stage === "countdown" && <div className="recorder-countdown" aria-live="assertive">{count}</div>}
        {stage === "recording" && (
          <div className="recorder-badge"><span className="rec-dot" /> REC {elapsed.toFixed(1)}s</div>
        )}
        {stage === "starting" && <p className="recorder-hint">Starting camera…</p>}
        {stage === "error" && <p className="recorder-hint">{message}</p>}
        {(stage === "ready" || stage === "recording") && (
          <p className="recorder-guide">{stage === "ready" ? "Pan slowly across the item. Show it working." : `${remaining.toFixed(0)} s left`}</p>
        )}
      </div>

      <div className="recorder-controls">
        {(stage === "ready" || stage === "recording" || stage === "countdown") && (
          <button
            className={`record-button ${stage === "recording" ? "is-recording" : ""}`}
            type="button"
            disabled={stage === "countdown"}
            aria-label={stage === "recording" ? "Stop recording" : "Start recording"}
            onClick={() => (stage === "recording" ? stopRecording() : startCountdown())}
          >
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <circle cx="50" cy="50" r="44" className="ring-track" />
              <circle cx="50" cy="50" r="44" className="ring-progress" strokeDasharray={RING} strokeDashoffset={RING * (1 - progress)} />
            </svg>
            <span className="record-core" />
          </button>
        )}
        {(stage === "ready" || stage === "recording") && (
          <p className="recorder-label">{stage === "recording" ? "Tap to stop" : `Tap to record (max ${VIDEO_MAX_SECONDS} s)`}</p>
        )}
        {stage === "review" && (
          <div className="recorder-review">
            <p className="recorder-label">{elapsed.toFixed(1)} s recorded. Check it, then save.</p>
            {message && <p className="notice notice-warning">{message}</p>}
            <div className="choice-row">
              <button className="secondary-button recorder-light" type="button" disabled={saving} onClick={retake}>↺ Record again</button>
              <button className="primary-button" type="button" disabled={saving} onClick={() => void saveClip()}>{saving ? "Saving…" : "✓ Use video"}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
