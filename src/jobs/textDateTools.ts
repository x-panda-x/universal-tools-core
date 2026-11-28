import { JobError, requireJob } from './protocol';

export type TextDateJob =
  | { id: 'T02'; text: string; mode: 'upper' | 'lower' | 'title' }
  | { id: 'D08'; value: string; mode: 'epoch-to-date' | 'date-to-epoch'; unit: 'seconds' | 'milliseconds' }
  | { id: 'C01'; original: string; updated: string }
  | { id: 'C03'; start: string; end: string; mode: 'exclusive' | 'inclusive' }
  | { id: 'C05'; value: string; from: string; to: string };

const MAX_TEXT_BYTES = 65_536;
const encoder = new TextEncoder();

function invalid(): never { throw new JobError('INVALID_INPUT'); }

function boundedText(value: string): string {
  requireJob(typeof value === 'string', 'INVALID_INPUT');
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (index + 1 >= value.length) throw new JobError('INVALID_INPUT');
      const next = value.charCodeAt(++index);
      requireJob(next >= 0xdc00 && next <= 0xdfff, 'INVALID_INPUT');
    } else requireJob(code < 0xdc00 || code > 0xdfff, 'INVALID_INPUT');
  }
  requireJob(encoder.encode(value).byteLength <= MAX_TEXT_BYTES, 'LIMIT_EXCEEDED');
  return value;
}

function parseNumber(value: string): number {
  requireJob(typeof value === 'string' && value.length > 0 && value.length <= 64 && /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(value), 'INVALID_INPUT');
  const number = Number(value);
  requireJob(Number.isFinite(number), 'INVALID_INPUT');
  return number;
}

function formatNumber(value: number): string {
  requireJob(Number.isFinite(value), 'INVALID_INPUT');
  return Object.is(value, -0) ? '0' : Number(value.toPrecision(12)).toString();
}

function titleCase(text: string): string {
  // NFC keeps canonically equivalent accented words segmentable consistently.
  // Whitespace and punctuation remain the segmenter's unchanged non-word spans.
  const normalized = text.normalize('NFC');
  const words = new Intl.Segmenter('en', { granularity: 'word' });
  const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });
  return [...words.segment(normalized)].map(segment => {
    if (!segment.isWordLike) return segment.segment;
    const parts = [...graphemes.segment(segment.segment)].map(item => item.segment);
    const first = parts.shift();
    return first ? first.toLocaleUpperCase('en') + parts.join('').toLocaleLowerCase('en') : '';
  }).join('');
}

function transformCase(text: string, mode: 'upper' | 'lower' | 'title'): string {
  boundedText(text);
  requireJob(mode === 'upper' || mode === 'lower' || mode === 'title', 'INVALID_INPUT');
  if (mode === 'title') requireJob(typeof Intl.Segmenter === 'function', 'UNSUPPORTED_BROWSER');
  const result = mode === 'upper' ? text.toLocaleUpperCase('en') : mode === 'lower' ? text.toLocaleLowerCase('en') : titleCase(text);
  requireJob(encoder.encode(result).byteLength <= 1_048_576, 'LIMIT_EXCEEDED');
  return result;
}

const RFC3339 = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?)(Z|[+-]\d{2}:\d{2})$/;
function parseRfc3339(value: string): number {
  requireJob(typeof value === 'string' && value.length <= 64, 'INVALID_INPUT');
  const match = RFC3339.exec(value);
  requireJob(match, 'INVALID_INPUT');
  dateOnly(match[1]);
  const clock = match[2].split(/[.]/)[0].split(':').map(Number);
  requireJob(clock[0] <= 23 && clock[1] <= 59 && clock[2] <= 59, 'INVALID_INPUT');
  if (match[3] !== 'Z') {
    const offset = match[3].slice(1).split(':').map(Number);
    requireJob(offset[0] <= 23 && offset[1] <= 59, 'INVALID_INPUT');
  }
  const ms = Date.parse(value);
  requireJob(Number.isFinite(ms), 'INVALID_INPUT');
  return ms;
}

function epoch(value: string, unit: 'seconds' | 'milliseconds'): number {
  const wholePattern = /^[+-]?\d+$/;
  const secondsPattern = /^([+-]?)(\d+)(?:\.(\d{1,3}))?$/;
  let milliseconds: bigint;
  if (unit === 'milliseconds') {
    requireJob(wholePattern.test(value), 'INVALID_INPUT');
    milliseconds = BigInt(value);
  } else {
    const match = secondsPattern.exec(value);
    requireJob(match, 'INVALID_INPUT');
    const sign = match[1] === '-' ? -1n : 1n;
    const whole = BigInt(match[2]);
    const fraction = BigInt((match[3] ?? '').padEnd(3, '0') || '0');
    milliseconds = sign * (whole * 1000n + fraction);
  }
  requireJob(milliseconds >= -8_640_000_000_000_000n && milliseconds <= 8_640_000_000_000_000n, 'INVALID_INPUT');
  return Number(milliseconds);
}

function formatEpochSeconds(ms: number): string {
  const absolute = BigInt(Math.abs(ms));
  const whole = absolute / 1000n;
  const remainder = (absolute % 1000n).toString().padStart(3, '0').replace(/0+$/, '');
  return `${ms < 0 ? '-' : ''}${whole}${remainder ? `.${remainder}` : ''}`;
}

function epochReport(ms: number): string {
  const date = new Date(ms);
  requireJob(Number.isFinite(date.getTime()), 'INVALID_INPUT');
  return `UTC: ${date.toISOString()}\nUnix seconds: ${formatEpochSeconds(ms)}\nUnix milliseconds: ${ms}`;
}

function processEpoch(job: Extract<TextDateJob, { id: 'D08' }>): string {
  requireJob(job.mode === 'epoch-to-date' || job.mode === 'date-to-epoch', 'INVALID_INPUT');
  requireJob(job.unit === 'seconds' || job.unit === 'milliseconds', 'INVALID_INPUT');
  boundedText(job.value);
  const ms = job.mode === 'epoch-to-date' ? epoch(job.value, job.unit) : parseRfc3339(job.value);
  return epochReport(ms);
}

function percentChange(originalText: string, updatedText: string): string {
  const original = parseNumber(originalText);
  const updated = parseNumber(updatedText);
  if (original === 0) return updated === 0
    ? 'Percentage change: undefined (the original is zero; both values are zero).\nFormula: (updated − original) ÷ original × 100.'
    : 'Percentage change: undefined (the original is zero).\nFormula: (updated − original) ÷ original × 100.';
  const percent = ((updated - original) / original) * 100;
  return `Percentage change: ${formatNumber(percent)}%\nFormula: (${formatNumber(updated)} − ${formatNumber(original)}) ÷ ${formatNumber(original)} × 100. Negative originals use the signed original as the denominator.`;
}

function dateOnly(value: string): number {
  requireJob(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value), 'INVALID_INPUT');
  const [year, month, day] = value.split('-').map(Number);
  requireJob(year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= 31, 'INVALID_INPUT');
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  requireJob(date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day, 'INVALID_INPUT');
  return date.getTime();
}

function dateDifference(start: string, end: string, mode: 'exclusive' | 'inclusive'): string {
  const difference = Math.abs(dateOnly(end) - dateOnly(start)) / 86_400_000;
  requireJob(Number.isInteger(difference), 'INVALID_INPUT');
  requireJob(mode === 'exclusive' || mode === 'inclusive', 'INVALID_INPUT');
  const count = mode === 'inclusive' ? difference + 1 : difference;
  return `Calendar days (${mode}): ${count}\nDates are interpreted as UTC calendar dates; elapsed hours and daylight-saving changes are not counted.`;
}

const lengthToMetres: Record<string, number> = { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 };
const massToGrams: Record<string, number> = { mg: 0.001, g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237 };
type Dimension = 'length' | 'mass' | 'temperature';
const unitDimension: Record<string, Dimension> = Object.fromEntries([
  ...Object.keys(lengthToMetres).map(unit => [unit, 'length']),
  ...Object.keys(massToGrams).map(unit => [unit, 'mass']),
  ...['C', 'F', 'K'].map(unit => [unit, 'temperature'])
]) as Record<string, Dimension>;

function convert(valueText: string, from: string, to: string): string {
  const value = parseNumber(valueText);
  const dimension = unitDimension[from];
  requireJob(!!dimension && dimension === unitDimension[to], 'INVALID_INPUT');
  let result: number;
  if (dimension === 'length') result = value * lengthToMetres[from] / lengthToMetres[to];
  else if (dimension === 'mass') result = value * massToGrams[from] / massToGrams[to];
  else {
    const celsius = from === 'C' ? value : from === 'F' ? (value - 32) * 5 / 9 : value - 273.15;
    requireJob(Number.isFinite(celsius) && celsius + 273.15 >= 0, 'INVALID_INPUT');
    result = to === 'C' ? celsius : to === 'F' ? celsius * 9 / 5 + 32 : celsius + 273.15;
  }
  return `${formatNumber(result)} ${to}\nConversion uses the stated units; temperature formulas include their offsets.`;
}

export function processTextDateJob(job: TextDateJob): string {
  requireJob(job && typeof job === 'object', 'INVALID_INPUT');
  switch (job.id) {
    case 'T02': return transformCase(job.text, job.mode);
    case 'D08': return processEpoch(job);
    case 'C01': return percentChange(job.original, job.updated);
    case 'C03': return dateDifference(job.start, job.end, job.mode);
    case 'C05': return convert(job.value, job.from, job.to);
    default: return invalid();
  }
}
