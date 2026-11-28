const textLimits = { bytes: 65536, outputBytes: 1048576, milliseconds: 10000 };
const lineLimits = { ...textLimits, lines: 5000 };
export const capabilities = {
  C02: { engine: 'ECMAScript exact arithmetic', input: 'text/plain', output: 'text/plain', execution: 'local-worker', options: {}, limits: { ...textLimits, bytes: 128 }, requires: ['Worker'], fixture: 'ratio-proportion' },
  C04: { engine: 'ECMAScript exact arithmetic', input: 'text/plain', output: 'text/plain', execution: 'local-worker', options: {}, limits: { ...textLimits, bytes: 64 }, requires: ['Worker'], fixture: 'duration-conversion' },
  C06: { engine: 'ECMAScript exact arithmetic', input: 'text/plain', output: 'text/plain', execution: 'local-worker', options: {}, limits: { ...textLimits, bytes: 64 }, requires: ['Worker'], fixture: 'discount-calculator' },
  C07: { engine: 'ECMAScript exact arithmetic', input: 'text/plain', output: 'text/plain', execution: 'local-worker', options: {}, limits: { ...textLimits, bytes: 64 }, requires: ['Worker'], fixture: 'aspect-ratio-calculator' },
  G02: { engine: 'sRGB arithmetic', input: 'text/plain', output: 'text/plain', execution: 'local-worker', options: {}, limits: { ...textLimits, bytes: 128 }, requires: ['Worker'], fixture: 'color-converter' },
  G03: { engine: 'sRGB arithmetic', input: 'text/plain', output: 'text/plain', execution: 'local-worker', options: {}, limits: { ...textLimits, bytes: 32 }, requires: ['Worker'], fixture: 'color-contrast' },
  T03: { engine: 'ECMAScript Unicode strings', input: 'text/plain', output: 'text/plain', execution: 'local-worker', options: {}, limits: lineLimits, requires: ['Worker'], fixture: 'remove-duplicate-lines' },
  T04: { engine: 'Intl.Collator', input: 'text/plain', output: 'text/plain', execution: 'local-worker', options: {}, limits: lineLimits, requires: ['Worker', 'Intl.Collator'], fixture: 'sort-lines' },
  T05: { engine: 'ECMAScript Unicode strings', input: 'text/plain', output: 'text/plain', execution: 'local-worker', options: {}, limits: lineLimits, requires: ['Worker'], fixture: 'find-replace-text' },
  T06: { engine: 'ECMAScript Unicode strings', input: 'text/plain', output: 'text/plain', execution: 'local-worker', options: {}, limits: lineLimits, requires: ['Worker'], fixture: 'normalize-whitespace' },
  T07: { engine: 'ECMAScript Unicode strings', input: 'text/plain', output: 'text/plain', execution: 'local-worker', options: {}, limits: lineLimits, requires: ['Worker'], fixture: 'add-line-numbers' },
  T08: { engine: 'ECMAScript Unicode strings', input: 'text/plain', output: 'text/plain', execution: 'local-worker', options: {}, limits: lineLimits, requires: ['Worker'], fixture: 'compare-lists' },
  D12: { engine: 'Line comparison', input: 'text/plain', output: 'text/plain', execution: 'local-worker',
    options: {}, limits: { ...textLimits, lines: 500 }, requires: ['Worker'], fixture: 'compare-text' },
} as const;
