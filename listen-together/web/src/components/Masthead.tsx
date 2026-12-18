import { Link } from 'react-router-dom';

export function Masthead() {
  const today = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });

  return (
    <header className="masthead">
      <div className="container masthead-inner">
        <Link to="/" className="brand">
          Liner Notes
        </Link>
        <div className="masthead-meta">
          <span>{today}</span>
          <span className="masthead-sep" aria-hidden="true" />
          <span>Edisi lokal</span>
        </div>
      </div>
    </header>
  );
}
