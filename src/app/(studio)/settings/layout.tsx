import type { ReactNode } from 'react';
import { SettingsNav } from './SettingsNav';

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="q-team-module">
      <SettingsNav />
      {children}
    </div>
  );
}
