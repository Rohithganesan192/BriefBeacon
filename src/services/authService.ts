import { getAmplifyClient } from './amplifyClient';
import {
  BackendNotConfiguredError,
  LOCAL_PREVIEW_USER_ID,
  isNetworkError,
  type BackendMode,
} from './backendConfig';

export interface AuthSession {
  userId: string;
  email: string;
  name?: string;
  isLocalPreview: boolean;
}

export interface AuthCredentials {
  email: string;
  password: string;
}

export interface SignUpCredentials extends AuthCredentials {
  name?: string;
}

export interface SignUpResult {
  session: AuthSession | null;
  requiresSignInOrVerification: boolean;
  message?: string;
}

export interface AuthService {
  readonly mode: BackendMode;
  getCurrentSession(): Promise<AuthSession | null>;
  signIn(credentials: AuthCredentials): Promise<AuthSession>;
  signUp(credentials: SignUpCredentials): Promise<SignUpResult>;
  signOut(): Promise<void>;
}

function mapAuthError(error: unknown, fallback: string): Error {
  if (error instanceof BackendNotConfiguredError) {
    return error;
  }
  if (isNetworkError(error)) {
    return new Error(
      'Unable to reach the authentication server. Verify the local backend is running.',
    );
  }

  const rawMessage =
    typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string'
      ? error.message
      : error instanceof Error
        ? error.message
        : '';

  const lower = rawMessage.toLowerCase();
  if (lower.includes('invalid email or password') || lower.includes('invalid credentials')) {
    return new Error('Invalid email or password. Please check your credentials and try again.');
  }
  if (
    lower.includes('user already exists') ||
    lower.includes('already registered') ||
    lower.includes('duplicate')
  ) {
    return new Error('An account with this email already exists. Try signing in instead.');
  }
  if (lower.includes('password') && lower.includes('short')) {
    return new Error('Password must be at least 8 characters long.');
  }
  if (lower.includes('not verified') || lower.includes('verify')) {
    return new Error(
      'Email verification is required before signing in. Check the local Mailpit inbox.',
    );
  }
  if (lower.includes('unauthorized') || lower.includes('401')) {
    return new Error('Your session has expired. Please sign in again.');
  }

  return new Error(rawMessage.trim().length > 0 ? rawMessage : fallback);
}

function extractSession(
  rawSession: unknown,
): AuthSession | null {
  if (typeof rawSession !== 'object' || rawSession === null) {
    return null;
  }

  const record = rawSession as {
    user?: { id?: unknown; email?: unknown; name?: unknown } | null;
  };
  const user = record.user;
  if (!user || typeof user.id !== 'string' || typeof user.email !== 'string') {
    return null;
  }

  return {
    userId: user.id,
    email: user.email,
    name: typeof user.name === 'string' && user.name.trim().length > 0 ? user.name : undefined,
    isLocalPreview: false,
  };
}

/**
 * Real AWS Amplify Gen 3 email/password authentication service.
 * Uses official Better Auth-backed SDK methods; never stores passwords or tokens manually.
 */
export const amplifyAuthService: AuthService = {
  mode: 'amplify-gen3',

  async getCurrentSession(): Promise<AuthSession | null> {
    const client = getAmplifyClient();
    let result: Awaited<ReturnType<typeof client.auth.getSession>>;
    try {
      result = await client.auth.getSession();
    } catch (error) {
      throw mapAuthError(error, 'Unable to check your current session.');
    }

    if (result.error) {
      throw mapAuthError(result.error, 'Unable to check your current session.');
    }

    return extractSession(result.data?.session);
  },

  async signIn(credentials: AuthCredentials): Promise<AuthSession> {
    const email = credentials.email.trim().toLowerCase();
    const password = credentials.password;

    if (email.length === 0 || password.length === 0) {
      throw new Error('Email and password are required.');
    }

    const client = getAmplifyClient();
    let result: Awaited<ReturnType<typeof client.auth.signIn.email>>;
    try {
      result = await client.auth.signIn.email({ email, password });
    } catch (error) {
      throw mapAuthError(error, 'Sign-in failed.');
    }

    if (result.error) {
      throw mapAuthError(result.error, 'Sign-in failed.');
    }

    const session = await amplifyAuthService.getCurrentSession();
    if (!session) {
      throw new Error('Sign-in completed, but no active session was returned. Please try again.');
    }

    return session;
  },

  async signUp(credentials: SignUpCredentials): Promise<SignUpResult> {
    const email = credentials.email.trim().toLowerCase();
    const password = credentials.password;
    const trimmedName = credentials.name?.trim();

    if (email.length === 0) {
      throw new Error('A valid email address is required.');
    }
    if (password.length < 8 || password.length > 128) {
      throw new Error('Password must be between 8 and 128 characters.');
    }

    const client = getAmplifyClient();
    let result: Awaited<ReturnType<typeof client.auth.signUp.email>>;
    try {
      result = await client.auth.signUp.email({
        email,
        password,
        ...(trimmedName ? { name: trimmedName } : {}),
      });
    } catch (error) {
      throw mapAuthError(error, 'Account registration failed.');
    }

    if (result.error) {
      throw mapAuthError(result.error, 'Account registration failed.');
    }

    const session = await amplifyAuthService.getCurrentSession();
    if (!session) {
      return {
        session: null,
        requiresSignInOrVerification: true,
        message:
          'Account created. Check the local Mailpit inbox if email verification is enabled, ' +
          'then sign in with your email and password.',
      };
    }

    return {
      session,
      requiresSignInOrVerification: false,
    };
  },

  async signOut(): Promise<void> {
    const client = getAmplifyClient();
    let result: Awaited<ReturnType<typeof client.auth.signOut>>;
    try {
      result = await client.auth.signOut();
    } catch (error) {
      throw mapAuthError(error, 'Sign-out failed.');
    }

    if (result.error) {
      throw mapAuthError(result.error, 'Sign-out failed.');
    }
  },
};

/**
 * Explicit unconnected preview stub: returns a clearly flagged preview identity for UI
 * exploration, and rejects real authentication mutations instead of fabricating success.
 */
export const localPreviewAuthService: AuthService = {
  mode: 'local-preview',

  async getCurrentSession(): Promise<AuthSession> {
    return {
      userId: LOCAL_PREVIEW_USER_ID,
      email: LOCAL_PREVIEW_USER_ID,
      isLocalPreview: true,
    };
  },

  async signIn(): Promise<AuthSession> {
    throw new BackendNotConfiguredError('Email/password sign-in');
  },

  async signUp(): Promise<SignUpResult> {
    throw new BackendNotConfiguredError('Account registration');
  },

  async signOut(): Promise<void> {
    throw new BackendNotConfiguredError('Sign-out');
  },
};
