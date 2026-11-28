export const messages = {
  INVALID_CROP: 'Choose whole-pixel dimensions and a rectangle inside the displayed image.',
  INVALID_INPUT: 'Check the input and options, then try again. Your entries are still available.',
  INVALID_JSON: 'This is not valid JSON. Check the syntax and try again.',
  UNSUPPORTED_FORMAT: 'This input uses a format or structure this tool cannot read. Check the accepted formats and try another input.',
  INVALID_TYPE: 'Choose a supported file format. See Limits.',
  LIMIT_EXCEEDED: 'This input is above the limit shown here. Choose a smaller file or selection and try again.',
  UNSUPPORTED_BROWSER: 'Your browser is missing a feature this tool needs. Try an up-to-date browser; your input is still available.',
  CANCELLED: 'Processing stopped. Your input is still available.', TIMEOUT: 'This took too long. Try a smaller file or selection; your input is still available.',
  PROCESSING_FAILED: 'The task could not be completed. Check the input and settings, then try again.',
  OUTPUT_INVALID: 'The result could not be checked. Try a different supported input.',
  TARGET_UNMET: 'None of the tested quality settings produced a smaller PDF within the target size.',
  JPEG_TARGET_UNMET: 'None of the tested JPEG qualities met the byte limit at these dimensions. Increase the byte limit or choose smaller dimensions.'
} as const;
export type Issue = keyof typeof messages;
export class JobError extends Error {
  constructor(readonly code: Issue) { super(code); }
}
export function requireJob(condition: unknown, code: Issue): asserts condition {
  if (!condition) throw new JobError(code);
}
