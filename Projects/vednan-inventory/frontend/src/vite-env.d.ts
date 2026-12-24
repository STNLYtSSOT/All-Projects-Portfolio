/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_USE_MOCKS?: string;
  readonly VITE_API_URL?: string;
  /** The test site says so on every screen. */
  readonly VITE_TEST_SITE?: string;
  /** Site key of the Turnstile bot check on the sign-in page; off without it. */
  readonly VITE_TURNSTILE_SITE_KEY?: string;
}
