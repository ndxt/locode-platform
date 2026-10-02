import type { ApplicationImConfig } from '@shenbi/im/config';

export interface SettingsConfiguration {
  appSetUp: Record<string, unknown>;
}

/** Runtime settings belong to appSetUp; preserve unowned application and IM settings. */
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
      ...runtimeSettings,
      im: {
        ...(im && typeof im === 'object' && !Array.isArray(im) ? im : {}),
        ...imConfig,
      },
    },
  };
}
