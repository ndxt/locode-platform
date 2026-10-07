export function resolvePort(value: string | number | undefined, fallback: number): number;
export function canBindPort(port: number): Promise<boolean>;
export function findAvailablePort(startPort: number): Promise<number>;
