'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { recordCheckIn, recordCheckOut } from '@/weave/team/attendance';

export function ProfileAttendanceActions({ personId, canRecord, hasCheckIn, hasCheckOut }: {
  personId: string;
  canRecord: boolean;
  hasCheckIn: boolean;
  hasCheckOut: boolean;
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();

  if (!canRecord) return null;

  function run(fn: () => Promise<unknown>) {
    setProblem(null);
    start(async () => {
      try {
        await fn();
        router.refresh();
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  return (
    <span className="q-stack q-stack-xs">
      <span className="q-row q-row-sm">
        {!hasCheckIn && (
          <button
            type="button" className="q-btn q-btn-secondary q-btn-sm" disabled={working}
            onClick={() => run(() => recordCheckIn({ personId }))}
          >
            {working ? 'Recording' : 'Check in'}
          </button>
        )}
        {hasCheckIn && !hasCheckOut && (
          <button
            type="button" className="q-btn q-btn-secondary q-btn-sm" disabled={working}
            onClick={() => run(() => recordCheckOut({ personId }))}
          >
            {working ? 'Recording' : 'Check out'}
          </button>
        )}
      </span>
      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
    </span>
  );
}
