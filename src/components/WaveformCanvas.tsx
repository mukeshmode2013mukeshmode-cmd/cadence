import { useEffect, useRef, useState } from 'react';
import { formatTimecode } from '../utils/audioAnalysis';

interface WaveformCanvasProps {
  peaks: number[];
  overlayPeaks?: number[];
  durationSec: number;
  currentTime: number;
  onSeek?: (timeSec: number) => void;
  height?: number;
  accentColor?: string;
  unplayedColor?: string;
  overlayColor?: string;
  ariaLabel: string;
  testId?: string;
}

export function WaveformCanvas({
  peaks,
  overlayPeaks,
  durationSec,
  currentTime,
  onSeek,
  height = 64,
  accentColor = '#0A0A0A',
  unplayedColor = '#D4D4D8',
  overlayColor = 'rgba(113, 113, 122, 0.24)',
  ariaLabel,
  testId,
}: WaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [containerWidth, setContainerWidth] = useState(560);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      setContainerWidth(Math.max(140, Math.floor(el.clientWidth)));
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = containerWidth * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, containerWidth, height);

    const midY = height / 2;
    const usablePeaks = peaks.length > 0 ? peaks : [];
    const progress = durationSec > 0 ? Math.max(0, Math.min(1, currentTime / durationSec)) : 0;
    const playheadX = progress * containerWidth;

    ctx.fillStyle = 'rgba(161, 161, 170, 0.28)';
    ctx.fillRect(0, midY - 0.5, containerWidth, 1);

    if (overlayPeaks && overlayPeaks.length > 0) {
      const barStep = containerWidth / overlayPeaks.length;
      const barWidth = Math.max(1, barStep * 0.56);
      ctx.fillStyle = overlayColor;
      for (let i = 0; i < overlayPeaks.length; i++) {
        const amp = Math.max(0.03, Math.min(1, overlayPeaks[i]));
        const barH = amp * (height * 0.8);
        const x = i * barStep + (barStep - barWidth) / 2;
        ctx.fillRect(x, midY - barH / 2, barWidth, barH);
      }
    }

    if (usablePeaks.length === 0) return;

    const barStep = containerWidth / usablePeaks.length;
    const barWidth = Math.max(1.5, Math.min(3.5, barStep * 0.58));

    for (let i = 0; i < usablePeaks.length; i++) {
      const amp = Math.max(0.05, Math.min(1, usablePeaks[i]));
      const barH = amp * (height * 0.82);
      const x = i * barStep + (barStep - barWidth) / 2;
      const barCenter = x + barWidth / 2;

      ctx.fillStyle = barCenter <= playheadX ? accentColor : unplayedColor;
      const y = midY - barH / 2;
      const r = Math.min(1.5, barWidth / 2);
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barH, r);
      ctx.fill();
    }

    if (durationSec > 0 && progress > 0) {
      ctx.fillStyle = accentColor;
      ctx.fillRect(Math.max(0, Math.min(containerWidth - 1.5, playheadX - 0.75)), 0, 1.5, height);
    }

    if (hoverTime !== null && durationSec > 0 && onSeek) {
      const hx = (hoverTime / durationSec) * containerWidth;
      ctx.fillStyle = 'rgba(10, 10, 10, 0.25)';
      ctx.fillRect(hx - 0.5, 0, 1, height);
    }
  }, [
    peaks,
    overlayPeaks,
    durationSec,
    currentTime,
    hoverTime,
    containerWidth,
    height,
    accentColor,
    unplayedColor,
    overlayColor,
    onSeek,
  ]);

  const timeFromEvent = (clientX: number): number => {
    const el = containerRef.current;
    if (!el || durationSec <= 0) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * durationSec;
  };

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      className={`relative w-full select-none ${onSeek ? 'cursor-pointer' : ''}`}
      style={{ height }}
      onClick={(e) => {
        if (onSeek && durationSec > 0) onSeek(timeFromEvent(e.clientX));
      }}
      onMouseMove={(e) => {
        if (onSeek && durationSec > 0) setHoverTime(timeFromEvent(e.clientX));
      }}
      onMouseLeave={() => setHoverTime(null)}
    >
      <canvas ref={canvasRef} role="img" aria-label={ariaLabel} className="block w-full h-full" />
      {hoverTime !== null && onSeek && (
        <span
          className="pointer-events-none absolute -top-6 px-1.5 py-0.5 rounded bg-[#0A0A0A] text-[10px] font-mono tabular-nums text-white shadow-sm"
          style={{
            left: `clamp(0px, ${(hoverTime / durationSec) * 100}% - 22px, calc(100% - 50px))`,
          }}
        >
          {formatTimecode(hoverTime)}
        </span>
      )}
    </div>
  );
}
