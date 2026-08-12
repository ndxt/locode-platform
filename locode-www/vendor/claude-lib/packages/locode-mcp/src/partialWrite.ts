export interface LocodePartialWriteDetails {
  result: unknown;
  completedCount: number;
  failureTarget?: string;
}

export class LocodePartialWriteError extends Error {
  readonly details: LocodePartialWriteDetails;

  constructor(cause: unknown, details: LocodePartialWriteDetails) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'LocodePartialWriteError';
    this.details = details;
  }
}

export function readLocodePartialWriteDetails(
  error: unknown,
): LocodePartialWriteDetails | undefined {
  return error instanceof LocodePartialWriteError ? error.details : undefined;
}
