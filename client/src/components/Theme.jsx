import { useState } from 'react';
import { Icon } from './Icon.jsx';

const KEY = 'tt-theme';

/** Light by default, like Reddit. The choice is a per-browser convenience, so localStorage is enough. */
export function initTheme() {
  let theme = 'light';
  try {
    theme = localStorage.getItem(KEY) || 'light';
  } catch {
    /* storage can be blocked; stay light */
  }
  document.documentElement.dataset.theme = theme;
}

export function ThemeToggle() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'light');
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      onClick={() => {
        document.documentElement.dataset.theme = next;
        try {
          localStorage.setItem(KEY, next);
        } catch {
          /* ignore */
        }
        setTheme(next);
      }}
    >
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
    </button>
  );
}
