// Browser hosts inject these Vite settings. Node consumers have no import.meta.env.
interface ImportMetaEnv {
  DEV: boolean;
  PROD: boolean;
  VITE_LOCODE_AGENT_PREFIX?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
