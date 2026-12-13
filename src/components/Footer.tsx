import { Link } from 'react-router-dom';
import { DEVELOPER_CREDIT } from '@shared/constants';

export function Footer({ minimal = true }: { minimal?: boolean }) {
  return (
    <footer className="pb-10">
      <div className="rounded-[22px] bg-white border border-slate-200 shadow-sm px-6 py-4 text-center space-y-2">
        <p className="text-xs font-medium text-slate-500">{DEVELOPER_CREDIT}</p>
        {minimal && (
          <div className="flex items-center justify-center gap-3 text-xs text-slate-400">
            <Link to="/privacy" className="hover:text-slate-700 underline-offset-4 hover:underline transition-colors">
              Privacy
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/report" className="hover:text-slate-700 underline-offset-4 hover:underline transition-colors">
              Report concern
            </Link>
          </div>
        )}
      </div>
    </footer>
  );
}
