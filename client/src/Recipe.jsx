import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from './api.js';

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export default function Recipe() {
  const { id } = useParams();
  const [recipe, setRecipe] = useState(null);
  const [error, setError] = useState('');
  const audio = useRef(null);
  const stopAt = useRef(null);

  // Check every 3 seconds while the speech is being transcribed
  useEffect(() => {
    let stopped = false;
    let timer;
    async function load() {
      try {
        const { recipe } = await api(`/recipes/${id}`);
        if (stopped) return;
        setRecipe(recipe);
        if (recipe.status === 'transcribing') timer = setTimeout(load, 3000);
      } catch (err) {
        if (!stopped) setError(err.message);
      }
    }
    load();
    return () => { stopped = true; clearTimeout(timer); };
  }, [id]);

  function play(segment) {
    stopAt.current = segment.end;
    audio.current.currentTime = segment.start;
    audio.current.play();
  }

  if (error) return <main><p className="error" role="alert">{error}</p></main>;
  if (!recipe) return <main><p>Loading…</p></main>;

  return (
    <main>
      <h1>Recipe</h1>
      {recipe.status === 'transcribing' && <p className="status" role="status">Listening to the recording… this takes about a minute.</p>}
      {recipe.status === 'failed' && <p className="error" role="alert">{recipe.error}</p>}
      {recipe.status === 'transcribed' && (
        <div className="stack">
          <audio ref={audio} controls src={recipe.audioUrl}
            onPause={() => { stopAt.current = null; }}
            onTimeUpdate={(e) => {
              if (stopAt.current && e.target.currentTime >= stopAt.current) e.target.pause();
            }} />
          <ol className="segments">
            {recipe.segments.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => play(s)} aria-label={`Play from ${clock(s.start)}`}>▶ {clock(s.start)}</button>
                <span lang={recipe.language.slice(0, 2)}>{s.text}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </main>
  );
}
