import { Icon } from './Icon.jsx';

const RANGES = [
  { id: 'day', label: 'Today' },
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
  { id: 'all', label: 'All time' },
];

export function SortBar({ sort, range, onChange }) {
  const isTop = sort === 'top';
  const todayActive = isTop && range === 'day';
  return (
    <div className="sortbar">
      <div className="sort-tabs" role="tablist" aria-label="Sort posts">
        <button
          type="button"
          role="tab"
          aria-selected={todayActive}
          className={`sort-today ${todayActive ? 'is-active' : ''}`}
          onClick={() => onChange({ sort: 'top', t: 'day' })}
        >
          <span aria-hidden="true">🔥</span> Today
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sort === 'hot'}
          className={sort === 'hot' ? 'is-active' : ''}
          onClick={() => onChange({ sort: 'hot', t: range })}
        >
          <Icon name="flame" size={18} /> Hot
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sort === 'new'}
          className={sort === 'new' ? 'is-active' : ''}
          onClick={() => onChange({ sort: 'new', t: range })}
        >
          <Icon name="sparkle" size={18} /> New
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isTop && !todayActive}
          className={isTop && !todayActive ? 'is-active' : ''}
          onClick={() => onChange({ sort: 'top', t: range === 'day' ? 'week' : range })}
        >
          <Icon name="top" size={18} /> Top
        </button>
      </div>
      {isTop && (
        <label className="range">
          <span className="sr-only">Time range</span>
          <select value={range} onChange={(e) => onChange({ sort: 'top', t: e.target.value })}>
            {RANGES.map((r) => (
              <option key={r.id} value={r.id}>{r.label}</option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
