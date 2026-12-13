import type { ReactNode } from 'react';
import { TeamNav } from './TeamNav';

export default function TeamLayout({ children }: { children: ReactNode }) {
  return (
    <div className="q-team-module">
      <TeamNav />
      {children}
    </div>
  );
}
