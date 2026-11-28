import { describe, expect, it } from 'vitest';
import { processCalculatorJob } from './calculatorTools';

describe('C02 ratio and proportion', () => {
  it('solves a proportion with an exact reduced rational and rounded display', () => {
    const result = processCalculatorJob({ id: 'C02', a: '3', b: '1', c: '1' });
    expect(result).toContain('D (exact): 1/3');
    expect(result).toContain('D (12 significant digits): 0.333333333333');
  });

  it('allows a zero numerator result but rejects a zero divisor', () => {
    expect(processCalculatorJob({ id: 'C02', a: '2', b: '0', c: '9' })).toContain('D (exact): 0');
    expect(() => processCalculatorJob({ id: 'C02', a: '0', b: '3', c: '2' })).toThrow('INVALID_INPUT');
    expect(() => processCalculatorJob({ id: 'C02', a: '-1', b: '3', c: '2' })).toThrow('INVALID_INPUT');
  });
});

describe('C04 duration conversion', () => {
  it('converts exact duration units and reports rounded precision', () => {
    expect(processCalculatorJob({ id: 'C04', value: '1.5', fromUnit: 'hours', toUnit: 'minutes' }))
      .toContain('Converted duration: 90 min');
    expect(processCalculatorJob({ id: 'C04', value: '1000', fromUnit: 'milliseconds', toUnit: 'seconds' }))
      .toContain('Converted duration: 1 s');
    expect(processCalculatorJob({ id: 'C04', value: '0', fromUnit: 'days', toUnit: 'weeks' }))
      .toContain('Converted duration: 0 weeks');
  });

  it('rejects negative durations and unknown units', () => {
    expect(() => processCalculatorJob({ id: 'C04', value: '-1', fromUnit: 'hours', toUnit: 'minutes' })).toThrow('INVALID_INPUT');
    expect(() => processCalculatorJob({ id: 'C04', value: '1', fromUnit: 'fortnights' as never, toUnit: 'minutes' })).toThrow('INVALID_INPUT');
  });
});

describe('C06 discount with cents rounding', () => {
  it('uses half-up integer-cent rounding and reports savings and final amount', () => {
    expect(processCalculatorJob({ id: 'C06', amount: '19.99', discountPercent: '12.5' }))
      .toContain('Savings: 2.50\nFinal amount: 17.49');
    expect(processCalculatorJob({ id: 'C06', amount: '0.10', discountPercent: '5' }))
      .toContain('Savings: 0.01\nFinal amount: 0.09');
  });

  it('supports zero and full discounts, but rejects out-of-range or over-precision inputs', () => {
    expect(processCalculatorJob({ id: 'C06', amount: '10', discountPercent: '0' })).toContain('Final amount: 10.00');
    expect(processCalculatorJob({ id: 'C06', amount: '10', discountPercent: '100' })).toContain('Final amount: 0.00');
    expect(() => processCalculatorJob({ id: 'C06', amount: '10.001', discountPercent: '5' })).toThrow('INVALID_INPUT');
    expect(() => processCalculatorJob({ id: 'C06', amount: '10', discountPercent: '100.01' })).toThrow('INVALID_INPUT');
  });
});

describe('C07 aspect-ratio resizing arithmetic', () => {
  it('reduces the source ratio and rounds the matching target height', () => {
    expect(processCalculatorJob({ id: 'C07', width: '1920', height: '1080', targetWidth: '1280' }))
      .toContain('Aspect ratio: 16:9\nSource: 1920 × 1080 px\nAt 1280 px wide: 1280 × 720 px');
  });

  it('rounds halves upward and rejects zero dimensions', () => {
    expect(processCalculatorJob({ id: 'C07', width: '2', height: '1', targetWidth: '1' })).toContain('1 × 1 px');
    expect(() => processCalculatorJob({ id: 'C07', width: '0', height: '2', targetWidth: '1' })).toThrow('INVALID_INPUT');
  });
});

describe('G02 opaque sRGB color conversion', () => {
  it('converts a known hex vector to RGB and HSL', () => {
    const result = processCalculatorJob({ id: 'G02', color: '#FF0080', format: 'hex' });
    expect(result).toContain('HEX: #FF0080\nRGB: 255, 0, 128\nHSL: 329.88°, 100.00%, 50.00%');
  });

  it('parses RGB/HSL triplets, quantizes HSL to 8-bit sRGB, and rejects alpha in this converter', () => {
    expect(processCalculatorJob({ id: 'G02', color: '255, 0, 128', format: 'rgb' })).toContain('HEX: #FF0080');
    expect(processCalculatorJob({ id: 'G02', color: '120, 100, 25', format: 'hsl' })).toContain('HEX: #008000');
    expect(() => processCalculatorJob({ id: 'G02', color: '#11223380', format: 'hex' })).toThrow('INVALID_INPUT');
  });
});

describe('G03 WCAG contrast', () => {
  it('checks AA and AAA normal/large thresholds on known opaque vectors', () => {
    const black = processCalculatorJob({ id: 'G03', foreground: '#000000', background: '#FFFFFF' });
    expect(black).toContain('Contrast ratio: 21.00:1');
    expect(black.match(/Pass/g)).toHaveLength(4);
    const gray = processCalculatorJob({ id: 'G03', foreground: '#777777', background: '#FFFFFF' });
    expect(gray).toContain('Contrast ratio: 4.48:1');
    expect(gray).toContain('AA normal text (4.5:1): Fail');
    expect(gray).toContain('AA large text (3:1): Pass');
  });

  it('composites alpha only over a supplied opaque background and rejects translucent backgrounds', () => {
    const semiTransparent = processCalculatorJob({ id: 'G03', foreground: '#00000080', background: '#FFFFFF' });
    expect(semiTransparent).toContain('Composited foreground: #7F7F7F over #FFFFFF');
    expect(() => processCalculatorJob({ id: 'G03', foreground: '#000000', background: '#FFFFFF80' })).toThrow('INVALID_INPUT');
  });
});
