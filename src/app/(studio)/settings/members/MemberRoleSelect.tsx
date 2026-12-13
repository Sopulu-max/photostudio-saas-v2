'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { setMemberRole } from '@/weave/settings/actions';
import { SYSTEM_ROLES, saySystemRole, type SystemRole } from '@/weave/team/shape';

export function MemberRoleSelect({ personId, role, canAssign }: {
  personId: string;
  role: SystemRole;
  canAssign: boolean;
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();

  if (!canAssign) {
    return <span className="q-dash-status">{saySystemRole(role)}</span>;
  }

  return (
    <span className="q-stack q-stack-xs">
      <select
        className="q-input q-input-sm q-people-filter-select"
        aria-label="System role"
        defaultValue={role}
        disabled={working}
        onChange={(event) => {
          const next = event.target.value as SystemRole;
          setProblem(null);
          start(async () => {
            try {
              await setMemberRole(personId, next);
              router.refresh();
            } catch (err) {
              setProblem(err instanceof Error ? err.message : 'That did not work');
              router.refresh();
            }
          });
        }}
      >
        {SYSTEM_ROLES.map(({ value, label }) => (
          <option key={value} value={value}>{label}</option>
        ))}
      </select>
      {problem && <span className="q-note q-note-bad" role="alert">{problem}</span>}
    </span>
  );
}
