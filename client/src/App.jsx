import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { api } from './api.js';
import Home from './Home.jsx';
import AuthPage from './AuthPage.jsx';
import NewRecipe from './NewRecipe.jsx';
import Recipe from './Recipe.jsx';

export default function App() {
  const [user, setUser] = useState(undefined); // undefined means still checking
  const [error, setError] = useState('');

  useEffect(() => {
    api('/auth/me').then((d) => setUser(d.user)).catch(() => setUser(null));
  }, []);

  async function logout() {
    try {
      await api('/auth/logout', {});
      setUser(null);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }

  if (user === undefined) return <main><p>Loading…</p></main>;

  return (
    <>
      <nav>
        <Link to="/">Aaji’s Kitchen</Link>
        {user ? (
          <button type="button" onClick={logout}>Log out</button>
        ) : (
          <span><Link to="/login">Log in</Link> <Link to="/signup">Sign up</Link></span>
        )}
      </nav>
      {error && <p className="error" role="alert">{error}</p>}
      <Routes>
        <Route path="/" element={<Home user={user} />} />
        <Route path="/recipes/:id" element={user ? <Recipe /> : <Navigate to="/login" />} />
        <Route path="/new" element={user ? <NewRecipe /> : <Navigate to="/login" />} />
        <Route path="/login" element={user ? <Navigate to="/" /> : <AuthPage key="login" mode="login" onDone={setUser} />} />
        <Route path="/signup" element={user ? <Navigate to="/" /> : <AuthPage key="signup" mode="signup" onDone={setUser} />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </>
  );
}
