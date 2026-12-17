import { useEffect, useState } from 'react';

export default function Home() {
  const [status, setStatus] = useState('Checking the server…');

  useEffect(() => {
    fetch('/api/health')
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then(() => setStatus('Server connected'))
      .catch(() => setStatus('Server not reachable. Start it with npm run dev:server.'));
  }, []);

  return (
    <main>
      <h1>Aaji’s Kitchen</h1>
      <p>Record a family recipe in Marathi or Hindi and get steps anyone can cook from.</p>
      <p className="status" role="status">{status}</p>
    </main>
  );
}
