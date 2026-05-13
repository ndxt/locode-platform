import type { TelemetryAdapter } from './types.js'

export const noopTelemetry: TelemetryAdapter = {
  event() {},
  error() {},
  debug() {},
}
