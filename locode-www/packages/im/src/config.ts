export type ApplicationImPlacement = 'right-bottom' | 'left-bottom' | 'header';

export interface ApplicationImConfig {
  enabled: boolean;
  placement: ApplicationImPlacement;
  unitAsImGroup: boolean;
}

/** The backend returns appSetUp as either an object or serialized JSON. */
export function readApplicationImConfig(appSetUp: unknown): ApplicationImConfig {
  let setup = appSetUp;
  if (typeof setup === 'string') {
    try {
      setup = JSON.parse(setup);
    } catch {
      setup = undefined;
    }
  }
  const im =
    setup && typeof setup === 'object' && !Array.isArray(setup)
      ? (setup as Record<string, unknown>).im
      : undefined;
  const config =
    im && typeof im === 'object' && !Array.isArray(im) ? (im as Record<string, unknown>) : {};
  return {
    enabled: config.enabled === true,
    placement:
      config.placement === 'left-bottom' || config.placement === 'header'
        ? config.placement
        : 'right-bottom',
    unitAsImGroup: config.unitAsImGroup === true,
  };
}
