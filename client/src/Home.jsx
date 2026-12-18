import { Link } from 'react-router-dom';

export default function Home({ user }) {
  return (
    <main>
      <h1>Aaji’s Kitchen</h1>
      <p>Record a family recipe in Marathi or Hindi and get steps anyone can cook from.</p>
      {user ? (
        <p className="status">Welcome, {user.name}. <Link to="/new">Add a new recipe</Link></p>
      ) : (
        <p><Link to="/signup">Create an account</Link> to save your family’s recipes.</p>
      )}
    </main>
  );
}
