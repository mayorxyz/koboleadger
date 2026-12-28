/**
 * Whole-kobo money helpers.
 * Never store or add prices as floating-point naira to avoid binary rounding drift.
 */

export function formatNaira(kobo: number, options?: { compact?: boolean }): string {
  const safe = Number.isFinite(kobo) ? Math.round(kobo) : 0;
  const negative = safe < 0;
  const abs = Math.abs(safe);

  if (options?.compact) {
    const naira = abs / 100;
    const sign = negative ? '-' : '';
    if (naira >= 1_000_000) {
      return `${sign}₦${(naira / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    }
    if (naira >= 1_000) {
      return `${sign}₦${(naira / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
    }
    return `${sign}₦${naira.toFixed(0)}`;
  }

  const whole = Math.floor(abs / 100);
  const rem = abs % 100;
  const formattedWhole = whole.toLocaleString('en-NG');
  const sign = negative ? '-' : '';
  return rem === 0
    ? `${sign}₦${formattedWhole}`
    : `${sign}₦${formattedWhole}.${String(rem).padStart(2, '0')}`;
}

export function formatNairaExact(kobo: number): string {
  const safe = Number.isFinite(kobo) ? Math.round(kobo) : 0;
  const negative = safe < 0;
  const abs = Math.abs(safe);
  const whole = Math.floor(abs / 100);
  const rem = abs % 100;
  const sign = negative ? '-' : '';
  return `${sign}₦${whole.toLocaleString('en-NG')}.${String(rem).padStart(2, '0')}`;
}

export function koboToInputValue(kobo: number): string {
  if (!Number.isFinite(kobo) || kobo === 0) return '';
  const whole = Math.floor(kobo / 100);
  const rem = Math.abs(kobo % 100);
  if (rem === 0) return String(whole);
  return `${whole}.${String(rem).padStart(2, '0')}`;
}

/**
 * Parse a decimal naira string (e.g. "1500", "1,500.50", "250.5") into exact whole kobo.
 * Returns null if invalid or negative.
 */
export function parseNairaToKobo(raw: string): number | null {
  const cleaned = raw.replace(/[,₦\s]/g, '').trim();
  if (cleaned === '') return 0;
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) {
    return null;
  }
  const [wholePart, fracPart = ''] = cleaned.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const kobo = Number(wholePart) * 100 + Number(paddedFrac);
  if (!Number.isSafeInteger(kobo) || kobo < 0) return null;
  return kobo;
}
