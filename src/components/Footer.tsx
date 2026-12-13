import { Link } from 'react-router-dom';
import { DEVELOPER_CREDIT } from '@shared/constants';
import type { ThemeConfig } from '@shared/types';

export function Footer({ minimal = true, theme }: { minimal?: boolean; theme?: ThemeConfig }) {
  const textColor = theme?.font_color ?? '#64748b';
  return (
    <footer className="pt-4 pb-10 flex justify-center">
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm px-6 py-4 text-center space-y-2">
        <p className="text-xs font-medium" style={{ color: textColor, opacity: 0.55 }}>{DEVELOPER_CREDIT}</p>
        {minimal && (
          <div className="flex items-center justify-center gap-3 text-xs" style={{ color: textColor, opacity: 0.4 }}>
            <Link to="/privacy" className="hover:opacity-80 underline-offset-4 hover:underline transition-opacity">
              Privacy
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/report" className="hover:opacity-80 underline-offset-4 hover:underline transition-opacity">
              Report concern
            </Link>
          </div>
        )}
      </div>
    </footer>
  );
}
