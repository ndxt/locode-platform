import { defineConfig } from 'vite';
import previewConfig from './vite.config';

// Keep production module/Monaco resolution; this fixture has no backend or application proxy.
export default defineConfig((env) => {
  const config = previewConfig(env);
  return {
    ...config,
    plugins: (config.plugins ?? []).filter(
      (plugin) =>
        !(
          plugin &&
          typeof plugin === 'object' &&
          'name' in plugin &&
          plugin.name === 'check-applications-runtime-target'
        ),
    ),
    server: { ...config.server, host: '127.0.0.1', proxy: {} },
  };
});
