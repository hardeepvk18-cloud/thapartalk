import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { Icon } from './Icon.jsx';
import { Dialog } from './Dialog.jsx';
import { useToast } from './Toast.jsx';
import { PushDialog } from './Push.jsx';

const REASON_LABELS = {
  doxxing: 'Shares someone’s personal info',
  harassment: 'Harassment or bullying',
  hate: 'Hate',
  sexual: 'Sexual content about a real person',
  spam: 'Spam or scam',
  other: 'Something else',
};

/**
 * The "⋯" menu on posts and comments: report, delete your own, or (mods) remove with a rule.
 * onChange(patch) lets the parent update the item locally.
 */
export function ContentMenu({ targetType, item, onChange, onEdit }) {
  const { me } = useSession();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState(null);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const isMod = me && ['mod', 'admin'].includes(me.role);
  const canReport = !item.isMine && item.status === 'live';
  const canDelete = item.isMine && item.status !== 'deleted';
  const canModerate = isMod && item.status !== 'deleted';
  const canEdit = !!onEdit && item.isMine && ['live', 'held'].includes(item.status);
  const canPin = isMod && targetType === 'post' && item.status === 'live';
  const canPush = me?.role === 'admin' && targetType === 'post' && item.status === 'live';
  if (!canReport && !canDelete && !canModerate && !canEdit) return null;

  async function togglePin() {
    setOpen(false);
    try {
      await api('/mod/pin', { method: 'POST', body: { postId: item.id, pinned: !item.pinned } });
      onChange?.({ pinned: !item.pinned });
      toast(item.pinned ? 'Unpinned' : 'Pinned to the top of the feed');
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  async function remove() {
    setOpen(false);
    if (!window.confirm(`Delete this ${targetType}? This can't be undone.`)) return;
    try {
      await api(`/${targetType}s/${item.id}`, { method: 'DELETE' });
      onChange?.({ status: 'deleted' });
      toast(`${targetType === 'post' ? 'Post' : 'Comment'} deleted`);
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  return (
    <div className="menu" ref={ref} onClick={(e) => e.stopPropagation()}>
      <button type="button" className="icon-btn" aria-label="More options" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="more" />
      </button>
      {open && (
        <div className="menu-pop" role="menu">
          {canEdit && (
            <button role="menuitem" type="button" onClick={() => { setOpen(false); onEdit(); }}>
              Edit
            </button>
          )}
          {canPin && (
            <button role="menuitem" type="button" onClick={togglePin}>
              {item.pinned ? 'Unpin' : 'Pin to top'}
            </button>
          )}
          {canPush && (
            <button role="menuitem" type="button" onClick={() => { setOpen(false); setDialog('push'); }}>
              Send as notification…
            </button>
          )}
          {canReport && (
            <button role="menuitem" type="button" onClick={() => { setOpen(false); setDialog('report'); }}>
              Report
            </button>
          )}
          {canDelete && (
            <button role="menuitem" type="button" className="danger" onClick={remove}>
              Delete
            </button>
          )}
          {canModerate && item.status !== 'removed' && (
            <button role="menuitem" type="button" onClick={() => { setOpen(false); setDialog('mod'); }}>
              Remove as mod
            </button>
          )}
          {canModerate && item.status !== 'live' && (
            <button role="menuitem" type="button" onClick={() => { setOpen(false); setDialog('restore'); }}>
              Restore as mod
            </button>
          )}
        </div>
      )}
      {dialog === 'push' && <PushDialog post={item} onClose={() => setDialog(null)} />}
      {dialog === 'report' && <ReportDialog targetType={targetType} item={item} onClose={() => setDialog(null)} />}
      {(dialog === 'mod' || dialog === 'restore') && (
        <ModActionDialog
          action={dialog === 'mod' ? 'remove' : 'restore'}
          targetType={targetType}
          targetId={item.id}
          onClose={() => setDialog(null)}
          onDone={(status) => onChange?.({ status })}
        />
      )}
    </div>
  );
}

function ReportDialog({ targetType, item, onClose }) {
  const { meta } = useSession();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api('/flags', { method: 'POST', body: { targetType, targetId: item.id, reason, note: note || undefined } });
      toast(res.held ? 'Reported. It’s now hidden until a mod reviews it.' : 'Reported. Mods will take a look.');
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Report this ${targetType}`} onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <p className="muted">
          Reports are anonymous. After {meta.flagThreshold} reports, it’s hidden until a student mod reviews it.
        </p>
        <fieldset className="radio-list">
          <legend className="sr-only">Reason</legend>
          {meta.flagReasons.map((r) => (
            <label key={r}>
              <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
              {REASON_LABELS[r] || r}
            </label>
          ))}
        </fieldset>
        <label className="field">
          <span>Anything mods should know? (optional)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        </label>
        {error && <p className="form-error">{error}</p>}
        <div className="row-end">
          <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={!reason || busy}>Send report</button>
        </div>
      </form>
    </Dialog>
  );
}

export function ModActionDialog({ action, targetType, targetId, onClose, onDone }) {
  const { meta } = useSession();
  const toast = useToast();
  const [rule, setRule] = useState('');
  const [note, setNote] = useState('');
  const [banDays, setBanDays] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const removing = action === 'remove';

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api('/mod/action', {
        method: 'POST',
        body: { targetType, targetId, action, rule: rule ? Number(rule) : undefined, note: note || undefined, banDays: Number(banDays) },
      });
      toast(removing ? 'Removed and logged in the mod log' : 'Restored');
      onDone?.(res.status);
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={removing ? `Remove ${targetType}` : `Restore ${targetType}`} onClose={onClose}>
      <form onSubmit={submit} className="stack">
        {removing && (
          <label className="field">
            <span>Which rule does it break?</span>
            <select value={rule} onChange={(e) => setRule(e.target.value)} required>
              <option value="">Choose a rule</option>
              {meta.rules.filter((r) => r.n !== 7).map((r) => (
                <option key={r.n} value={r.n}>Rule {r.n}: {r.title}</option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span>Public note (shown in the mod log — no names or personal details)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
        </label>
        <label className="field">
          <span>Also ban the author</span>
          <select value={banDays} onChange={(e) => setBanDays(e.target.value)}>
            <option value={0}>No ban</option>
            <option value={1}>1 day</option>
            <option value={3}>3 days</option>
            <option value={7}>7 days</option>
            <option value={30}>30 days</option>
          </select>
        </label>
        {error && <p className="form-error">{error}</p>}
        <div className="row-end">
          <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
          <button className={`btn ${removing ? 'btn-danger' : 'btn-primary'}`} disabled={busy || (removing && !rule)}>
            {removing ? 'Remove' : 'Restore'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
