import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { StartPackage } from './StartPackage';

export const dynamic = 'force-dynamic';

export default async function NewPackagePage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  return <StartPackage studioName={who.studioName} />;
}
