import type { ApplicationImConfig } from '@shenbi/im/config';

export interface SettingsConfiguration {
  appSetUp: Record<string, unknown>;
  gitConfig: Record<string, unknown>;
}

/** Both backend fields are replaced in full, so preserve unowned settings. */
export function mergeSettingsConfiguration(
  original: SettingsConfiguration | undefined,
  baseData: Record<string, unknown>,
  runtimeSettings: Record<string, unknown>,
  imConfig: ApplicationImConfig,
): SettingsConfiguration {
  const im = original?.appSetUp.im;
  return {
    appSetUp: {
      ...original?.appSetUp,
      ...baseData,
      im: {
        ...(im && typeof im === 'object' && !Array.isArray(im) ? im : {}),
        ...imConfig,
      },
    },
    gitConfig: { ...original?.gitConfig, ...runtimeSettings },
  };
}
