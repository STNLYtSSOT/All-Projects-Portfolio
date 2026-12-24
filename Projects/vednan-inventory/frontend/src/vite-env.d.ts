/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_USE_MOCKS?: string;
  readonly VITE_API_URL?: string;
  /** Site key of the Turnstile bot check on the sign-in page; off without it. */
  readonly VITE_TURNSTILE_SITE_KEY?: string;
}
