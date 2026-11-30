import { Bones } from '@/components/Bones';

/*
 * Its own boundary, because a parent `loading.tsx` stands in only for the
 * segments it REPLACES. Opening this page adds a segment rather than
 * replacing one, so without this the press is answered by nothing at all.
 */
export default function Loading() {
  return <Bones />;
}
