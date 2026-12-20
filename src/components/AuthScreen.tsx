import { useRef, useState, type FormEvent } from 'react';
import { Bell, ShieldCheck } from 'lucide-react';
import { amplifyAuthService, type AuthSession } from '../services/authService';
import { AMPLIFY_POLICY } from '../services/backendConfig';

interface AuthScreenProps {
  initialMessage?: string | null;
  onAuthenticated: (session: AuthSession) => void;
}

type AuthTab = 'signin' | 'signup';

export function AuthScreen({ initialMessage = null, onAuthenticated }: AuthScreenProps) {
  const [tab, setTab] = useState<AuthTab>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(initialMessage);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isSubmittingRef = useRef(false);

  const switchTab = (nextTab: AuthTab) => {
    setTab(nextTab);
    setError(null);
    setInfoMessage(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmittingRef.current) {
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (tab === 'signup' && (password.length < 8 || password.length > 128)) {
      setError('Password must be between 8 and 128 characters.');
      return;
    }
    if (tab === 'signin' && password.length === 0) {
      setError('Password is required.');
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setError(null);
    setInfoMessage(null);

    try {
      if (tab === 'signin') {
        const session = await amplifyAuthService.signIn({
          email: trimmedEmail,
          password,
        });
        setPassword('');
        onAuthenticated(session);
        return;
      }

      const result = await amplifyAuthService.signUp({
        email: trimmedEmail,
        password,
        name: name.trim() || undefined,
      });

      setPassword('');

      if (result.session) {
        onAuthenticated(result.session);
        return;
      }

      setTab('signin');
      setInfoMessage(
        result.message ??
          'Account registered. Check local Mailpit if email verification is enabled, then sign in.',
      );
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : 'Authentication failed.');
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="brand-mark" aria-hidden="true">
            <Bell size={22} />
          </div>
          <div>
            <h1 className="brand-title">BriefBeacon</h1>
            <p className="brand-subtitle">Sign in to read and publish campus notices</p>
          </div>
        </div>

        <div className="mode-pill auth-pill">
          <ShieldCheck size={14} aria-hidden="true" />
          Local Amplify Gen 3 · {AMPLIFY_POLICY.plan} (INR {AMPLIFY_POLICY.monthlyPriceInr}/mo)
        </div>

        <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'signin'}
            className={`auth-tab ${tab === 'signin' ? 'active' : ''}`}
            onClick={() => switchTab('signin')}
            disabled={isSubmitting}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'signup'}
            className={`auth-tab ${tab === 'signup' ? 'active' : ''}`}
            onClick={() => switchTab('signup')}
            disabled={isSubmitting}
          >
            Create Account
          </button>
        </div>

        <form className="form-grid" onSubmit={handleSubmit} noValidate>
          {tab === 'signup' && (
            <div className="field">
              <label htmlFor="auth-name">Full name (optional)</label>
              <input
                id="auth-name"
                type="text"
                autoComplete="name"
                placeholder="e.g. Aisha Rao"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={isSubmitting}
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              placeholder="name@campus.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              disabled={isSubmitting}
            />
          </div>

          <div className="field">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              autoComplete={tab === 'signin' ? 'current-password' : 'new-password'}
              placeholder={tab === 'signup' ? '8–128 characters' : 'Enter your password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              disabled={isSubmitting}
            />
          </div>

          {infoMessage && (
            <p className="field-info" role="status">
              {infoMessage}
            </p>
          )}

          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="btn btn-primary auth-submit" disabled={isSubmitting}>
            {isSubmitting
              ? tab === 'signin'
                ? 'Signing in...'
                : 'Creating account...'
              : tab === 'signin'
                ? 'Sign In'
                : 'Create Account'}
          </button>
        </form>

        <p className="auth-footnote">
          Sessions are managed directly by the AWS Amplify Gen 3 backend SDK. Passwords are never
          stored in LocalStorage.
        </p>
      </div>
    </div>
  );
}
