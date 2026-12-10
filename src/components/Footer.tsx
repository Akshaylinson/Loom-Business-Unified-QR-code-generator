import { Link } from 'react-router-dom';
import { DEVELOPER_CREDIT } from '@shared/constants';

export function Footer({ minimal = true }: { minimal?: boolean }) {
  return (
    <footer className="pt-8 pb-10 text-center space-y-2 border-t border-slate-100 mt-10">
      <p className="text-xs font-medium text-slate-500">{DEVELOPER_CREDIT}</p>
      {minimal && (
        <div className="flex items-center justify-center gap-3 text-xs text-slate-400">
          <Link to="/privacy" className="hover:text-slate-700 underline-offset-4 hover:underline">
            Privacy
          </Link>
          <span aria-hidden="true">·</span>
          <Link to="/report" className="hover:text-slate-700 underline-offset-4 hover:underline">
            Report concern
          </Link>
        </div>
      )}
    </footer>
  );
}
