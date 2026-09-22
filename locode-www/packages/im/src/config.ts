export interface ApplicationImConfig {
  enabled: boolean;
}

/** The backend returns appSetUp as either an object or serialized JSON. */
export function readApplicationImConfig(appSetUp: unknown): ApplicationImConfig {
  let setup = appSetUp;
  if (typeof setup === 'string') {
    try {
      setup = JSON.parse(setup);
    } catch {
      return { enabled: false };
    }
  }
  const im =
    setup && typeof setup === 'object' && !Array.isArray(setup)
      ? (setup as Record<string, unknown>).im
      : undefined;
  return {
    enabled: Boolean(
      im &&
      typeof im === 'object' &&
      !Array.isArray(im) &&
      (im as Record<string, unknown>).enabled === true,
    ),
  };
}
