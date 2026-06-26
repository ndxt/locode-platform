/// <reference types="vite/client" />

declare module '*.css';
declare module '@chatui/core/dist/index.css';

declare module 'vanta/dist/vanta.halo.min.js' {
  const createHalo: (options: Record<string, unknown>) => {
    destroy: () => void;
    resize?: () => void;
  };
  export default createHalo;
}
