'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { AvatarControls } from '@/components/AvatarControls';
import { PersonAvatar } from '@/components/PersonAvatar';
import { SuggestedText } from '@/components/SuggestedText';
import {
  amendMember, theyLeft, theyReturned,
} from '@/weave/team/actions';
import { sayLeaving, worksHere, type TeamMember } from '@/weave/team/shape';

/**
 * Changing somebody who works here.
 *
 * Its own page, because the page about a person should be about the person:
 * a form this size sitting under their name made the profile into a settings
 * screen, and the thing a studio comes to look at — what they are carrying —
 * was pushed above a card twice its height.
 *
 * THE ROLE IS CHANGED HERE. Putting somebody on a booking fills a blank role,
 * because that is the moment a studio first needs the word, but it will not
 * overwrite one — and the crew panel says it is changed on the team page, so
 * this is what that promise means.
 */
export function EditMember({ member, face, roles }: {
  member: TeamMember; face: string | null; roles: string[];
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [working, start] = useTransition();

  const run = (fn: () => Promise<unknown>) => {
    setProblem(null);
    start(async () => {
      try { await fn(); } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  };

  return (
    <div className="q-stack q-stack-md">
      <section className="q-card q-stack q-stack-sm">
        <h2 className="q-reading">Picture</h2>
        <div className="q-row q-row-sm">
          <PersonAvatar name={member.name} url={face} large />
          <AvatarControls target={{ kind: 'team', personId: member.id }}
            hasAvatar={Boolean(member.avatarPath)} disabled={working} />
        </div>
      </section>

      <section className="q-card q-stack q-stack-sm">
        <form
          className="q-stack q-stack-sm"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            run(async () => {
              await amendMember({
                personId: member.id,
                name: String(form.get('name') ?? ''),
                role: String(form.get('role') ?? ''),
                email: String(form.get('email') ?? ''),
                phone: String(form.get('phone') ?? ''),
              });
              router.push(`/team/${member.id}`);
            });
          }}
        >
          <div className="q-field">
            <label className="q-label" htmlFor="name">Name</label>
            <input
              className="q-input" id="name" name="name"
              defaultValue={member.name} disabled={working}
            />
          </div>

          <SuggestedText
            label="Role" name="role" placeholder="Search or enter a role" suggestions={roles}
            defaultValue={member.role ?? ''} disabled={working}
            hint="Shown on every booking for this team member."
          />

          <div className="q-field">
            <label className="q-label" htmlFor="email">Email</label>
            <input
              className="q-input" id="email" name="email" type="email"
              defaultValue={member.email ?? ''} disabled={working}
            />
          </div>

          <div className="q-field">
            <label className="q-label" htmlFor="phone">Phone</label>
            <input
              className="q-input" id="phone" name="phone" type="tel"
              defaultValue={member.phone ?? ''} disabled={working}
            />
          </div>

          <div className="q-row q-row-between">
            <span className="q-meta">{working ? 'Saving' : said ?? ''}</span>
            <button className="q-btn q-btn-primary q-btn-sm" type="submit" disabled={working}>
              Save
            </button>
          </div>
        </form>
      </section>

      <section className="q-card q-stack q-stack-sm">
        <h2 className="q-reading">
          {worksHere(member) ? 'Works here' : 'No longer works here'}
        </h2>
        {worksHere(member) ? (
          <button
            type="button" className="q-btn q-btn-ghost q-btn-sm q-start-btn"
            disabled={working}
            onClick={() => {
              /*
               * Not a block. A studio knows its own business and somebody can
               * go with bookings still on the books; what must not happen is
               * finding out afterwards that they were on next week's wedding.
               */
              const warn = sayLeaving(member);
              setSaid(warn ? `${warn} They stay on them.` : null);
              run(async () => {
                await theyLeft({ personId: member.id });
                router.refresh();
              });
            }}
          >
            Mark as left
          </button>
        ) : (
          <button
            type="button" className="q-btn q-btn-secondary q-btn-sm q-start-btn"
            disabled={working}
            onClick={() => run(async () => {
              await theyReturned({ personId: member.id });
              router.refresh();
            })}
          >
            They are back
          </button>
        )}
        {said && <p className="q-note">{said}</p>}
      </section>

      {problem && <p className="q-note q-note-bad">{problem}</p>}
    </div>
  );
}
