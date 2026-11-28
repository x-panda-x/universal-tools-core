import { describe, expect, it } from 'vitest';
import { compareText, transformText } from './textTools';

describe('bounded local text tools', () => {
  it('creates a deterministic unified line diff and handles identical Unicode text', () => {
    expect(compareText('alpha\nkeep\nold\n', 'alpha\nkeep\nnew\n')).toContain('-old\n+new');
    expect(compareText('same\n雪\n', 'same\n雪\n')).toBe('No differences found.');
  });

  it('round-trips Unicode through UTF-8 Base64', () => {
    const encoded = transformText('D04', 'café 🪻\n', 'encode');
    expect(encoded).toBe('Y2Fmw6kg8J+quwo=');
    expect(transformText('D04', encoded, 'decode')).toBe('café 🪻\n');
    const bom = transformText('D04', '\uFEFFheader', 'encode');
    expect(transformText('D04', bom, 'decode')).toBe('\uFEFFheader');
  });

  it('rejects malformed or non-UTF-8 Base64', () => {
    expect(() => transformText('D04', '%%%=', 'decode')).toThrow('INVALID_INPUT');
    expect(() => transformText('D04', '/w==', 'decode')).toThrow('INVALID_INPUT');
    expect(() => transformText('D04', '\uD800', 'encode')).toThrow('INVALID_INPUT');
    expect(() => transformText('D04', 'end\uD800', 'encode')).toThrow('INVALID_INPUT');
  });

  it('encodes one URL component and preserves literal plus on decode', () => {
    expect(transformText('D05', 'a b+c/雪', 'encode')).toBe('a%20b%2Bc%2F%E9%9B%AA');
    expect(transformText('D05', 'a+b%20c', 'decode')).toBe('a+b c');
    expect(() => transformText('D05', '%E0%A4%A', 'decode')).toThrow('INVALID_INPUT');
  });

  it('enforces shared text byte and diff line bounds', () => {
    expect(compareText('a'.repeat(32768), 'a'.repeat(32767) + 'b')).toContain('@@');
    expect(() => compareText('a'.repeat(32769), 'b'.repeat(32768))).toThrow('LIMIT_EXCEEDED');
    expect(() => compareText(Array(502).fill('x').join('\n'), 'x')).toThrow('LIMIT_EXCEEDED');
    expect(() => transformText('D05', 'a'.repeat(65537), 'encode')).toThrow('LIMIT_EXCEEDED');
  });
});
