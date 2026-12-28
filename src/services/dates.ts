/**
 * Local-timezone date helpers.
 * "Today" always follows the shop device's local calendar date.
 */

export function getLocalDateKey(timestamp: number | Date = new Date()): string {
  const d = typeof timestamp === 'number' ? new Date(timestamp) : timestamp;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalDayBounds(dateKey: string): { start: number; end: number } {
  const [yearStr, monthStr, dayStr] = dateKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr) - 1;
  const day = Number(dayStr);
  const start = new Date(year, month, day, 0, 0, 0, 0).getTime();
  const end = new Date(year, month, day, 23, 59, 59, 999).getTime();
  return { start, end };
}

export function getLastNDaysKeys(days: number, now: Date = new Date()): string[] {
  const keys: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    keys.push(getLocalDateKey(d));
  }
  return keys;
}

export function formatShortDayLabel(dateKey: string): string {
  const [yearStr, monthStr, dayStr] = dateKey.split('-');
  const d = new Date(Number(yearStr), Number(monthStr) - 1, Number(dayStr));
  return d.toLocaleDateString('en-NG', { weekday: 'short', day: 'numeric' });
}

export function formatDateHeading(dateKey: string): string {
  const todayKey = getLocalDateKey();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = getLocalDateKey(yesterday);

  if (dateKey === todayKey) return 'Today';
  if (dateKey === yesterdayKey) return 'Yesterday';

  const [yearStr, monthStr, dayStr] = dateKey.split('-');
  const d = new Date(Number(yearStr), Number(monthStr) - 1, Number(dayStr));
  return d.toLocaleDateString('en-NG', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('en-NG', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateTime(timestamp: number): string {
  const d = new Date(timestamp);
  return `${d.toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })} · ${formatTime(timestamp)}`;
}
