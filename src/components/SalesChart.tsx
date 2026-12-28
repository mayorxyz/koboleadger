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
    // Ignore storage errors in restricted contexts
  }
  return 'bar';
}

interface SalesChartProps {
  data: DailySeriesPoint[];
}

export function SalesChart({ data }: SalesChartProps) {
  const [chartType, setChartType] = useState<SalesChartType>(readStoredChartType);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart<'bar' | 'line'> | null>(null);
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

    if (chartRef.current) {
      chartRef.current.destroy();
    }

    const labels = data.map((d) => d.label);
    const salesNaira = data.map((d) => d.salesKobo / 100);
    const profitNaira = data.map((d) => d.profitKobo / 100);

    const salesColor = isDark ? '#94A3B8' : '#0F172A';
    const profitColor = isDark ? '#34D399' : '#047857';
    const salesFill = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(15, 23, 42, 0.08)';
    const profitFill = isDark ? 'rgba(52, 211, 153, 0.18)' : 'rgba(4, 120, 87, 0.14)';
    const tickColor = isDark ? '#94A3B8' : '#64748B';
    const gridColor = isDark ? '#1E293B' : '#F1F5F9';
    const borderColor = isDark ? '#334155' : '#E2E8F0';
    const legendColor = isDark ? '#CBD5E1' : '#475569';
    const isLineLike = chartType === 'line' || chartType === 'area';

    const commonPlugins = {
      legend: {
        display: true,
        position: 'top' as const,
        align: 'end' as const,
        labels: {
          boxWidth: 10,
          boxHeight: 10,
          usePointStyle: true,
          pointStyle: isLineLike ? ('circle' as const) : ('rectRounded' as const),
          color: legendColor,
          font: {
            family: '"Plus Jakarta Sans", system-ui, sans-serif',
            size: 12,
            weight: 500,
          },
        },
      },
      tooltip: {
        backgroundColor: isDark ? '#1E293B' : '#0F172A',
        titleColor: '#FFFFFF',
        bodyColor: '#E2E8F0',
        padding: 10,
        cornerRadius: 8,
        titleFont: {
          family: '"Plus Jakarta Sans", system-ui, sans-serif',
          size: 12,
          weight: 600,
        },
        bodyFont: {
          family: '"IBM Plex Mono", monospace',
          size: 12,
        },
        callbacks: {
          label(ctx: { parsed: { y: number | null }; dataset: { label?: string } }) {
            const rawNaira = typeof ctx.parsed.y === 'number' ? ctx.parsed.y : 0;
            const kobo = Math.round(rawNaira * 100);
            return ` ${ctx.dataset.label}: ${formatNairaExact(kobo)}`;
          },
        },
      },
    };

    const commonScales = {
      x: {
        grid: { display: false },
        border: { color: borderColor },
        ticks: {
          color: tickColor,
          maxRotation: 0,
          autoSkip: true,
          font: {
            family: '"IBM Plex Mono", monospace',
            size: 11,
          },
        },
      },
      y: {
        beginAtZero: true,
        border: { display: false },
        grid: { color: gridColor },
        ticks: {
          color: tickColor,
          maxTicksLimit: 5,
          font: {
            family: '"IBM Plex Mono", monospace',
            size: 11,
          },
          callback(value: string | number) {
            const num = Number(value);
            return formatNaira(Math.round(num * 100), { compact: true });
          },
        },
      },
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
              backgroundColor: salesColor,
              borderRadius: 4,
              barPercentage: 0.78,
              categoryPercentage: 0.64,
            },
            {
              label: 'Profit',
              data: profitNaira,
              backgroundColor: profitColor,
              borderRadius: 4,
              barPercentage: 0.78,
              categoryPercentage: 0.64,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: {
            mode: 'index',
            intersect: false,
          },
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
              borderColor: salesColor,
              backgroundColor: isArea ? salesFill : salesColor,
              borderWidth: isArea ? 2 : 2.5,
              tension: isArea ? 0.35 : 0.2,
              fill: isArea ? 'origin' : false,
              pointRadius: 3.5,
              pointHoverRadius: 5.5,
              pointBackgroundColor: salesColor,
              pointBorderColor: isDark ? '#0F172A' : '#FFFFFF',
              pointBorderWidth: 1.5,
            },
            {
              label: 'Profit',
              data: profitNaira,
              borderColor: profitColor,
              backgroundColor: isArea ? profitFill : profitColor,
              borderWidth: isArea ? 2 : 2.5,
              tension: isArea ? 0.35 : 0.2,
              fill: isArea ? 'origin' : false,
              pointRadius: 3.5,
              pointHoverRadius: 5.5,
              pointBackgroundColor: profitColor,
              pointBorderColor: isDark ? '#0F172A' : '#FFFFFF',
              pointBorderWidth: 1.5,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: {
            mode: 'index',
            intersect: false,
          },
          plugins: commonPlugins,
          scales: commonScales,
        },
      });
    }

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [data, isDark, chartType]);

  return (
    <div className="w-full min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#64748B] dark:text-slate-400">
          Chart view
        </span>
        <div
          role="group"
          aria-label="Chart type"
          className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#1E293B]"
        >
          {CHART_OPTIONS.map(({ type, label, icon: Icon }) => (
            <button
              key={type}
              type="button"
              onClick={() => handleSelectType(type)}
              aria-pressed={chartType === type}
              className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                chartType === type
                  ? 'bg-white text-[#0F172A] shadow-sm dark:bg-[#0F172A] dark:text-[#F1F5F9]'
                  : 'text-[#475569] hover:text-[#0F172A] dark:text-[#CBD5E1] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="relative h-60 w-full min-w-0 sm:h-64">
        <canvas
          ref={canvasRef}
          aria-label={`7-day sales and profit ${chartType} chart`}
        />
      </div>
    </div>
  );
}
