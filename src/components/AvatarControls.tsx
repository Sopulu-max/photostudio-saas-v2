'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { createClient } from '@/lib/supabase/client';
import { AVATAR_BUCKET, AVATAR_TYPES, isAvatarType, type AvatarTarget } from '@/weave/people/avatar';
import { prepareAvatar, removeAvatar, saveAvatar } from '@/weave/people/avatarActions';

export function AvatarControls({ target, hasAvatar, disabled }: {
  target: AvatarTarget;
  hasAvatar: boolean;
  disabled?: boolean;
}) {
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();

  function changePhoto(action: () => Promise<void>) {
    setProblem(null);
    start(async () => {
      try {
        await action();
        router.refresh();
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Could not update the profile picture.');
      }
    });
  }

  function upload(file: File | undefined) {
    if (!file) return;
    if (!isAvatarType(file.type)) {
      setProblem('Choose a JPEG, PNG, WebP, GIF, or AVIF image.');
      return;
    }
    changePhoto(async () => {
      const { path, token } = await prepareAvatar(target, file.type);
      const { error } = await createClient().storage.from(AVATAR_BUCKET)
        .uploadToSignedUrl(path, token, file, { contentType: file.type });
      if (error) throw new Error('Could not upload the profile picture.');
      await saveAvatar(target, path);
    });
  }

  return (
    <div className="q-stack q-stack-xs">
      <div className="q-row q-row-sm">
        <button type="button" className="q-btn q-btn-secondary q-btn-sm"
          disabled={working || disabled} onClick={() => picker.current?.click()}>
          {hasAvatar ? 'Change photo' : 'Add photo'}
        </button>
        {hasAvatar && (
          <button type="button" className="q-btn q-btn-ghost q-btn-sm"
            disabled={working || disabled} onClick={() => changePhoto(() => removeAvatar(target))}>
            Remove photo
          </button>
        )}
      </div>
      <input
        ref={picker} type="file" aria-label="Profile picture" className="q-sr-file" tabIndex={-1}
        accept={Object.keys(AVATAR_TYPES).join(',')}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          upload(file);
        }}
      />
      {working && <p className="q-note" role="status">Updating profile picture…</p>}
      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
    </div>
  );
}
