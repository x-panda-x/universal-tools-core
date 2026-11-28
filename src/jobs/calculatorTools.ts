import { capabilities } from '../registry';
import { JobError, requireJob } from './protocol';

export type DurationUnit = 'milliseconds' | 'seconds' | 'minutes' | 'hours' | 'days' | 'weeks';
export type CalculatorJob =
  | { id: 'C02'; a: string; b: string; c: string }
  | { id: 'C04'; value: string; fromUnit: DurationUnit; toUnit: DurationUnit }
  | { id: 'C06'; amount: string; discountPercent: string }
  | { id: 'C07'; width: string; height: string; targetWidth: string }
  | { id: 'G02'; color: string; format: 'hex' | 'rgb' | 'hsl' }
  | { id: 'G03'; foreground: string; background: string };

const encoder = new TextEncoder();
const maxOutput = 1_048_576;
const durationFactors: Record<DurationUnit, bigint> = {
  milliseconds: 1n, seconds: 1000n, minutes: 60_000n, hours: 3_600_000n, days: 86_400_000n, weeks: 604_800_000n
};
const durationNames: Record<DurationUnit, string> = {
  milliseconds: 'ms', seconds: 's', minutes: 'min', hours: 'h', days: 'days', weeks: 'weeks'
};

interface DecimalValue { numerator: bigint; denominator: bigint }
interface Rgb { r: number; g: number; b: number }

function wellFormed(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (index + 1 >= value.length || next < 0xdc00 || next > 0xdfff) return false;
      index++;
    } else if (code >= 0xdc00 && code <= 0xdfff) return false;
  }
  return true;
}

function bytes(value: string): number {
  requireJob(typeof value === 'string' && wellFormed(value), 'INVALID_INPUT');
  return encoder.encode(value).byteLength;
}

function fields(job: CalculatorJob): string[] {
  switch (job.id) {
    case 'C02': return [job.a, job.b, job.c];
    case 'C04': return [job.value, job.fromUnit, job.toUnit];
    case 'C06': return [job.amount, job.discountPercent];
    case 'C07': return [job.width, job.height, job.targetWidth];
    case 'G02': return [job.color, job.format];
    case 'G03': return [job.foreground, job.background];
    default: throw new JobError('INVALID_INPUT');
  }
}

function checkInput(job: CalculatorJob): void {
  const values = fields(job);
  requireJob(values.every(value => typeof value === 'string'), 'INVALID_INPUT');
  const total = values.reduce((sum, value) => sum + bytes(value), 0);
  requireJob(total <= capabilities[job.id].limits.bytes, 'LIMIT_EXCEEDED');
}

function output(job: CalculatorJob, value: string): string {
  const cap = capabilities[job.id].limits.outputBytes;
  requireJob(bytes(value) <= cap && cap <= maxOutput, 'LIMIT_EXCEEDED');
  return value;
}

function gcd(left: bigint, right: bigint): bigint {
  let a = left < 0n ? -left : left;
  let b = right < 0n ? -right : right;
  while (b !== 0n) [a, b] = [b, a % b];
  return a || 1n;
}

function decimal(text: string, maxIntegerDigits: number, maxFractionDigits: number): DecimalValue {
  requireJob(typeof text === 'string', 'INVALID_INPUT');
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text.trim());
  requireJob(match && match[1].length <= maxIntegerDigits && (match[2]?.length ?? 0) <= maxFractionDigits, 'INVALID_INPUT');
  const fraction = match[2] ?? '';
  const denominator = 10n ** BigInt(fraction.length);
  const numerator = BigInt(match[1]) * denominator + BigInt(fraction || '0');
  return { numerator, denominator };
}

function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  return remainder * 2n >= denominator ? quotient + 1n : quotient;
}

function simplify(value: DecimalValue): DecimalValue {
  const divisor = gcd(value.numerator, value.denominator);
  return { numerator: value.numerator / divisor, denominator: value.denominator / divisor };
}

function decimalExponent(value: DecimalValue): number {
  const n = value.numerator.toString().length;
  const d = value.denominator.toString().length;
  let exponent = n - d;
  const atLeastPower = exponent >= 0
    ? value.numerator >= value.denominator * (10n ** BigInt(exponent))
    : value.numerator * (10n ** BigInt(-exponent)) >= value.denominator;
  if (!atLeastPower) exponent--;
  return exponent;
}

function scaledText(value: bigint, scaleDigits: number): string {
  if (scaleDigits <= 0) return value.toString();
  const digits = value.toString().padStart(scaleDigits + 1, '0');
  const whole = digits.slice(0, -scaleDigits);
  const fraction = digits.slice(-scaleDigits).replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole;
}

function significant(value: DecimalValue, precision = 12): string {
  const reduced = simplify(value);
  if (reduced.numerator === 0n) return '0';
  const exponent = decimalExponent(reduced);
  const fractionDigits = precision - 1 - exponent;
  if (fractionDigits >= 0) {
    const rounded = roundHalfUp(reduced.numerator * (10n ** BigInt(fractionDigits)), reduced.denominator);
    return scaledText(rounded, fractionDigits);
  }
  const unit = 10n ** BigInt(-fractionDigits);
  return (roundHalfUp(reduced.numerator, reduced.denominator * unit) * unit).toString();
}

function ratioProportion(job: Extract<CalculatorJob, { id: 'C02' }>): string {
  const a = decimal(job.a, 12, 6);
  const b = decimal(job.b, 12, 6);
  const c = decimal(job.c, 12, 6);
  requireJob(a.numerator > 0n, 'INVALID_INPUT');
  const exact = simplify({
    numerator: b.numerator * c.numerator * a.denominator,
    denominator: b.denominator * c.denominator * a.numerator
  });
  const fraction = exact.denominator === 1n ? exact.numerator.toString() : `${exact.numerator}/${exact.denominator}`;
  return `A:B = C:D\nA: ${job.a.trim()}\nB: ${job.b.trim()}\nC: ${job.c.trim()}\nD (exact): ${fraction}\nD (12 significant digits): ${significant(exact)}`;
}

function durationConversion(job: Extract<CalculatorJob, { id: 'C04' }>): string {
  requireJob(Object.hasOwn(durationFactors, job.fromUnit) && Object.hasOwn(durationFactors, job.toUnit), 'INVALID_INPUT');
  const value = decimal(job.value, 12, 6);
  const converted = simplify({
    numerator: value.numerator * durationFactors[job.fromUnit],
    denominator: value.denominator * durationFactors[job.toUnit]
  });
  return `Converted duration: ${significant(converted)} ${durationNames[job.toUnit]}\nPrecision: rounded to 12 significant digits`;
}

function moneyCents(text: string): bigint {
  const value = decimal(text, 12, 2);
  return value.numerator * 100n / value.denominator;
}

function centsText(cents: bigint): string {
  const whole = cents / 100n;
  const fraction = (cents % 100n).toString().padStart(2, '0');
  return `${whole}.${fraction}`;
}

function discount(job: Extract<CalculatorJob, { id: 'C06' }>): string {
  const amount = moneyCents(job.amount);
  const percent = decimal(job.discountPercent, 3, 4);
  requireJob(percent.numerator <= 100n * percent.denominator, 'INVALID_INPUT');
  const rateDenominator = percent.denominator * 100n;
  const savings = roundHalfUp(amount * percent.numerator, rateDenominator);
  const finalAmount = amount - savings;
  return `Original amount: ${centsText(amount)}\nDiscount: ${significant(percent)}%\nSavings: ${centsText(savings)}\nFinal amount: ${centsText(finalAmount)}\nAmounts are rounded to cents using half-up rounding.`;
}

function integer(text: string, maxDigits: number, allowZero: boolean): bigint {
  requireJob(/^\d+$/.test(text) && text.length <= maxDigits, 'INVALID_INPUT');
  const value = BigInt(text);
  requireJob(allowZero ? value >= 0n : value > 0n, 'INVALID_INPUT');
  return value;
}

function aspectRatio(job: Extract<CalculatorJob, { id: 'C07' }>): string {
  const width = integer(job.width, 7, false);
  const height = integer(job.height, 7, false);
  const targetWidth = integer(job.targetWidth, 7, false);
  requireJob(width <= 1_000_000n && height <= 1_000_000n && targetWidth <= 1_000_000n, 'INVALID_INPUT');
  const divisor = gcd(width, height);
  const targetHeight = roundHalfUp(targetWidth * height, width);
  requireJob(targetHeight > 0n && targetHeight <= 1_000_000n, 'LIMIT_EXCEEDED');
  return `Aspect ratio: ${width / divisor}:${height / divisor}\nSource: ${width} × ${height} px\nAt ${targetWidth} px wide: ${targetWidth} × ${targetHeight} px\nHeight rounded to the nearest whole pixel (half up).`;
}

function parseHex(text: string, allowAlpha: boolean): { rgb: Rgb; alpha: number } {
  const value = text.trim().replace(/^#/, '');
  requireJob(/^(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value), 'INVALID_INPUT');
  requireJob(allowAlpha || value.length !== 8, 'INVALID_INPUT');
  const expanded = value.length === 3 ? [...value].map(char => char + char).join('') : value;
  const channel = (index: number) => Number.parseInt(expanded.slice(index, index + 2), 16);
  return { rgb: { r: channel(0), g: channel(2), b: channel(4) }, alpha: expanded.length === 8 ? channel(6) : 255 };
}

function parseTriplet(text: string, format: 'rgb' | 'hsl'): Rgb {
  const parts = text.split(',').map(part => part.trim());
  requireJob(parts.length === 3, 'INVALID_INPUT');
  if (format === 'rgb') {
    requireJob(parts.every(part => /^\d{1,3}$/.test(part)), 'INVALID_INPUT');
    const [r, g, b] = parts.map(Number);
    requireJob([r, g, b].every(channel => channel <= 255), 'INVALID_INPUT');
    return { r, g, b };
  }
  const hue = decimal(parts[0], 3, 2);
  const saturation = decimal(parts[1], 3, 2);
  const lightness = decimal(parts[2], 3, 2);
  const h = Number(hue.numerator) / Number(hue.denominator);
  const s = Number(saturation.numerator) / Number(saturation.denominator);
  const l = Number(lightness.numerator) / Number(lightness.denominator);
  requireJob(h < 360 && s <= 100 && l <= 100, 'INVALID_INPUT');
  return hslToRgb(h, s, l);
}

function hslToRgb(hue: number, saturation: number, lightness: number): Rgb {
  const h = hue / 360;
  const s = saturation / 100;
  const l = lightness / 100;
  if (s === 0) {
    const gray = Math.round(l * 255);
    return { r: gray, g: gray, b: gray };
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number) => {
    let value = t;
    if (value < 0) value += 1;
    if (value > 1) value -= 1;
    if (value < 1 / 6) return p + (q - p) * 6 * value;
    if (value < 1 / 2) return q;
    if (value < 2 / 3) return p + (q - p) * (2 / 3 - value) * 6;
    return p;
  };
  return { r: Math.round(channel(h + 1 / 3) * 255), g: Math.round(channel(h) * 255), b: Math.round(channel(h - 1 / 3) * 255) };
}

function rgbToHsl(rgb: Rgb): [number, number, number] {
  const r = rgb.r / 255; const g = rgb.g / 255; const b = rgb.b / 255;
  const max = Math.max(r, g, b); const min = Math.min(r, g, b);
  const delta = max - min;
  const lightness = (max + min) / 2;
  if (delta === 0) return [0, 0, lightness * 100];
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  let hue: number;
  if (max === r) hue = 60 * (((g - b) / delta) % 6);
  else if (max === g) hue = 60 * ((b - r) / delta + 2);
  else hue = 60 * ((r - g) / delta + 4);
  if (hue < 0) hue += 360;
  return [hue, saturation * 100, lightness * 100];
}

function colorConverter(job: Extract<CalculatorJob, { id: 'G02' }>): string {
  requireJob(['hex', 'rgb', 'hsl'].includes(job.format), 'INVALID_INPUT');
  const rgb = job.format === 'hex' ? parseHex(job.color, false).rgb : parseTriplet(job.color, job.format);
  const [h, s, l] = rgbToHsl(rgb);
  const hex = `#${[rgb.r, rgb.g, rgb.b].map(channel => channel.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  return `HEX: ${hex}\nRGB: ${rgb.r}, ${rgb.g}, ${rgb.b}\nHSL: ${h.toFixed(2)}°, ${s.toFixed(2)}%, ${l.toFixed(2)}%\nHSL display is calculated from the rounded 8-bit RGB channels.`;
}

function luminanceChannel(channel: number): number {
  const normalized = channel / 255;
  return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

function luminance(rgb: Rgb): number {
  return 0.2126 * luminanceChannel(rgb.r) + 0.7152 * luminanceChannel(rgb.g) + 0.0722 * luminanceChannel(rgb.b);
}

function colorContrast(job: Extract<CalculatorJob, { id: 'G03' }>): string {
  const foreground = parseHex(job.foreground, true);
  const background = parseHex(job.background, false).rgb;
  const alpha = foreground.alpha / 255;
  const composite: Rgb = {
    r: alpha * foreground.rgb.r + (1 - alpha) * background.r,
    g: alpha * foreground.rgb.g + (1 - alpha) * background.g,
    b: alpha * foreground.rgb.b + (1 - alpha) * background.b
  };
  const fgLuminance = luminance(composite);
  const bgLuminance = luminance(background);
  const ratio = (Math.max(fgLuminance, bgLuminance) + 0.05) / (Math.min(fgLuminance, bgLuminance) + 0.05);
  const compositeHex = `#${[composite.r, composite.g, composite.b].map(channel => Math.round(channel).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  return `Contrast ratio: ${ratio.toFixed(2)}:1\nComposited foreground: ${compositeHex} over #${[background.r, background.g, background.b].map(channel => channel.toString(16).padStart(2, '0')).join('').toUpperCase()}\nAA normal text (4.5:1): ${ratio >= 4.5 ? 'Pass' : 'Fail'}\nAA large text (3:1): ${ratio >= 3 ? 'Pass' : 'Fail'}\nAAA normal text (7:1): ${ratio >= 7 ? 'Pass' : 'Fail'}\nAAA large text (4.5:1): ${ratio >= 4.5 ? 'Pass' : 'Fail'}\nThresholds use the full-precision ratio; the displayed ratio is rounded to two decimals.`;
}

export function processCalculatorJob(job: CalculatorJob): string {
  requireJob(job && typeof job === 'object', 'INVALID_INPUT');
  checkInput(job);
  switch (job.id) {
    case 'C02': return output(job, ratioProportion(job));
    case 'C04': return output(job, durationConversion(job));
    case 'C06': return output(job, discount(job));
    case 'C07': return output(job, aspectRatio(job));
    case 'G02': return output(job, colorConverter(job));
    case 'G03': return output(job, colorContrast(job));
    default: throw new JobError('INVALID_INPUT');
  }
}
