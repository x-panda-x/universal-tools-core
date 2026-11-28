import { capabilities } from '../registry';
import { JobError, requireJob } from './protocol';

export type LineJob =
  | { id: 'T03'; text: string; mode: 'exact' | 'trim-edges' }
  | { id: 'T04'; text: string; direction: 'ascending' | 'descending'; locale: 'en' | 'sv' | 'tr'; numeric: boolean }
  | { id: 'T05'; text: string; find: string; replacement: string }
  | { id: 'T06'; text: string; mode: 'normalize-line-endings' | 'trim-line-edges' | 'collapse-space-tab-runs' }
  | { id: 'T07'; text: string; startNumber: number }
  | { id: 'T08'; left: string; right: string; mode: 'unique' | 'multiset' };

const encoder = new TextEncoder();
const outputLimit = 1_048_576;
const maxLogicalLines = 5000;

function wellFormed(text: string): boolean {
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(index + 1);
      if (index + 1 >= text.length || next < 0xdc00 || next > 0xdfff) return false;
      index++;
    } else if (code >= 0xdc00 && code <= 0xdfff) return false;
  }
  return true;
}

function textBytes(value: string): number {
  requireJob(typeof value === 'string' && wellFormed(value), 'INVALID_INPUT');
  return encoder.encode(value).byteLength;
}

function checkInput(job: LineJob, values: readonly string[]): void {
  requireJob(values.every(value => typeof value === 'string'), 'INVALID_INPUT');
  const totalBytes = values.reduce((total, value) => total + textBytes(value), 0);
  requireJob(totalBytes <= capabilities[job.id].limits.bytes, 'LIMIT_EXCEEDED');
}

function assertOutput(value: string, id: LineJob['id']): string {
  const limit = capabilities[id].limits.outputBytes;
  requireJob(textBytes(value) <= limit && limit <= outputLimit, 'LIMIT_EXCEEDED');
  return value;
}

interface SplitLines {
  lines: string[];
  trailingNewline: boolean;
}

function splitLines(text: string, id: LineJob['id']): SplitLines {
  const normalized = text.replace(/\r\n?/g, '\n');
  if (normalized === '') return { lines: [], trailingNewline: false };
  const trailingNewline = normalized.endsWith('\n');
  const lines = normalized.split('\n');
  if (trailingNewline) lines.pop();
  requireJob(lines.length <= maxLogicalLines, 'LIMIT_EXCEEDED');
  return { lines, trailingNewline };
}

function joinLines(lines: readonly string[], trailingNewline: boolean): string {
  return `${lines.join('\n')}${trailingNewline ? '\n' : ''}`;
}

function deduplicate(job: Extract<LineJob, { id: 'T03' }>): string {
  checkInput(job, [job.text]);
  const { lines, trailingNewline } = splitLines(job.text, job.id);
  requireJob(job.mode === 'exact' || job.mode === 'trim-edges', 'INVALID_INPUT');
  const seen = new Set<string>();
  const output = lines.filter(line => {
    const key = job.mode === 'trim-edges' ? line.trim() : line;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return assertOutput(joinLines(output, trailingNewline), job.id);
}

function sortLines(job: Extract<LineJob, { id: 'T04' }>): string {
  checkInput(job, [job.text]);
  const { lines, trailingNewline } = splitLines(job.text, job.id);
  requireJob(job.direction === 'ascending' || job.direction === 'descending', 'INVALID_INPUT');
  requireJob(['en', 'sv', 'tr'].includes(job.locale), 'INVALID_INPUT');
  requireJob(typeof job.numeric === 'boolean', 'INVALID_INPUT');
  requireJob(typeof Intl.Collator === 'function' && typeof Intl.Collator.supportedLocalesOf === 'function', 'UNSUPPORTED_BROWSER');
  requireJob(Intl.Collator.supportedLocalesOf([job.locale]).length === 1, 'UNSUPPORTED_BROWSER');
  const collator = new Intl.Collator(job.locale, { numeric: job.numeric, sensitivity: 'variant', usage: 'sort' });
  const sorted = lines.map((line, index) => ({ line, index })).sort((left, right) => {
    const comparison = collator.compare(left.line, right.line);
    if (comparison === 0) return left.index - right.index;
    return job.direction === 'ascending' ? comparison : -comparison;
  }).map(item => item.line);
  return assertOutput(joinLines(sorted, trailingNewline), job.id);
}

function replaceLiteral(job: Extract<LineJob, { id: 'T05' }>): string {
  checkInput(job, [job.text, job.find, job.replacement]);
  splitLines(job.text, job.id);
  requireJob(job.find.length > 0 && !/[\r\n]/.test(job.find) && !/[\r\n]/.test(job.replacement), 'INVALID_INPUT');
  const sourceBytes = textBytes(job.text);
  const findBytes = textBytes(job.find);
  const replacementBytes = textBytes(job.replacement);
  let occurrences = 0;
  let cursor = 0;
  for (;;) {
    const found = job.text.indexOf(job.find, cursor);
    if (found < 0) break;
    occurrences++;
    cursor = found + job.find.length;
  }
  const projectedBytes = sourceBytes - occurrences * findBytes + occurrences * replacementBytes;
  requireJob(Number.isSafeInteger(projectedBytes) && projectedBytes >= 0 && projectedBytes <= capabilities[job.id].limits.outputBytes, 'LIMIT_EXCEEDED');
  return assertOutput(job.text.split(job.find).join(job.replacement), job.id);
}

function transformWhitespace(job: Extract<LineJob, { id: 'T06' }>): string {
  checkInput(job, [job.text]);
  splitLines(job.text, job.id);
  requireJob(['normalize-line-endings', 'trim-line-edges', 'collapse-space-tab-runs'].includes(job.mode), 'INVALID_INPUT');
  if (job.mode === 'normalize-line-endings') return assertOutput(job.text.replace(/\r\n?/g, '\n'), job.id);
  const transformed = job.text.split(/(\r\n|\r|\n)/).map((part, index) => {
    if (index % 2 === 1) return part;
    return job.mode === 'trim-line-edges' ? part.replace(/^[ \t]+|[ \t]+$/g, '') : part.replace(/[ \t]{2,}/g, ' ');
  }).join('');
  return assertOutput(transformed, job.id);
}

function addLineNumbers(job: Extract<LineJob, { id: 'T07' }>): string {
  checkInput(job, [job.text]);
  const { lines, trailingNewline } = splitLines(job.text, job.id);
  requireJob(Number.isSafeInteger(job.startNumber) && job.startNumber >= 1 && job.startNumber <= 1_000_000, 'INVALID_INPUT');
  const inputLineBytes = lines.reduce((total, line) => total + textBytes(line), 0);
  const prefixBytes = lines.reduce((total, _line, index) => total + String(job.startNumber + index).length + 2, 0);
  const projectedBytes = inputLineBytes + prefixBytes + Math.max(0, lines.length - 1) + (trailingNewline ? 1 : 0);
  requireJob(projectedBytes <= capabilities[job.id].limits.outputBytes, 'LIMIT_EXCEEDED');
  return assertOutput(joinLines(lines.map((line, index) => `${job.startNumber + index}: ${line}`), trailingNewline), job.id);
}

function countExact(lines: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  return counts;
}

function quoteUpperBoundBytes(line: string): number {
  // JSON escapes at most six ASCII bytes per UTF-16 code unit, plus quotes.
  return line.length * 6 + 2;
}

function compareLists(job: Extract<LineJob, { id: 'T08' }>): string {
  checkInput(job, [job.left, job.right]);
  const first = splitLines(job.left, job.id).lines;
  const second = splitLines(job.right, job.id).lines;
  requireJob(first.length + second.length <= capabilities[job.id].limits.lines, 'LIMIT_EXCEEDED');
  requireJob(job.mode === 'unique' || job.mode === 'multiset', 'INVALID_INPUT');

  let shared: string[];
  let onlyFirst: string[];
  let onlySecond: string[];
  if (job.mode === 'unique') {
    const firstUnique = [...new Set(first)];
    const secondSet = new Set(second);
    const firstSet = new Set(first);
    const secondUnique = [...new Set(second)];
    shared = firstUnique.filter(line => secondSet.has(line));
    onlyFirst = firstUnique.filter(line => !secondSet.has(line));
    onlySecond = secondUnique.filter(line => !firstSet.has(line));
  } else {
    const remainingSecond = countExact(second);
    shared = [];
    onlyFirst = [];
    for (const line of first) {
      const remaining = remainingSecond.get(line) ?? 0;
      if (remaining > 0) { shared.push(line); remainingSecond.set(line, remaining - 1); }
      else onlyFirst.push(line);
    }
    const remainingFirst = countExact(first);
    onlySecond = [];
    for (const line of second) {
      const remaining = remainingFirst.get(line) ?? 0;
      if (remaining > 0) remainingFirst.set(line, remaining - 1);
      else onlySecond.push(line);
    }
  }

  const sections: readonly [string, readonly string[]][] = [
    [`In both (${shared.length})`, shared],
    [`Only in first (${onlyFirst.length})`, onlyFirst],
    [`Only in second (${onlySecond.length})`, onlySecond]
  ];
  const estimate = sections.reduce((total, [header, lines]) => total + textBytes(header) + 1 +
    lines.reduce((sum, line) => sum + quoteUpperBoundBytes(line) + 1, 0), 0);
  requireJob(estimate <= capabilities[job.id].limits.outputBytes, 'LIMIT_EXCEEDED');
  const output = sections.map(([header, lines]) => `${header}\n${lines.map(line => JSON.stringify(line)).join('\n')}`).join('\n');
  return assertOutput(output, job.id);
}

export function processLineJob(job: LineJob): string {
  requireJob(job && typeof job === 'object', 'INVALID_INPUT');
  switch (job.id) {
    case 'T03': return deduplicate(job);
    case 'T04': return sortLines(job);
    case 'T05': return replaceLiteral(job);
    case 'T06': return transformWhitespace(job);
    case 'T07': return addLineNumbers(job);
    case 'T08': return compareLists(job);
    default: throw new JobError('INVALID_INPUT');
  }
}
