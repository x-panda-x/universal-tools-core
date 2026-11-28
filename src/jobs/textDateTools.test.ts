import { describe, expect, it } from 'vitest';
import { processTextDateJob } from './textDateTools';

describe('text case conversion', () => {
  it('uses English Unicode casing, including expansions, and preserves word separators', () => {
    expect(processTextDateJob({ id: 'T02', text: 'straße  e\u0301lan 👩‍👩‍👧‍👦', mode: 'upper' })).toBe('STRASSE  E\u0301LAN 👩‍👩‍👧‍👦');
    expect(processTextDateJob({ id: 'T02', text: 'hELLO,  STRAẞE!', mode: 'lower' })).toBe('hello,  straße!');
    expect(processTextDateJob({ id: 'T02', text: 'hELLO,  STRAẞE!', mode: 'title' })).toBe('Hello,  Straße!');
    expect(processTextDateJob({ id: 'T02', text: 'e\u0301LAN  👩‍👩‍👧‍👦!', mode: 'title' })).toBe('Élan  👩‍👩‍👧‍👦!');
  });

  it('rejects malformed UTF-16 and enforces the text byte limit', () => {
    expect(() => processTextDateJob({ id: 'T02', text: '\ud800', mode: 'upper' })).toThrow('INVALID_INPUT');
    expect(() => processTextDateJob({ id: 'T02', text: 'a'.repeat(65_537), mode: 'lower' })).toThrow('LIMIT_EXCEEDED');
  });
});

describe('Unix timestamp conversion', () => {
  it('handles zero, pre-epoch seconds, and explicit milliseconds', () => {
    expect(processTextDateJob({ id: 'D08', value: '0', mode: 'epoch-to-date', unit: 'seconds' })).toContain('UTC: 1970-01-01T00:00:00.000Z');
    expect(processTextDateJob({ id: 'D08', value: '-1', mode: 'epoch-to-date', unit: 'seconds' })).toContain('UTC: 1969-12-31T23:59:59.000Z');
    expect(processTextDateJob({ id: 'D08', value: '1', mode: 'epoch-to-date', unit: 'milliseconds' })).toContain('Unix seconds: 0.001');
    expect(processTextDateJob({ id: 'D08', value: '1.001', mode: 'epoch-to-date', unit: 'seconds' })).toContain('UTC: 1970-01-01T00:00:01.001Z');
    expect(processTextDateJob({ id: 'D08', value: '1764296285123', mode: 'epoch-to-date', unit: 'milliseconds' })).toContain('Unix milliseconds: 1764296285123');
    expect(processTextDateJob({ id: 'D08', value: '-0.001', mode: 'epoch-to-date', unit: 'seconds' })).toContain('Unix milliseconds: -1');
  });

  it('requires an explicit offset for date input and normalizes to UTC', () => {
    const output = processTextDateJob({ id: 'D08', value: '2024-02-29T12:30:00+02:30', mode: 'date-to-epoch', unit: 'seconds' });
    expect(output).toContain('UTC: 2024-02-29T10:00:00.000Z');
    expect(() => processTextDateJob({ id: 'D08', value: '2024-02-29T12:30:00', mode: 'date-to-epoch', unit: 'seconds' })).toThrow('INVALID_INPUT');
    expect(() => processTextDateJob({ id: 'D08', value: '2023-02-29T12:30:00Z', mode: 'date-to-epoch', unit: 'seconds' })).toThrow('INVALID_INPUT');
  });
});

describe('percentage change', () => {
  it('shows the standard formula and uses the signed original denominator', () => {
    expect(processTextDateJob({ id: 'C01', original: '20', updated: '25' })).toContain('25%');
    expect(processTextDateJob({ id: 'C01', original: '-20', updated: '-25' })).toContain('25%');
  });

  it('reports zero-baseline change as undefined, including zero to zero', () => {
    expect(processTextDateJob({ id: 'C01', original: '0', updated: '2' })).toContain('undefined (the original is zero)');
    expect(processTextDateJob({ id: 'C01', original: '0', updated: '0' })).toContain('both values are zero');
  });
});

describe('calendar date difference', () => {
  it('counts date-only UTC calendar days across leap days and daylight-saving dates', () => {
    expect(processTextDateJob({ id: 'C03', start: '2024-03-09', end: '2024-03-11', mode: 'exclusive' })).toContain('Calendar days (exclusive): 2');
    expect(processTextDateJob({ id: 'C03', start: '2024-02-28', end: '2024-03-01', mode: 'inclusive' })).toContain('Calendar days (inclusive): 3');
    expect(processTextDateJob({ id: 'C03', start: '2024-03-11', end: '2024-03-09', mode: 'exclusive' })).toContain(': 2');
  });

  it('rejects impossible dates and malformed date formats', () => {
    expect(() => processTextDateJob({ id: 'C03', start: '2023-02-29', end: '2023-03-01', mode: 'exclusive' })).toThrow('INVALID_INPUT');
    expect(() => processTextDateJob({ id: 'C03', start: '03/01/2024', end: '2024-03-02', mode: 'exclusive' })).toThrow('INVALID_INPUT');
  });
});

describe('unit conversion', () => {
  it('applies temperature offsets and length factors', () => {
    expect(processTextDateJob({ id: 'C05', value: '0', from: 'C', to: 'F' })).toContain('32 F');
    expect(processTextDateJob({ id: 'C05', value: '1', from: 'm', to: 'ft' })).toContain('3.28083989501 ft');
    expect(processTextDateJob({ id: 'C05', value: '1', from: 'kg', to: 'g' })).toContain('1000 g');
  });

  it('rejects mixed dimensions, invalid values, and temperatures below absolute zero', () => {
    expect(() => processTextDateJob({ id: 'C05', value: '1', from: 'm', to: 'kg' })).toThrow('INVALID_INPUT');
    expect(() => processTextDateJob({ id: 'C05', value: '-274', from: 'C', to: 'K' })).toThrow('INVALID_INPUT');
    expect(() => processTextDateJob({ id: 'C05', value: '-1', from: 'K', to: 'C' })).toThrow('INVALID_INPUT');
    expect(() => processTextDateJob({ id: 'C05', value: '-460', from: 'F', to: 'C' })).toThrow('INVALID_INPUT');
    expect(() => processTextDateJob({ id: 'C05', value: 'Infinity', from: 'm', to: 'km' })).toThrow('INVALID_INPUT');
  });
});
