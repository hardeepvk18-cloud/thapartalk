import { Icon } from './Icon.jsx';

const SORTS = [
  { id: 'hot', label: 'Hot', icon: 'flame' },
  { id: 'new', label: 'New', icon: 'sparkle' },
  { id: 'top', label: 'Top', icon: 'top' },
];
const RANGES = [
  { id: 'day', label: 'Today' },
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
  { id: 'all', label: 'All time' },
];

export function SortBar({ sort, range, onChange }) {
  return (
    <div className="sortbar">
      <div className="sort-tabs" role="tablist" aria-label="Sort posts">
        {SORTS.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={sort === s.id}
            className={sort === s.id ? 'is-active' : ''}
            onClick={() => onChange({ sort: s.id, t: range })}
          >
            <Icon name={s.icon} size={18} /> {s.label}
          </button>
        ))}
      </div>
      {sort === 'top' && (
        <label className="range">
          <span className="sr-only">Time range</span>
          <select value={range} onChange={(e) => onChange({ sort, t: e.target.value })}>
            {RANGES.map((r) => (
              <option key={r.id} value={r.id}>{r.label}</option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
