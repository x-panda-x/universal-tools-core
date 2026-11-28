import { createTwoFilesPatch } from 'diff';
import { JobError, requireJob } from './protocol';
import { capabilities } from '../registry';

const encoder = new TextEncoder();

function isWellFormedUtf16(text: string): boolean {
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (index + 1 >= text.length) return false;
      const next = text.charCodeAt(index + 1);
      if (next < 0xdc00 || next > 0xdfff) return false;
      index++;
    } else if (code >= 0xdc00 && code <= 0xdfff) return false;
  }
  return true;
}

function assertTextBudget(values: readonly string[], output?: string): void {
  const cap = capabilities.D12.limits;
  requireJob(values.every(value => typeof value === 'string'), 'INVALID_INPUT');
  requireJob(values.reduce((total, value) => total + encoder.encode(value).byteLength, 0) <= cap.bytes, 'LIMIT_EXCEEDED');
  if (output !== undefined) requireJob(encoder.encode(output).byteLength <= cap.outputBytes, 'LIMIT_EXCEEDED');
}

export function compareText(left: string, right: string): string {
  assertTextBudget([left, right]);
  const lineLimit = capabilities.D12.limits.lines;
  const leftLines = left.split(/\r\n|\r|\n/);
  const rightLines = right.split(/\r\n|\r|\n/);
  requireJob(leftLines.length <= lineLimit && rightLines.length <= lineLimit, 'LIMIT_EXCEEDED');
  if (left === right) return 'No differences found.';
  const patch = createTwoFilesPatch('Original', 'Updated', left, right, '', '', { context: 3 });
  assertTextBudget([left, right], patch);
  return patch;
}

function encodeBase64Utf8(text: string): string {
  const bytes = encoder.encode(text);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function decodeBase64Utf8(text: string): string {
  requireJob(text.length % 4 === 0 && /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text), 'INVALID_INPUT');
  let binary: string;
  try { binary = atob(text); } catch { throw new JobError('INVALID_INPUT'); }
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  let decoded: string;
  try { decoded = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { throw new JobError('INVALID_INPUT'); }
  requireJob(encodeBase64Utf8(decoded) === text, 'INVALID_INPUT');
  return decoded;
}

export function transformText(id: 'D04' | 'D05', text: string, mode: 'encode' | 'decode'): string {
  requireJob(typeof text === 'string' && (id === 'D04' || id === 'D05') && (mode === 'encode' || mode === 'decode'), 'INVALID_INPUT');
  requireJob(isWellFormedUtf16(text), 'INVALID_INPUT');
  assertTextBudget([text]);
  let result: string;
  try {
    if (id === 'D04') result = mode === 'encode' ? encodeBase64Utf8(text) : decodeBase64Utf8(text);
    else result = mode === 'encode' ? encodeURIComponent(text) : decodeURIComponent(text);
  } catch (error) {
    if (error instanceof JobError) throw error;
    throw new JobError('INVALID_INPUT');
  }
  assertTextBudget([text], result);
  return result;
}
