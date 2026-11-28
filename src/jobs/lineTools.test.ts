import { describe, expect, it } from 'vitest';
import { processLineJob } from './lineTools';

describe('T03 duplicate-line removal', () => {
  it('keeps first occurrences and preserves blank lines and the final newline', () => {
    expect(processLineJob({ id: 'T03', text: 'b\na\nb\n\n\n', mode: 'exact' })).toBe('b\na\n\n');
  });

  it('can compare trimmed keys while preserving the first original spelling', () => {
    expect(processLineJob({ id: 'T03', text: ' Alpha \nAlpha\n beta \nbeta\n', mode: 'trim-edges' })).toBe(' Alpha \n beta \n');
    expect(processLineJob({ id: 'T03', text: 'é\ne\u0301', mode: 'exact' })).toBe('é\ne\u0301');
  });
});

describe('T04 locale-aware line sorting', () => {
  it('uses numeric digit ordering and preserves the final newline', () => {
    expect(processLineJob({ id: 'T04', text: 'file10\nfile2\nfile1\n', direction: 'ascending', locale: 'en', numeric: true }))
      .toBe('file1\nfile2\nfile10\n');
    expect(processLineJob({ id: 'T04', text: 'file10\nfile2\nfile1', direction: 'descending', locale: 'en', numeric: true }))
      .toBe('file10\nfile2\nfile1');
  });

  it('rejects an invalid locale, direction, and line count', () => {
    expect(() => processLineJob({ id: 'T04', text: 'a', direction: 'up' as never, locale: 'xx' as never, numeric: false })).toThrow('INVALID_INPUT');
    expect(() => processLineJob({ id: 'T04', text: 'x\n'.repeat(5001), direction: 'ascending', locale: 'en', numeric: false })).toThrow('LIMIT_EXCEEDED');
  });
});

describe('T05 literal replacement', () => {
  it('replaces non-overlapping exact substrings and treats replacement tokens literally', () => {
    expect(processLineJob({ id: 'T05', text: 'aaaa\r\ncafé', find: 'aa', replacement: '$&' })).toBe('$&$&\r\ncafé');
  });

  it('rejects empty or multiline search and stops expansions before allocating output', () => {
    expect(() => processLineJob({ id: 'T05', text: 'text', find: '', replacement: 'x' })).toThrow('INVALID_INPUT');
    expect(() => processLineJob({ id: 'T05', text: 'text', find: 't\ne', replacement: 'x' })).toThrow('INVALID_INPUT');
    expect(() => processLineJob({ id: 'T05', text: 'x'.repeat(65_000), find: 'x', replacement: 'x'.repeat(20) })).toThrow('LIMIT_EXCEEDED');
  });
});

describe('T06 whitespace cleanup', () => {
  it('normalizes CRLF and CR to LF only in the selected mode', () => {
    expect(processLineJob({ id: 'T06', text: 'a\r\nb\rc', mode: 'normalize-line-endings' })).toBe('a\nb\nc');
  });

  it('trims ASCII spaces and tabs at line edges without changing delimiters', () => {
    expect(processLineJob({ id: 'T06', text: '\t a \t\r\n  b\t\r c ', mode: 'trim-line-edges' })).toBe('a\r\nb\rc');
  });

  it('collapses repeated spaces and tabs within each line while preserving one space', () => {
    expect(processLineJob({ id: 'T06', text: 'a\t \t b\r\nc    d', mode: 'collapse-space-tab-runs' })).toBe('a b\r\nc d');
  });
});

describe('T07 line numbering', () => {
  it('numbers blank lines, honors the starting number, and preserves final newline', () => {
    expect(processLineJob({ id: 'T07', text: 'first\n\nlast\n', startNumber: 7 })).toBe('7: first\n8: \n9: last\n');
  });

  it('returns empty input unchanged and rejects invalid start values or malformed UTF-16', () => {
    expect(processLineJob({ id: 'T07', text: '', startNumber: 1 })).toBe('');
    expect(() => processLineJob({ id: 'T07', text: 'x', startNumber: 0 })).toThrow('INVALID_INPUT');
    expect(() => processLineJob({ id: 'T07', text: '\ud800', startNumber: 1 })).toThrow('INVALID_INPUT');
  });
});

describe('T08 list comparison', () => {
  it('compares exact lines with unique first-occurrence order and explicit blank-line values', () => {
    expect(processLineJob({ id: 'T08', left: 'A\nB\nA\n\n', right: 'B\nC\n\n', mode: 'unique' })).toBe(
      'In both (2)\n"B"\n""\nOnly in first (1)\n"A"\nOnly in second (1)\n"C"'
    );
  });

  it('accounts for duplicate counts in multiset mode', () => {
    expect(processLineJob({ id: 'T08', left: 'a\na\nb', right: 'a\nc\nc', mode: 'multiset' })).toBe(
      'In both (1)\n"a"\nOnly in first (2)\n"a"\n"b"\nOnly in second (2)\n"c"\n"c"'
    );
  });

  it('rejects excess combined lines and malformed UTF-16', () => {
    expect(() => processLineJob({ id: 'T08', left: 'x\n'.repeat(2500), right: 'y\n'.repeat(2501), mode: 'unique' })).toThrow('LIMIT_EXCEEDED');
    expect(() => processLineJob({ id: 'T08', left: '\ud800', right: '', mode: 'unique' })).toThrow('INVALID_INPUT');
  });
});
