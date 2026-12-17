import { useState } from 'react';
import { api } from './api.js';

export default function AuthPage({ mode, onDone }) {
  const signup = mode === 'signup';
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = Object.fromEntries(new FormData(event.target));
      const { user } = await api(`/auth/${mode}`, body);
      onDone(user);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>{signup ? 'Sign up' : 'Log in'}</h1>
      <form onSubmit={submit}>
        {signup && (
          <label>Name<input name="name" autoComplete="name" maxLength={60} required /></label>
        )}
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password
          <input name="password" type="password" minLength={signup ? 8 : undefined}
            autoComplete={signup ? 'new-password' : 'current-password'} required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button disabled={busy}>{busy ? 'Please wait…' : signup ? 'Sign up' : 'Log in'}</button>
      </form>
    </main>
  );
}
