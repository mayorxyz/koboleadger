import { useEffect, useRef, useState } from 'react';
import {
  Chart,
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  Filler,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
} from 'chart.js';
import { BarChart3, LineChart, AreaChart } from 'lucide-react';
import type { DailySeriesPoint } from '../services/reports';
import { formatNaira, formatNairaExact } from '../services/money';
import { useTheme } from '../hooks/useTheme';

Chart.register(
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  Filler,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend
);

export type SalesChartType = 'bar' | 'line' | 'area';

const STORAGE_KEY = 'koboledger-sales-chart-type';

const CHART_OPTIONS: Array<{
  type: SalesChartType;
  label: string;
  icon: typeof BarChart3;
}> = [
  { type: 'bar', label: 'Bar', icon: BarChart3 },
  { type: 'line', label: 'Line', icon: LineChart },
  { type: 'area', label: 'Area', icon: AreaChart },
];

function readStoredChartType(): SalesChartType {
  if (typeof window === 'undefined') return 'bar';
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'bar' || saved === 'line' || saved === 'area') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'bar';
}

function createDiagonalHatch(
  ctx: CanvasRenderingContext2D,
  ink: string,
  paper: string
): CanvasPattern | string {
  const tile = document.createElement('canvas');
  tile.width = 8;
  tile.height = 8;
  const tctx = tile.getContext('2d');
  if (!tctx) return paper;
  tctx.fillStyle = paper;
  tctx.fillRect(0, 0, 8, 8);
  tctx.strokeStyle = ink;
  tctx.lineWidth = 1.4;
  tctx.beginPath();
  tctx.moveTo(-1, 9);
  tctx.lineTo(9, -1);
  tctx.moveTo(-1, 1);
  tctx.lineTo(1, -1);
  tctx.moveTo(7, 9);
  tctx.lineTo(9, 7);
  tctx.stroke();
  return ctx.createPattern(tile, 'repeat') ?? paper;
}

interface SalesChartProps {
  data: DailySeriesPoint[];
  onSelectDay?: (dateKey: string) => void;
}

export function SalesChart({ data, onSelectDay }: SalesChartProps) {
  const [chartType, setChartType] = useState<SalesChartType>(readStoredChartType);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart<'bar' | 'line'> | null>(null);
  const onSelectDayRef = useRef(onSelectDay);
  onSelectDayRef.current = onSelectDay;
  const { isDark } = useTheme();

  function handleSelectType(next: SalesChartType) {
    setChartType(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (chartRef.current) {
      chartRef.current.destroy();
    }

    const labels = data.map((d) => d.label);
    const salesNaira = data.map((d) => d.salesKobo / 100);
    const profitNaira = data.map((d) => d.profitKobo / 100);

    // Pure Black & White Printed Ink Palette
    const ink = isDark ? '#F5F5F5' : '#111111';
    const paper = isDark ? '#0E0E0E' : '#FFFFFF';
    const mutedInk = isDark ? '#B0B0B0' : '#525252';
    const gridColor = isDark ? '#444444' : '#BDBDBD';
    const hatchFill = createDiagonalHatch(ctx, ink, paper);
    const salesFill = isDark ? 'rgba(245, 245, 245, 0.16)' : 'rgba(17, 17, 17, 0.12)';
    const isLineLike = chartType === 'line' || chartType === 'area';

    const commonPlugins = {
      legend: {
        display: true,
        position: 'top' as const,
        align: 'end' as const,
        labels: {
          boxWidth: 10,
          boxHeight: 10,
          padding: 8,
          color: ink,
          font: {
            family: '"IBM Plex Mono", monospace',
            size: 10,
            weight: 600,
          },
        },
      },
      tooltip: {
        backgroundColor: ink,
        titleColor: paper,
        bodyColor: paper,
        borderColor: ink,
        borderWidth: 1,
        padding: 10,
        cornerRadius: 0,
        titleFont: {
          family: '"IBM Plex Mono", monospace',
          size: 11,
          weight: 700,
        },
        bodyFont: {
          family: '"IBM Plex Mono", monospace',
          size: 12,
          weight: 500,
        },
        callbacks: {
          label(c: { parsed: { y: number | null }; dataset: { label?: string } }) {
            const rawNaira = typeof c.parsed.y === 'number' ? c.parsed.y : 0;
            const kobo = Math.round(rawNaira * 100);
            return ` ${c.dataset.label}: ${formatNairaExact(kobo)}`;
          },
        },
      },
    };

    const commonScales = {
      x: {
        grid: { display: false },
        border: { color: ink, width: 1.5 },
        ticks: {
          color: ink,
          maxRotation: 0,
          autoSkip: true,
          font: {
            family: '"IBM Plex Mono", monospace',
            size: 9.5,
            weight: 600,
          },
        },
      },
      y: {
        beginAtZero: true,
        border: { display: false, dash: [2, 3] },
        grid: {
          color: gridColor,
          tickLength: 0,
        },
        ticks: {
          color: mutedInk,
          maxTicksLimit: 5,
          padding: 4,
          font: {
            family: '"IBM Plex Mono", monospace',
            size: 9.5,
          },
          callback(value: string | number) {
            const num = Number(value);
            return formatNaira(Math.round(num * 100), { compact: true });
          },
        },
      },
    };

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const handleChartClick = (_event: unknown, elements: Array<{ index: number }>) => {
      if (!onSelectDayRef.current || elements.length === 0) return;
      const point = data[elements[0].index];
      if (point?.dateKey) onSelectDayRef.current(point.dateKey);
    };

    const handleChartHover = (
      _event: unknown,
      elements: Array<{ index: number }>
    ) => {
      canvas.style.cursor =
        onSelectDayRef.current && elements.length > 0 ? 'pointer' : 'default';
    };

    if (chartType === 'bar') {
      chartRef.current = new Chart(canvas, {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              label: 'Sales',
              data: salesNaira,
              backgroundColor: ink,
              borderColor: ink,
              borderWidth: 1.5,
              borderRadius: 0,
              barPercentage: 0.78,
              categoryPercentage: 0.64,
            },
            {
              label: 'Profit',
              data: profitNaira,
              backgroundColor: hatchFill,
              borderColor: ink,
              borderWidth: 1.5,
              borderRadius: 0,
              barPercentage: 0.78,
              categoryPercentage: 0.64,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: prefersReducedMotion ? false : { duration: 180 },
          onClick: handleChartClick,
          onHover: handleChartHover,
          interaction: { mode: 'index', intersect: false },
          plugins: commonPlugins,
          scales: commonScales,
        },
      });
    } else {
      const isArea = chartType === 'area';
      chartRef.current = new Chart(canvas, {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'Sales',
              data: salesNaira,
              borderColor: ink,
              backgroundColor: isArea ? salesFill : ink,
              borderWidth: 2,
              tension: isArea ? 0.3 : 0,
              fill: isArea ? 'origin' : false,
              pointRadius: 3.5,
              pointHoverRadius: 5.5,
              pointBackgroundColor: ink,
              pointBorderColor: ink,
              pointBorderWidth: 1.5,
            },
            {
              label: 'Profit',
              data: profitNaira,
              borderColor: ink,
              backgroundColor: isArea ? hatchFill : paper,
              borderDash: [5, 4],
              borderWidth: 2,
              tension: isArea ? 0.3 : 0,
              fill: isArea ? 'origin' : false,
              pointRadius: 3.5,
              pointHoverRadius: 5.5,
              pointBackgroundColor: paper,
              pointBorderColor: ink,
              pointBorderWidth: 2,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: prefersReducedMotion ? false : { duration: 180 },
          onClick: handleChartClick,
          onHover: handleChartHover,
          interaction: { mode: 'index', intersect: false },
          plugins: isLineLike ? commonPlugins : commonPlugins,
          scales: commonScales,
        },
      });
    }

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [data, isDark, chartType]);

  const totalSalesKobo = data.reduce((sum, d) => sum + d.salesKobo, 0);
  const totalProfitKobo = data.reduce((sum, d) => sum + d.profitKobo, 0);
  const bestDay = data.reduce<DailySeriesPoint | null>(
    (best, d) => (!best || d.salesKobo > best.salesKobo ? d : best),
    null
  );

  return (
    <div className="w-full min-w-0 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)] sm:text-[11px]">
          {onSelectDay ? 'Tap a day to view receipts' : 'Last 7 days'}
        </span>
        <div
          role="group"
          aria-label="Chart type"
          className="inline-flex max-w-full items-center border-[1.5px] border-[var(--ink)] bg-[var(--paper)]"
        >
          {CHART_OPTIONS.map(({ type, label, icon: Icon }) => (
            <button
              key={type}
              type="button"
              onClick={() => handleSelectType(type)}
              aria-pressed={chartType === type}
              className={`pressable inline-flex min-h-[34px] shrink-0 items-center gap-1 px-2.5 font-mono text-[10px] uppercase tracking-[0.05em] whitespace-nowrap border-r border-[var(--ink)] last:border-r-0 sm:min-h-[36px] sm:gap-1.5 sm:px-3 sm:text-[11px] ${
                chartType === type
                  ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                  : 'text-[var(--ink)] hover:bg-[var(--paper-alt)]'
              }`}
            >
              <Icon className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="relative h-44 w-full min-w-0 min-[400px]:h-52 sm:h-60">
        <canvas
          ref={canvasRef}
          aria-label={`7-day sales and profit ${chartType} chart`}
        />
      </div>

      <div className="dotted-rule flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-2.5 text-[11px] text-[var(--ink-muted)] sm:text-xs">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 money">
          <span className="whitespace-nowrap">
            SALES:{' '}
            <strong className="font-bold text-[var(--ink)]">
              {formatNaira(totalSalesKobo)}
            </strong>
          </span>
          <span aria-hidden="true" className="hidden min-[380px]:inline">|</span>
          <span className="whitespace-nowrap">
            PROFIT:{' '}
            <strong className="font-bold text-[var(--ink)]">
              {formatNaira(totalProfitKobo)}
            </strong>
          </span>
        </div>
        {bestDay && bestDay.salesKobo > 0 && (
          onSelectDay ? (
            <button
              type="button"
              onClick={() => onSelectDay(bestDay.dateKey)}
              className="paper-btn inline-flex min-h-[34px] max-w-full items-center truncate rounded-[2px] px-2.5 text-[10px] uppercase tracking-[0.04em] sm:text-[11px]"
            >
              Peak: {bestDay.label} ({formatNaira(bestDay.salesKobo, { compact: true })})
            </button>
          ) : (
            <span className="font-mono text-[10px] uppercase text-[var(--ink)] money whitespace-nowrap sm:text-[11px]">
              Peak: {bestDay.label} ({formatNaira(bestDay.salesKobo, { compact: true })})
            </span>
          )
        )}
      </div>
    </div>
  );
}
