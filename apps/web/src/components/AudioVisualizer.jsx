import { useEffect, useRef } from 'react';
import { usePlayer } from '../context/PlayerContext';

export default function AudioVisualizer({ variant = 'compact', height }) {
  const { analyserNode, isPlaying } = usePlayer();
  const canvasRef = useRef(null);
  const smoothedRef = useRef([]);
  const peaksRef = useRef([]);

  const isFull = variant === 'full';
  const targetHeight = height || (isFull ? 112 : 28);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let rafId = null;
    let width = canvas.clientWidth || (isFull ? 520 : 140);
    let cssHeight = targetHeight;

    const syncSize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(60, Math.floor(rect.width || canvas.clientWidth || (isFull ? 520 : 140)));
      cssHeight = targetHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(cssHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    syncSize();
    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => syncSize())
      : null;
    if (resizeObserver) resizeObserver.observe(canvas);

    const freqData = analyserNode ? new Uint8Array(analyserNode.frequencyBinCount) : null;

    const draw = () => {
      ctx.clearRect(0, 0, width, cssHeight);

      const barGap = isFull ? 4 : 2.5;
      const minBarWidth = isFull ? 6 : 3;
      const maxBars = isFull ? 44 : 24;
      const barCount = Math.max(12, Math.min(maxBars, Math.floor((width + barGap) / (minBarWidth + barGap))));
      const barWidth = Math.max(2, (width - barGap * (barCount - 1)) / barCount);

      if (smoothedRef.current.length !== barCount) {
        smoothedRef.current = new Array(barCount).fill(0);
        peaksRef.current = new Array(barCount).fill(0);
      }

      if (analyserNode && freqData && isPlaying) {
        analyserNode.getByteFrequencyData(freqData);
      }

      const activeBins = freqData ? Math.max(barCount, Math.floor(freqData.length * 0.78)) : 0;

      // Subtle baseline guide in full mode
      if (isFull) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.fillRect(0, cssHeight - 2, width, 2);
      }

      const grad = ctx.createLinearGradient(0, cssHeight, 0, 0);
      grad.addColorStop(0, '#15803d');
      grad.addColorStop(0.55, '#1db954');
      grad.addColorStop(1, '#6ee7b7');

      for (let i = 0; i < barCount; i++) {
        let target = 0;

        if (analyserNode && freqData && isPlaying) {
          // Perceptual logarithmic bin range across bars so bass, mids, and highs are balanced
          const t0 = i / barCount;
          const t1 = (i + 1) / barCount;
          const startBin = Math.min(activeBins - 1, Math.floor(Math.pow(t0, 1.35) * activeBins));
          const endBin = Math.max(startBin + 1, Math.min(activeBins, Math.ceil(Math.pow(t1, 1.35) * activeBins)));

          let sum = 0;
          let count = 0;
          for (let b = startBin; b < endBin; b++) {
            sum += freqData[b];
            count++;
          }
          const avg = count > 0 ? sum / count : 0;
          target = avg / 255;
        }

        const prev = smoothedRef.current[i] || 0;
        const smoothed = target > prev
          ? prev + (target - prev) * 0.45
          : prev * 0.88;
        smoothedRef.current[i] = smoothed < 0.004 ? 0 : smoothed;

        if (smoothed > peaksRef.current[i]) {
          peaksRef.current[i] = smoothed;
        } else {
          peaksRef.current[i] = Math.max(smoothed, peaksRef.current[i] - 0.012);
        }

        const minH = isFull ? 4 : 3;
        const maxBarH = cssHeight - (isFull ? 8 : 2);
        const barH = Math.max(minH, smoothedRef.current[i] * maxBarH);
        const x = i * (barWidth + barGap);
        const y = cssHeight - barH;
        const radius = Math.min(barWidth / 2, 3);

        ctx.fillStyle = smoothedRef.current[i] > 0.02 ? grad : 'rgba(29, 185, 84, 0.25)';
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(x, y, barWidth, barH, [radius, radius, 1, 1]);
        } else {
          ctx.rect(x, y, barWidth, barH);
        }
        ctx.fill();

        if (isFull && peaksRef.current[i] > 0.05) {
          const peakY = Math.max(0, cssHeight - peaksRef.current[i] * maxBarH - 4);
          ctx.fillStyle = 'rgba(110, 231, 183, 0.85)';
          ctx.fillRect(x, peakY, barWidth, 2);
        }
      }

      const hasResidualMotion = smoothedRef.current.some((v) => v > 0.005) || peaksRef.current.some((v) => v > 0.005);
      if (isPlaying || hasResidualMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (resizeObserver) resizeObserver.disconnect();
    };
  }, [analyserNode, isPlaying, isFull, targetHeight]);

  return (
    <div
      style={
        isFull
          ? {
              width: '100%',
              padding: '14px 16px 12px',
              borderRadius: '14px',
              background: 'linear-gradient(180deg, rgba(29, 185, 84, 0.08) 0%, rgba(18, 18, 18, 0.9) 100%)',
              border: '1px solid rgba(29, 185, 84, 0.22)',
              boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.04)'
            }
          : {
              width: '100%',
              display: 'flex',
              alignItems: 'center'
            }
      }
    >
      <canvas
        ref={canvasRef}
        aria-label="Audio frequency visualizer"
        style={{
          width: '100%',
          height: `${targetHeight}px`,
          display: 'block'
        }}
      />
    </div>
  );
}
