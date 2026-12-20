import { createClient } from '@aws-amplifygen3/backend-client-js';
import { BackendNotConfiguredError, getAmplifyEnv, isAmplifyConfigured } from './backendConfig';

export type AmplifyBackendClient = ReturnType<typeof createClient>;

let singletonClient: AmplifyBackendClient | null = null;

/**
 * Returns the singleton AWS Amplify Gen 3 client configured with
 * AMPLIFY_BACKEND_URL (no /rest or /auth suffix) and AMPLIFY_BACKEND_PUBLISHABLE_KEY.
 */
export function getAmplifyClient(): AmplifyBackendClient {
  if (singletonClient !== null) {
    return singletonClient;
  }

  const env = getAmplifyEnv();
  if (!isAmplifyConfigured(env)) {
    throw new BackendNotConfiguredError('AWS Amplify Gen 3 client initialization');
  }

  singletonClient = createClient(env.url, env.publishableKey);
  return singletonClient;
}
