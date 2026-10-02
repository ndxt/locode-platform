/** A project epoch is captured by a read/review, never refreshed by dispatching a write. */
export function validateProjectGeneration(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^(0|[1-9][0-9]*)$/.test(value) ||
    BigInt(value) > 9223372036854775807n
  ) {
    throw new Error('PROJECT_WRITE_REQUEST_INVALID: project generation must be a decimal string.');
  }
  return value;
}

export function validateProjectGenerations(value: unknown): Record<string, string> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new Error('PROJECT_WRITE_REQUEST_INVALID: expectedGenerations must be an object.');
  const entries = Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
  for (const [applicationId, generation] of entries) {
    if (!applicationId.trim() || applicationId !== applicationId.trim())
      throw new Error('PROJECT_WRITE_REQUEST_INVALID: application identity is invalid.');
    validateProjectGeneration(generation);
  }
  return Object.fromEntries(entries) as Record<string, string>;
}

export class ProjectGenerationSession {
  private generation?: string;
  private changed = false;

  hasBaseline(): boolean {
    return this.generation !== undefined;
  }

  observe(value: unknown): string {
    const observed = validateProjectGeneration(value);
    if (this.generation === undefined) this.generation = observed;
    if (this.generation !== observed) this.changed = true;
    return this.require();
  }

  /** A durable stage can establish its original epoch after a process restart. */
  frozen(value: unknown): string {
    const frozen = validateProjectGeneration(value);
    if (this.generation === undefined) this.generation = frozen;
    if (this.generation !== frozen) this.changed = true;
    return this.require();
  }

  require(): string {
    if (this.changed)
      throw new Error(
        'PROJECT_GENERATION_CHANGED: preserve the original request, start a new project session and review again.',
      );
    if (this.generation === undefined)
      throw new Error(
        'PROJECT_GENERATION_REQUIRED: read project context before preparing a write.',
      );
    return this.generation;
  }
}
