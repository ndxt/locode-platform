/// <reference types="vite/client" />

declare module 'vanta/dist/vanta.halo.min.js' {
  const createHalo: (options: Record<string, unknown>) => {
    destroy: () => void;
    resize?: () => void;
  };
  export default createHalo;
}
