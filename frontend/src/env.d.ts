/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API address; "" means the same origin as the page. Unset: http://127.0.0.1:8000. */
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
