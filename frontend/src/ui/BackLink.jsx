import { Link } from 'react-router';
import { ArrowIcon } from './icons';
import './BackLink.css';

/** Takes the menu button's place (see Layout). */
export function BackLink({ to, label }) {
  return (
    <Link to={to} className="sh-back" aria-label={label}>
      <span>
        <ArrowIcon />
      </span>
    </Link>
  );
}
