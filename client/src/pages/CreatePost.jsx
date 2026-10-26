import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { Icon } from '../components/Icon.jsx';
import { GhostToggle, AutomodNotice } from '../components/GhostToggle.jsx';

const TYPES = [
  { id: 'text', label: 'Text', icon: 'text' },
  { id: 'image', label: 'Images', icon: 'image' },
  { id: 'poll', label: 'Poll', icon: 'poll' },
  { id: 'link', label: 'Link', icon: 'link' },
];

const DURATIONS = [
  { h: 6, label: '6 hours' },
  { h: 24, label: '1 day' },
  { h: 72, label: '3 days' },
  { h: 168, label: '1 week' },
];

export default function CreatePost() {
  const { me, meta } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const fileInput = useRef(null);

  const initialSpace = meta.spaces.some((s) => s.slug === params.get('space')) ? params.get('space') : '';
  const [space, setSpace] = useState(initialSpace);
  const [type, setType] = useState(TYPES.some((t) => t.id === params.get('type')) ? params.get('type') : 'text');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [images, setImages] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [options, setOptions] = useState(['', '']);
  const [duration, setDuration] = useState(24);
  const [link, setLink] = useState('');
  const [ghost, setGhost] = useState(false);
  const [ghostTouched, setGhostTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const spaceInfo = meta.spaces.find((s) => s.slug === space);

  // Confessions default to ghost mode, unless the writer already chose for themselves.
  useEffect(() => {
    if (!ghostTouched) setGhost(!!spaceInfo?.ghostDefault);
  }, [spaceInfo, ghostTouched]);

  async function addImages(fileList) {
    const files = [...fileList].slice(0, 4 - images.length);
    if (!files.length) return;
    const form = new FormData();
    files.forEach((f) => form.append('images', f));
    setUploading(true);
    setError(null);
    try {
      const { urls } = await api('/uploads', { method: 'POST', form });
      setImages((prev) => [...prev, ...urls].slice(0, 4));
    } catch (e) {
      setError(e);
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  const cleanOptions = options.map((o) => o.trim()).filter(Boolean);
  const ready =
    space &&
    title.trim().length >= 3 &&
    (type !== 'image' || images.length > 0) &&
    (type !== 'poll' || cleanOptions.length >= 2) &&
    (type !== 'link' || link.trim());

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload = { space, type, title, body, isGhost: ghost };
      if (type === 'image') payload.imageUrls = images;
      if (type === 'poll') payload.poll = { options: cleanOptions, durationHours: duration };
      if (type === 'link') payload.link = link.trim();
      const { post } = await api('/posts', { method: 'POST', body: payload });
      navigate(`/p/${post.id}`, { replace: true });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <form className={`create card ${ghost ? 'is-ghost' : ''}`} onSubmit={submit}>
      <h1>Create a post</h1>

      <label className="field">
        <span>Flair</span>
        <select value={space} onChange={(e) => setSpace(e.target.value)} required>
          <option value="">Choose a flair</option>
          {meta.spaces.map((s) => (
            <option key={s.slug} value={s.slug}>{s.icon} {s.name}</option>
          ))}
        </select>
      </label>
      {spaceInfo?.allowContact && (
        <p className="hint">Put the price in the title. You can include your own phone number here, but not in ghost mode.</p>
      )}

      <div className="type-tabs" role="tablist" aria-label="Post type">
        {TYPES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={type === t.id}
            className={type === t.id ? 'is-active' : ''}
            onClick={() => setType(t.id)}
          >
            <Icon name={t.icon} size={18} /> {t.label}
          </button>
        ))}
      </div>

      <label className="field">
        <span className="field-row">Title <span className="muted">{title.length}/200</span></span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required placeholder="What’s it about?" />
      </label>

      {type === 'image' && (
        <div className="field">
          <span>Images (up to 4, location data is removed automatically)</span>
          {me.role === 'user' && (
            <p className="hint">New accounts: your first 2 photo posts are checked by a moderator before everyone can see them. After that, they go live straight away.</p>
          )}
          <div className="image-picker">
            {images.map((src) => (
              <div key={src} className="thumb">
                <img src={src} alt="" />
                <button type="button" className="icon-btn" aria-label="Remove image" onClick={() => setImages((list) => list.filter((x) => x !== src))}>
                  <Icon name="close" size={16} />
                </button>
              </div>
            ))}
            {images.length < 4 && (
              <label className="thumb thumb-add">
                <input ref={fileInput} type="file" accept="image/*" multiple className="sr-only" onChange={(e) => addImages(e.target.files)} />
                {uploading ? 'Uploading…' : '+ Add'}
              </label>
            )}
          </div>
        </div>
      )}

      {type === 'poll' && (
        <fieldset className="field poll-editor">
          <legend>Options</legend>
          {options.map((o, i) => (
            <div key={i} className="poll-option-row">
              <input
                value={o}
                maxLength={80}
                placeholder={`Option ${i + 1}`}
                aria-label={`Option ${i + 1}`}
                onChange={(e) => setOptions((list) => list.map((x, j) => (j === i ? e.target.value : x)))}
              />
              {options.length > 2 && (
                <button type="button" className="icon-btn" aria-label={`Remove option ${i + 1}`} onClick={() => setOptions((list) => list.filter((_, j) => j !== i))}>
                  <Icon name="close" size={16} />
                </button>
              )}
            </div>
          ))}
          {options.length < 6 && (
            <button type="button" className="link-btn" onClick={() => setOptions((list) => [...list, ''])}>Add an option</button>
          )}
          <label className="field">
            <span>Poll runs for</span>
            <select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
              {DURATIONS.map((d) => <option key={d.h} value={d.h}>{d.label}</option>)}
            </select>
          </label>
        </fieldset>
      )}

      {type === 'link' && (
        <label className="field">
          <span>Link</span>
          <input type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" required />
        </label>
      )}

      <label className="field">
        <span>{type === 'text' ? 'Body (optional)' : 'Add some context (optional)'}</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={type === 'text' ? 8 : 4} maxLength={10000} />
      </label>

      <GhostToggle
        on={ghost}
        onChange={(v) => {
          setGhost(v);
          setGhostTouched(true);
        }}
      />
      {ghost && (
        <p className="hint">
          Ghost posts hide your handle, but they’re still tied to your account — the rules and bans apply the same, and an admin can reveal the author for serious violations (every reveal is logged).
          {me.role === 'admin' ? 'No daily limit for admins.' : `You get ${meta.ghostPostsPerDay} a day.`} They don’t earn karma.
        </p>
      )}

      <AutomodNotice error={error} />

      <div className="row-end">
        <button type="button" className="btn btn-quiet" onClick={() => navigate(-1)}>Cancel</button>
        <button className="btn btn-primary btn-lg" disabled={!ready || busy || uploading}>
          {busy ? 'Posting…' : ghost ? 'Post anonymously' : 'Post'}
        </button>
      </div>
    </form>
  );
}
