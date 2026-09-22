/**
 * A traveller's mark, drawn rather than loaded.
 *
 * Used wherever the player is named — the character list, the route header — so the choice
 * made at the start is something he keeps seeing rather than a question he answered once.
 */

import { avatarFor } from "@/content/avatars";

export function AvatarMark({
  avatarKey, size = 40, dim = false,
}: {
  avatarKey: string | null | undefined;
  size?: number;
  dim?: boolean;
}) {
  const avatar = avatarFor(avatarKey);

  return (
    <span
      className="inline-grid shrink-0 place-items-center rounded-full border"
      style={{
        width: size,
        height: size,
        borderColor: dim ? "var(--border)" : `${avatar.colour}88`,
        background: dim ? "rgba(0,0,0,0.3)" : `${avatar.colour}14`,
      }}
      aria-hidden
    >
      <svg
        width={size * 0.58}
        height={size * 0.58}
        viewBox="0 0 24 24"
        fill="none"
        stroke={dim ? "var(--text-dim)" : avatar.colour}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={avatar.path} />
      </svg>
    </span>
  );
}
