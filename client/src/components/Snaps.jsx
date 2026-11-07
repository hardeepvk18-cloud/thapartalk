import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useSession, useAskToLogin } from '../session.jsx';
import { timeAgo } from '../util.js';
import { Avatar } from './Avatar.jsx';
import { Dialog } from './Dialog.jsx';
import { Icon } from './Icon.jsx';
import { useToast } from './Toast.jsx';

const SNAP_MS = 5000;
const REACTIONS = [
  ['fire', '🔥'],
  ['laugh', '😂'],
  ['heart', '❤️'],
];

export function useSnaps() {
  const [data, setData] = useState(null);
  const load = useCallback(() => api('/snaps').then(setData).catch(() => setData({ snaps: [], highlights: [], left: 0, hours: 24 })), []);
  useEffect(() => {
    load();
  }, [load]);
  return [data, setData, load];
}

/** "24 hours" or "3 days", from the server's setting. */
export function lifeText(hours = 24) {
  return hours % 24 === 0 && hours > 24 ? `${hours / 24} days` : `${hours} hours`;
}

function timeLeftShort(date) {
  const h = Math.max(0, Math.round((new Date(date) - Date.now()) / 36e5));
  if (h >= 48) return `${Math.round(h / 24)}d left`;
  return h >= 1 ? `${h}h left` : 'ending soon';
}

/** One portrait tile: the photo, the poster, and a ring when you haven't seen it yet. */
// Text-snap backgrounds; the server stores only the index.
export const SNAP_BGS = [
  'linear-gradient(135deg, #e8590c, #ff922b)',
  'linear-gradient(135deg, #7048e8, #f06595)',
  'linear-gradient(135deg, #1098ad, #66d9e8)',
  'linear-gradient(135deg, #f03e3e, #ff8787)',
  'linear-gradient(135deg, #2b8a3e, #51cf66)',
  'linear-gradient(135deg, #1c1c22, #495057)',
];
const snapBg = (i) => SNAP_BGS[i] || SNAP_BGS[0];

function SnapTile({ snap, onOpen, big = false }) {
  return (
    <button type="button" className={`snap-tile ${big ? 'is-big' : ''} ${!snap.seen && !snap.mine ? 'is-new' : ''}`} onClick={onOpen}>
      {snap.imageUrl ? (
        <img src={snap.imageUrl} alt={snap.caption || `Snap from ${snap.author.handle}`} loading="lazy" />
      ) : (
        <span className="snap-tile-textbg" style={{ background: snapBg(snap.bg) }}>{snap.text}</span>
      )}
      <span className="snap-tile-shade" aria-hidden="true" />
      <span className="snap-tile-who">
        <Avatar seed={snap.author.avatarSeed} size={20} />
        <span>{snap.mine ? 'You' : snap.author.handle}</span>
      </span>
      {snap.highlighted && <span className="snap-tile-star" title="Highlight">⭐</span>}
      {big && <span className="snap-tile-left">{timeLeftShort(snap.expiresAt)}</span>}
      {big && snap.caption && <span className="snap-tile-cap">{snap.caption}</span>}
    </button>
  );
}

function AddTile({ onClick, big = false }) {
  return (
    <button type="button" className={`snap-tile snap-tile-add ${big ? 'is-big' : ''}`} onClick={onClick}>
      <span className="snap-add-plus" aria-hidden="true"><Icon name="plus" size={26} /></span>
      <span>Add snap</span>
    </button>
  );
}

/** Home-feed section: today's snaps as tiles, newest first, plus a tile to add yours. */
export function SnapStrip() {
  const { me } = useSession();
  const askToLogin = useAskToLogin();
  const [data, setData, load] = useSnaps();
  const [viewing, setViewing] = useState(null); // { list, start }
  const [adding, setAdding] = useState(false);
  const startAdd = () => (me ? setAdding(true) : askToLogin());

  // Guests see the strip too (so the feed feels alive); adding a snap prompts login.
  if (!data) return null;
  const { snaps, highlights = [], hours } = data;
  const unseen = snaps.filter((s) => !s.seen && !s.mine).length;
  const liveIds = new Set(snaps.map((s) => s.id));
  const extra = highlights.filter((s) => !liveIds.has(s.id));
  const newestFirst = [...snaps].reverse();
  const open = (list, id) => (me ? setViewing({ list, start: list.findIndex((x) => x.id === id) }) : askToLogin());

  return (
    <section className="snap-section" aria-labelledby="snap-title">
      <header className="snap-section-head">
        <h2 id="snap-title"><span aria-hidden="true">📸</span> Campus Snaps</h2>
        <span className="snap-live"><span className="snap-live-dot" aria-hidden="true" /> Live</span>
        <span className="grow" />
        <Link to="/snaps" className="snap-seeall">See all{snaps.length ? ` ${snaps.length}` : ''}</Link>
      </header>
      {snaps.length === 0 && extra.length === 0 ? (
        <button type="button" className="snap-empty-row" onClick={startAdd}>
          <span className="grow">Be the first to post what’s happening on campus — gone in {lifeText(hours)}.</span>
          <span className="snap-empty-add"><Icon name="plus" size={16} /> Add</span>
        </button>
      ) : (
        <>
          <p className="snap-section-sub">
            {unseen
              ? `${unseen} new from campus. Gone in ${lifeText(hours)}.`
              : `You’re all caught up. Snaps stay up for ${lifeText(hours)}.`}
          </p>
          <div className="snap-tiles">
            <AddTile onClick={startAdd} />
            {newestFirst.slice(0, 12).map((s) => (
              <SnapTile key={s.id} snap={s} onOpen={() => open(snaps, s.id)} />
            ))}
            {extra.slice(0, 6).map((s) => (
              <SnapTile key={s.id} snap={s} onOpen={() => open(extra, s.id)} />
            ))}
          </div>
        </>
      )}

      {viewing && (
        <SnapViewer
          snaps={viewing.list}
          start={viewing.start}
          canHighlight={data.canHighlight}
          onChange={(next) => setViewing((v) => ({ ...v, list: next }))}
          onClose={() => {
            setViewing(null);
            load();
          }}
        />
      )}
      {adding && (
        <SnapComposer
          left={data.left}
          hours={hours}
          onClose={() => setAdding(false)}
          onPosted={() => {
            setAdding(false);
            load();
          }}
        />
      )}
    </section>
  );
}

/** /snaps: everything live on campus right now, plus Highlights. */
export function SnapsPage() {
  const { me } = useSession();
  const askToLogin = useAskToLogin();
  const [data, setData, load] = useSnaps();
  const [viewing, setViewing] = useState(null); // { list, start }
  const [adding, setAdding] = useState(false);
  const startAdd = () => (me ? setAdding(true) : askToLogin());
  if (!data) return <p className="empty" role="status">Loading…</p>;
  const { snaps, highlights = [], hours } = data;
  const newestFirst = [...snaps].reverse();
  const unseenStart = snaps.findIndex((s) => !s.seen && !s.mine);
  const open = (list, id) => (me ? setViewing({ list, start: list.findIndex((x) => x.id === id) }) : askToLogin());

  return (
    <div className="page snaps-page">
      <header className="snaps-hero">
        <div className="grow">
          <h1><span aria-hidden="true">📸</span> Campus Snaps <span className="snap-live"><span className="snap-live-dot" aria-hidden="true" /> Live</span></h1>
          <p>What’s happening on campus right now: library at 2 am, the canteen line, fest prep. Every snap disappears after {lifeText(hours)}.</p>
        </div>
        <div className="snaps-hero-actions">
          <button type="button" className="btn btn-snap" onClick={startAdd}><Icon name="plus" size={18} /> Add snap</button>
          {snaps.length > 0 && (
            <button type="button" className="btn btn-quiet snaps-play" onClick={() => (me ? setViewing({ list: snaps, start: unseenStart >= 0 ? unseenStart : 0 }) : askToLogin())}>
              ▶ {unseenStart >= 0 ? 'Watch new' : 'Watch all'}
            </button>
          )}
        </div>
      </header>

      {highlights.length > 0 && (
        <section className="snaps-highlights" aria-labelledby="hl-title">
          <h2 id="hl-title">⭐ Best of this month</h2>
          <div className="snap-tiles">
            {highlights.map((s) => <SnapTile key={s.id} snap={s} onOpen={() => open(highlights, s.id)} />)}
          </div>
        </section>
      )}

      <h2 className="snaps-now">Right now</h2>
      {snaps.length === 0 ? (
        <div className="empty">
          <h2>Nothing live right now</h2>
          <p className="muted">Post the first snap. It stays up for {lifeText(hours)}.</p>
        </div>
      ) : (
        <div className="snaps-grid">
          <AddTile big onClick={startAdd} />
          {newestFirst.map((s) => (
            <SnapTile key={s.id} big snap={s} onOpen={() => open(snaps, s.id)} />
          ))}
        </div>
      )}

      <div className="snap-disclaimer">
        <strong>Read before you post a snap.</strong> Unlike posts, snaps are <em>not anonymous</em> — they go up under your
        handle. Only post photos where everyone in them is okay with it: anyone in a snap can take it down
        instantly by tapping “I’m in this photo.” Location data is stripped automatically, and every snap disappears on its
        own after {lifeText(hours)}. No nudity, no targeting or embarrassing anyone, no screenshots of private chats.
      </div>

      {viewing && (
        <SnapViewer
          snaps={viewing.list}
          start={viewing.start}
          canHighlight={data.canHighlight}
          onChange={(next) => setViewing((v) => ({ ...v, list: next }))}
          onClose={() => {
            setViewing(null);
            load();
          }}
        />
      )}
      {adding && (
        <SnapComposer
          left={data.left}
          hours={hours}
          onClose={() => setAdding(false)}
          onPosted={() => {
            setAdding(false);
            load();
          }}
        />
      )}
    </div>
  );
}

function SnapComposer({ left, hours, onClose, onPosted }) {
  const { me } = useSession();
  const toast = useToast();
  const [mode, setMode] = useState('photo'); // 'photo' | 'text'
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [caption, setCaption] = useState('');
  const [text, setText] = useState('');
  const [bg, setBg] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!file) return undefined;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function post() {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'photo') {
        const form = new FormData();
        form.append('image', file);
        form.append('caption', caption.trim());
        await api('/snaps', { method: 'POST', form });
      } else {
        await api('/snaps', { method: 'POST', body: { text: text.trim(), bg } });
      }
      toast(`Snap posted. It disappears in ${lifeText(hours)}.`);
      onPosted();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const ready = mode === 'photo' ? !!file : text.trim().length > 0;

  return (
    <Dialog title="Post a snap" onClose={onClose}>
      <div className="stack snap-composer">
        {left <= 0 ? (
          <p className="form-error">You’ve posted 10 snaps today. Try again tomorrow.</p>
        ) : (
          <>
            <div className="snap-mode" role="tablist" aria-label="Snap type">
              <button type="button" role="tab" aria-selected={mode === 'photo'} className={mode === 'photo' ? 'is-active' : ''} onClick={() => setMode('photo')}>
                <Icon name="camera" size={16} /> Photo
              </button>
              <button type="button" role="tab" aria-selected={mode === 'text'} className={mode === 'text' ? 'is-active' : ''} onClick={() => setMode('text')}>
                <Icon name="text" size={16} /> Text
              </button>
            </div>

            {mode === 'photo' ? (
              <>
                <label className={`snap-pick ${preview ? 'has-photo' : ''}`}>
                  {preview ? <img src={preview} alt="Your snap" /> : (
                    <span className="snap-pick-empty">
                      <Icon name="image" size={32} />
                      <span>Take or choose a photo</span>
                    </span>
                  )}
                  <input type="file" accept="image/*" onChange={(e) => e.target.files[0] && setFile(e.target.files[0])} className="sr-only" />
                </label>
                <label className="field">
                  <span className="field-row">Caption (optional) <span className="muted">{caption.length}/120</span></span>
                  <input value={caption} maxLength={120} onChange={(e) => setCaption(e.target.value)} placeholder="Library at 2 am, still full" />
                </label>
              </>
            ) : (
              <>
                <div className="snap-text-preview" style={{ background: snapBg(bg) }}>
                  <textarea
                    value={text}
                    maxLength={180}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="What's happening on campus right now?"
                    rows={3}
                    aria-label="Snap text"
                  />
                </div>
                <div className="snap-bg-row" role="radiogroup" aria-label="Background colour">
                  {SNAP_BGS.map((g, i) => (
                    <button
                      key={i}
                      type="button"
                      className={`snap-bg-dot ${bg === i ? 'is-on' : ''}`}
                      style={{ background: g }}
                      aria-label={`Background ${i + 1}`}
                      aria-pressed={bg === i}
                      onClick={() => setBg(i)}
                    />
                  ))}
                  <span className="muted snap-bg-count">{text.length}/180</span>
                </div>
              </>
            )}

            <p className="hint">
              Posted as <strong>{me.handle}</strong>, never anonymous. Gone after {lifeText(hours)}.
              {mode === 'photo' && ' Only post people who are okay with it — anyone in the photo can take it down.'}
            </p>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="row-end">
              <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
              <button type="button" className="btn btn-primary" disabled={!ready || busy} onClick={post}>{busy ? 'Posting…' : 'Post snap'}</button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}

function SnapViewer({ snaps, start = null, canHighlight = false, onChange, onClose }) {
  const { me } = useSession();
  const askToLogin = useAskToLogin();
  const toast = useToast();
  const first = start ?? Math.max(0, snaps.findIndex((s) => !s.seen && !s.mine));
  const [index, setIndex] = useState(Math.min(first, snaps.length - 1));
  const [paused, setPaused] = useState(false);
  const [menu, setMenu] = useState(false);
  const [progress, setProgress] = useState(0);
  const elapsed = useRef(0);
  const snap = snaps[index];

  const next = useCallback(() => {
    elapsed.current = 0;
    setProgress(0);
    setMenu(false);
    setIndex((i) => {
      if (i + 1 >= snaps.length) {
        onClose();
        return i;
      }
      return i + 1;
    });
  }, [snaps.length, onClose]);

  const prev = () => {
    elapsed.current = 0;
    setProgress(0);
    setMenu(false);
    setIndex((i) => Math.max(0, i - 1));
  };

  // Mark as seen once it's on screen.
  useEffect(() => {
    if (!snap || snap.seen || snap.mine) return;
    api(`/snaps/${snap.id}/view`, { method: 'POST' }).catch(() => {});
    onChange(snaps.map((s) => (s.id === snap.id ? { ...s, seen: true } : s)));
  }, [snap?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Timer: 5 seconds a snap, paused while holding or while the menu is open.
  useEffect(() => {
    if (paused || menu) return undefined;
    let last = performance.now();
    let raf;
    const tick = (t) => {
      elapsed.current += t - last;
      last = t;
      setProgress(Math.min(1, elapsed.current / SNAP_MS));
      if (elapsed.current >= SNAP_MS) next();
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, menu, index, next]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') prev();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [next, onClose]);

  if (!snap) return null;

  const replace = (updated) => onChange(snaps.map((s) => (s.id === updated.id ? { ...s, ...updated } : s)));
  const drop = (id) => {
    const rest = snaps.filter((s) => s.id !== id);
    onChange(rest);
    if (!rest.length) onClose();
    else setIndex((i) => Math.min(i, rest.length - 1));
    setMenu(false);
  };

  async function react(key) {
    if (!me) return askToLogin();
    try {
      const r = await api(`/snaps/${snap.id}/react`, { method: 'POST', body: { reaction: snap.myReaction === key ? null : key } });
      replace({ ...r.snap, seen: true });
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function report(reason) {
    try {
      await api(`/snaps/${snap.id}/report`, { method: 'POST', body: { reason } });
      toast(reason === 'in-photo' ? 'Taken down. A mod will check it.' : 'Thanks, reported.');
      drop(snap.id);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function highlight() {
    try {
      const r = await api(`/snaps/${snap.id}/highlight`, { method: 'POST', body: { on: !snap.highlighted } });
      replace({ id: snap.id, highlighted: r.highlighted, expiresAt: r.expiresAt });
      toast(r.highlighted ? 'Added to Highlights for 30 days' : 'Removed from Highlights');
      setMenu(false);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function remove() {
    if (!window.confirm('Delete this snap?')) return;
    try {
      await api(`/snaps/${snap.id}`, { method: 'DELETE' });
      toast('Snap deleted');
      drop(snap.id);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  const isMod = me && ['mod', 'admin'].includes(me.role);

  return createPortal(
    <div className="snap-viewer" role="dialog" aria-modal="true" aria-label="Campus snaps">
      <div className="snap-frame">
        <div className="snap-bars" aria-hidden="true">
          {snaps.map((s, i) => (
            <span key={s.id}><span style={{ width: `${i < index ? 100 : i === index ? progress * 100 : 0}%` }} /></span>
          ))}
        </div>

        <header className="snap-head">
          <Avatar seed={snap.author.avatarSeed} size={32} />
          <strong>{snap.author.handle}</strong>
          <span className="snap-time">{timeAgo(snap.createdAt)}{snap.highlighted ? ' · ⭐ Highlight' : ''}</span>
          <span className="grow" />
          <button type="button" className="snap-icon" aria-label="More" onClick={() => setMenu((m) => !m)}><Icon name="more" /></button>
          <button type="button" className="snap-icon" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </header>

        {snap.imageUrl ? (
          <img className="snap-img" src={snap.imageUrl} alt={snap.caption || `Snap from ${snap.author.handle}`} draggable="false" />
        ) : (
          <div className="snap-img snap-img-text" style={{ background: snapBg(snap.bg) }}><p>{snap.text}</p></div>
        )}

        {/* Tap left third to go back, anywhere else to go forward; hold to pause. */}
        <div
          className="snap-tap"
          onPointerDown={() => setPaused(true)}
          onPointerUp={(e) => {
            setPaused(false);
            const { left, width } = e.currentTarget.getBoundingClientRect();
            if (e.clientX - left < width / 3) prev();
            else next();
          }}
          onPointerLeave={() => setPaused(false)}
        />

        {snap.caption && <p className="snap-caption">{snap.caption}</p>}

        <footer className="snap-foot">
          {snap.mine ? (
            <span className="snap-views"><Icon name="user" size={16} /> {snap.views ?? 0} {snap.views === 1 ? 'view' : 'views'}</span>
          ) : null}
          <span className="grow" />
          {REACTIONS.map(([key, emoji]) => (
            <button key={key} type="button" className={`snap-react ${snap.myReaction === key ? 'is-on' : ''}`} onClick={() => react(key)} aria-pressed={snap.myReaction === key} disabled={snap.mine}>
              <span aria-hidden="true">{emoji}</span> {snap.reactions[key] || ''}
            </button>
          ))}
        </footer>

        {menu && (
          <div className="snap-menu" role="menu">
            {!snap.mine && <button type="button" role="menuitem" onClick={() => report('in-photo')}>I’m in this photo, take it down</button>}
            {!snap.mine && <button type="button" role="menuitem" onClick={() => report('other')}>Report</button>}
            {canHighlight && <button type="button" role="menuitem" onClick={highlight}>{snap.highlighted ? '⭐ Remove from Highlights' : '⭐ Add to Highlights (30 days)'}</button>}
            {(snap.mine || isMod) && <button type="button" role="menuitem" className="is-danger" onClick={remove}>Delete</button>}
            <button type="button" role="menuitem" onClick={() => setMenu(false)}>Cancel</button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** Mod queue section: snaps that were taken down or reported. */
export function SnapModQueue() {
  const toast = useToast();
  const [snaps, setSnaps] = useState(null);
  const load = () => api('/snaps/mod/queue').then((r) => setSnaps(r.snaps)).catch(() => setSnaps([]));
  useEffect(() => {
    load();
  }, []);
  if (!snaps || !snaps.length) return null;

  async function act(id, action) {
    try {
      await api(`/snaps/${id}/mod`, { method: 'POST', body: { action } });
      toast(action === 'remove' ? 'Removed' : 'Restored');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  return (
    <section className="snap-modq">
      <h2 className="panel-title">Snaps to review</h2>
      <ul>
        {snaps.map((s) => (
          <li key={s.id} className="card">
            {s.imageUrl ? (
              <img src={s.imageUrl} alt="" />
            ) : (
              <span className="snap-modq-text" style={{ background: snapBg(s.bg) }}>{s.text}</span>
            )}
            <div className="grow">
              <strong>{s.author}</strong> <span className="muted">· {timeAgo(s.createdAt)}</span>
              {s.caption && <p>{s.caption}</p>}
              {s.text && <p>{s.text}</p>}
              <p className="muted">
                {s.hiddenReason === 'in-photo' ? 'Hidden: someone said they’re in it' : s.hiddenReason === 'reports' ? `Hidden: ${s.reportCount} reports` : `${s.reportCount} ${s.reportCount === 1 ? 'report' : 'reports'}, still live`}
              </p>
              <div className="row">
                {s.status === 'hidden' && <button type="button" className="btn btn-quiet btn-sm" onClick={() => act(s.id, 'restore')}>Restore</button>}
                <button type="button" className="btn btn-quiet btn-sm" onClick={() => act(s.id, 'remove')}>Remove</button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
