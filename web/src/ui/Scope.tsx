import { useEffect, useRef } from 'react';
import { FAULT, HIGH, LOW } from '../engine/logic';

export interface Channel<T> {
  label: string;
  color: string;
  /** digital: returns a DS value; analog: returns 0..1 */
  kind: 'digital' | 'analog';
  get: (sample: T) => number;
  /** analog only: readout of the latest sample */
  text?: (sample: T) => string;
}

/** Logic analyser + trend recorder drawn straight from a controller's history buffer. */
export function Scope<T>({ source, channels, capacity, spanLabel }: {
  source: () => T[]; channels: Channel<T>[]; capacity: number; spanLabel: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const cv = ref.current;
      if (!cv) return;
      const dpr = window.devicePixelRatio || 1;
      const ROW = 20;
      const wantH = channels.reduce((a, c) => a + (c.kind === 'analog' ? 2 : 1), 0) * ROW + 16;
      if (cv.style.height !== `${wantH}px`) cv.style.height = `${wantH}px`;
      const w = cv.clientWidth, h = wantH;
      if (cv.width !== w * dpr || cv.height !== h * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
      const g = cv.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const labelW = Math.min(230, Math.max(120, w * 0.24));
      const weights = channels.map((c) => (c.kind === 'analog' ? 2 : 1));
      const unit = ROW;
      const hist = source();
      const plotW = w - labelW - 6;
      const dx = plotW / capacity;
      g.font = '500 12px "Barlow", sans-serif';
      g.strokeStyle = 'rgba(31,111,209,0.08)';
      g.lineWidth = 1;
      for (let s = 0; s <= 6; s++) {
        const x = labelW + (plotW * s) / 6;
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h - 14); g.stroke();
      }
      let yCursor = 0;
      channels.forEach((ch, r) => {
        const rowH = unit * weights[r];
        const top = yCursor + 4, bot = yCursor + rowH - 4;
        yCursor += rowH;
        g.fillStyle = '#3d4c5c';
        let text = ch.label;
        if (g.measureText(text).width > labelW - 12) {
          while (text.length > 4 && g.measureText(`${text}…`).width > labelW - 12) text = text.slice(0, -1);
          text = `${text}…`;
        }
        g.fillText(text, 6, (top + bot) / 2 + 4);
        g.strokeStyle = 'rgba(31,111,209,0.06)';
        g.beginPath(); g.moveTo(labelW, yCursor); g.lineTo(labelW + plotW, yCursor); g.stroke();
        if (!hist.length) return;
        const start = labelW + plotW - hist.length * dx;
        g.beginPath();
        if (ch.kind === 'analog') {
          hist.forEach((sample, k) => {
            const y = bot - Math.max(0, Math.min(1, ch.get(sample))) * (bot - top);
            const x = start + k * dx;
            if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
          });
          g.strokeStyle = ch.color;
          g.shadowColor = ch.color; g.shadowBlur = 8; g.lineWidth = 1.8; g.stroke(); g.shadowBlur = 0;
          g.lineTo(labelW + plotW - dx, bot); g.lineTo(start, bot); g.closePath();
          const grad = g.createLinearGradient(0, top, 0, bot);
          grad.addColorStop(0, ch.color + '55'); grad.addColorStop(1, ch.color + '00');
          g.fillStyle = grad; g.fill();
          const last = ch.get(hist[hist.length - 1]);
          g.fillStyle = ch.color;
          const readout = ch.text ? ch.text(hist[hist.length - 1]) : `${Math.round(last * 100)}%`;
          g.fillText(readout, labelW + plotW - g.measureText(readout).width - 4, top + 10);
          return;
        }
        let lastY = bot;
        hist.forEach((sample, k) => {
          const v = ch.get(sample);
          const y = v === HIGH ? top : v === LOW ? bot : (top + bot) / 2;
          const x = start + k * dx;
          if (k === 0) g.moveTo(x, y); else { g.lineTo(x, lastY); g.lineTo(x, y); }
          lastY = y;
        });
        g.lineTo(labelW + plotW, lastY);
        g.strokeStyle = ch.get(hist[hist.length - 1]) === FAULT ? '#ff3d5a' : ch.color;
        g.shadowColor = ch.color; g.shadowBlur = 8; g.lineWidth = 1.6; g.stroke(); g.shadowBlur = 0;
      });
      g.fillStyle = '#7a8896';
      g.fillText('agora', w - 40, h - 2);
      g.fillText(spanLabel, labelW + 2, h - 2);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [source, channels, capacity, spanLabel]);
  return <canvas ref={ref} className="scope" aria-label={`Analisador: ${channels.map((c) => c.label).join(', ')}`} />;
}
