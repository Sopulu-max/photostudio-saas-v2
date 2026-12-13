import type { ReactNode } from 'react';
import { ConfigurationNav } from './ConfigurationNav';

export default function ConfigurationLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <ConfigurationNav />
      {children}
    </>
  );
}
