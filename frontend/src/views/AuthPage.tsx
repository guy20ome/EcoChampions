import { useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { api } from '../api/client';

type Mode = 'login' | 'register' | 'forgot' | 'reset';

export function AuthPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setMessage(null);
  };

  const submitLoginRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register(email, username, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const submitForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await api.post<{ ok: boolean; reset_token?: string }>('/auth/forgot-password', { email });
      // Dev/no-mailer mode: the API returns the raw token. In production
      // this would be emailed and this branch would not trigger.
      if (res.reset_token) {
        setResetToken(res.reset_token);
        setMessage('Reset token issued. Enter it below with your new password.');
      } else {
        setMessage('If an account exists for that email, a reset link has been sent.');
      }
      setMode('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not request a password reset');
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    setBusy(true);
    try {
      await api.post('/auth/reset-password', { token: resetToken.trim(), new_password: newPassword });
      setPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setResetToken('');
      setMode('login');
      setMessage('Password reset successful. You can now sign in with your new password.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed');
    } finally {
      setBusy(false);
    }
  };

  const linkStyle = { background: 'none', border: 'none', color: 'blue', cursor: 'pointer' } as const;

  return (
    <div style={{ maxWidth: 360, margin: '4rem auto' }}>
      <h1>Ecology Champions</h1>

      {mode === 'login' || mode === 'register' ? (
        <>
          <h2>{mode === 'login' ? 'Sign in' : 'Create account'}</h2>
          <form onSubmit={submitLoginRegister}>
            <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required style={{ width: '100%' }} /></label>
            {mode === 'register' && (
              <label>Username<input value={username} onChange={(e) => setUsername(e.target.value)} required style={{ width: '100%' }} /></label>
            )}
            <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === 'register' ? 8 : 1} style={{ width: '100%' }} /></label>
            {error && <p style={{ color: 'crimson' }}>{error}</p>}
            {message && <p style={{ color: 'green' }}>{message}</p>}
            <button type="submit" disabled={busy} style={{ marginTop: 12 }}>{busy ? '…' : 'Submit'}</button>
          </form>
          <p>
            {mode === 'login' ? 'No account yet? ' : 'Already have an account? '}
            <button type="button" onClick={() => switchMode(mode === 'login' ? 'register' : 'login')} style={linkStyle}>
              {mode === 'login' ? 'Register' : 'Sign in'}
            </button>
          </p>
          {mode === 'login' && (
            <p>
              <button type="button" onClick={() => switchMode('forgot')} style={linkStyle}>
                Forgot your password?
              </button>
            </p>
          )}
        </>
      ) : mode === 'forgot' ? (
        <>
          <h2>Reset your password</h2>
          <form onSubmit={submitForgot}>
            <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required style={{ width: '100%' }} /></label>
            {error && <p style={{ color: 'crimson' }}>{error}</p>}
            {message && <p style={{ color: 'green' }}>{message}</p>}
            <button type="submit" disabled={busy} style={{ marginTop: 12 }}>{busy ? '…' : 'Send reset token'}</button>
          </form>
          <p>
            <button type="button" onClick={() => switchMode('login')} style={linkStyle}>Back to sign in</button>
          </p>
          <p>
            Already have a reset token?{' '}
            <button type="button" onClick={() => switchMode('reset')} style={linkStyle}>Enter it here</button>
          </p>
        </>
      ) : (
        <>
          <h2>Set a new password</h2>
          <form onSubmit={submitReset}>
            <label>Reset token<input value={resetToken} onChange={(e) => setResetToken(e.target.value)} required style={{ width: '100%' }} /></label>
            <label>New password<input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={8} style={{ width: '100%' }} /></label>
            <label>Confirm new password<input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength={8} style={{ width: '100%' }} /></label>
            {error && <p style={{ color: 'crimson' }}>{error}</p>}
            {message && <p style={{ color: 'green' }}>{message}</p>}
            <button type="submit" disabled={busy} style={{ marginTop: 12 }}>{busy ? '…' : 'Reset password'}</button>
          </form>
          <p>
            <button type="button" onClick={() => switchMode('forgot')} style={linkStyle}>Request a new token</button>
            {' · '}
            <button type="button" onClick={() => switchMode('login')} style={linkStyle}>Back to sign in</button>
          </p>
        </>
      )}
    </div>
  );
}
