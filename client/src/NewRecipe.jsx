import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

const MAX_SECONDS = 300;

export default function NewRecipe() {
  const [language, setLanguage] = useState('mr-IN');
  const [audio, setAudio] = useState(null); // { blob, name, preview }
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(null);
  const recorder = useRef(null);

  // Turn the microphone off if the user leaves the page
  useEffect(() => () => {
    const r = recorder.current;
    if (r && r.state !== 'inactive') r.stop();
  }, []);

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    if (recording && seconds >= MAX_SECONDS) stop();
  }, [recording, seconds]);

  function choose(blob, name) {
    setAudio(blob ? { blob, name, preview: URL.createObjectURL(blob) } : null);
    setSaved(null);
    setError('');
  }

  async function start() {
    choose(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      const chunks = [];
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        choose(new Blob(chunks, { type: r.mimeType }), 'recording');
        setRecording(false);
      };
      recorder.current = r;
      r.start();
      setSeconds(0);
      setRecording(true);
    } catch {
      setError('Could not use the microphone. Allow access, or upload a file instead.');
    }
  }

  function stop() {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }

  async function send() {
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('language', language);
      form.append('audio', audio.blob, audio.name);
      setSaved(await api('/audio', form));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <main>
      <h1>New recipe</h1>
      <div className="stack">
        <label>Language
          <select value={language} onChange={(e) => setLanguage(e.target.value)} disabled={busy}>
            <option value="mr-IN">Marathi</option>
            <option value="hi-IN">Hindi</option>
          </select>
        </label>
        <button type="button" onClick={recording ? stop : start} disabled={busy}>
          {recording ? `Stop recording (${clock})` : 'Record'}
        </button>
        <label>Or upload a file
          <input type="file" accept="audio/*,.m4a,.aac,.amr" disabled={busy || recording}
            onChange={(e) => choose(e.target.files[0], e.target.files[0]?.name)} />
        </label>
        {audio && <audio controls src={audio.preview} />}
        {audio && !saved && (
          <button type="button" onClick={send} disabled={busy}>{busy ? 'Uploading…' : 'Upload audio'}</button>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {saved && (
          <>
            <p className="status" role="status">Saved ({saved.seconds} seconds). This is the stored copy:</p>
            <audio controls src={saved.url} />
          </>
        )}
      </div>
    </main>
  );
}
