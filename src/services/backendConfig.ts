export type BackendMode = 'local-preview' | 'amplify-gen3';

export interface AmplifyPolicyConfig {
  readonly plan: 'Basic';
  readonly monthlyPriceInr: 0;
  readonly overagesEnabled: false;
}

export interface AmplifyRuntimeEnv {
  readonly url: string;
  readonly publishableKey: string;
}

export const AMPLIFY_POLICY: AmplifyPolicyConfig = {
  plan: 'Basic',
  monthlyPriceInr: 0,
  overagesEnabled: false,
};

/**
 * Polling interval for database-backed synchronization while dashboard is visible.
 */
export const NOTICE_POLL_INTERVAL_MS = 20_000;

export const LOCAL_PREVIEW_USER_ID = 'local-author@briefbeacon.dev';

/**
 * Reads the build-time / local-runner-injected Amplify Gen 3 environment values.
 * These values are explicitly inlined in vite.config.ts via `define`.
 */
export function getAmplifyEnv(): AmplifyRuntimeEnv {
  const rawUrl = typeof import.meta.env.AMPLIFY_BACKEND_URL === 'string'
    ? import.meta.env.AMPLIFY_BACKEND_URL.trim()
    : '';
  const rawKey = typeof import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY === 'string'
    ? import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY.trim()
    : '';

  return {
    url: rawUrl.replace(/\/+$/, ''),
    publishableKey: rawKey,
  };
}

export function isAmplifyConfigured(env: AmplifyRuntimeEnv = getAmplifyEnv()): boolean {
  return env.url.length > 0 && env.publishableKey.length > 0;
}

export function getBackendMode(env: AmplifyRuntimeEnv = getAmplifyEnv()): BackendMode {
  return isAmplifyConfigured(env) ? 'amplify-gen3' : 'local-preview';
}

export const BACKEND_POLICY = {
  ...AMPLIFY_POLICY,
  mode: getBackendMode(),
} as const;

/**
 * Raised when a caller invokes a real AWS Amplify authentication or database
 * operation while the backend is not configured or connected.
 */
export class BackendNotConfiguredError extends Error {
  readonly code = 'BACKEND_NOT_CONFIGURED';

  constructor(operation: string) {
    super(
      `${operation} is unavailable because AMPLIFY_BACKEND_URL and ` +
        'AMPLIFY_BACKEND_PUBLISHABLE_KEY are not set. Start the local backend with ' +
        '`aws amplifygen3 local run`.',
    );
    this.name = 'BackendNotConfiguredError';
  }
}

export function isNetworkError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const msg = error.message.toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('econnrefused') ||
    msg.includes('timeout')
  );
}
