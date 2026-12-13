'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, CameraSlash, QrCode } from '@phosphor-icons/react';
import jsQR from 'jsqr';

interface QrScannerProps {
  onScan: (value: string) => void;
  buttonLabel?: string;
}

/**
 * Phone-first camera QR scanner (`P2-06`) using BarcodeDetector when available and jsQR canvas decoding fallback.
 */
export function QrScanner({ onScan, buttonLabel = 'Scan with Camera' }: QrScannerProps) {
  const onResult = useRef(onScan);
  useEffect(()=>{onResult.current=onScan;},[onScan]);
  const [active, setActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let timerId: number | null = null;

    async function start() {
      setCameraError(null);
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const tick = () => {
          if (cancelled || !videoRef.current || !canvasRef.current) return;
          const v = videoRef.current;
          if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            const c = canvasRef.current;
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const ctx = c.getContext('2d');
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const imgData = ctx.getImageData(0, 0, c.width, c.height);
              const decoded = jsQR(imgData.data, imgData.width, imgData.height);
              if (decoded?.data) {
                setActive(false);
                onResult.current(decoded.data.trim());
                return;
              }
            }
          }
          timerId = window.setTimeout(tick, 220);
        };
        timerId = window.setTimeout(tick, 250);
      } catch (err) {
        setCameraError(
          err instanceof Error
            ? `${err.message}. You can paste the check-in token manually below.`
            : 'Camera permission unavailable. Paste check-in token manually below.',
        );
        setActive(false);
      }
    }

    void start();
    return () => {
      cancelled = true;
      if (timerId !== null) clearTimeout(timerId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [active]);

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setActive((v) => !v)}
        style={{
          borderColor: 'var(--hasp-border)',
          backgroundColor: 'var(--hasp-surface-muted)',
          color: 'var(--hasp-text)',
        }}
        className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold"
      >
        {active ? (
          <>
            <CameraSlash size={16} weight="duotone" /> Close Camera
          </>
        ) : (
          <>
            <Camera size={16} weight="duotone" /> {buttonLabel}
          </>
        )}
      </button>

      {cameraError && (
        <div className="rounded-lg border border-amber-300/60 bg-amber-50/60 p-2 text-xs text-amber-800">
          {cameraError}
        </div>
      )}

      {active && (
        <div
          style={{ borderColor: 'var(--hasp-border)' }}
          className="relative overflow-hidden rounded-xl border bg-black"
        >
          <video ref={videoRef} playsInline muted className="h-56 w-full object-cover" />
          <canvas ref={canvasRef} className="hidden" />
          <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center">
            <span className="inline-flex items-center gap-1 rounded-full bg-black/70 px-3 py-1 text-[11px] text-white">
              <QrCode size={14} weight="duotone" /> Point camera at QR code
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
