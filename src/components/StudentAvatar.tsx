interface StudentAvatarProps {
  fullName: string;
  avatarUrl?: string | null;
  size?: "sm" | "md" | "lg";
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ST";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}

export function StudentAvatar({ fullName, avatarUrl, size = "md" }: StudentAvatarProps) {
  const dimensions =
    size === "lg"
      ? "h-20 w-20 text-xl"
      : size === "sm"
      ? "h-10 w-10 text-xs"
      : "h-14 w-14 text-base";
  const px = size === "lg" ? 80 : size === "sm" ? 40 : 56;

  if (avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={`${fullName}'s profile picture`}
        width={px}
        height={px}
        loading="lazy"
        decoding="async"
        className={`${dimensions} rounded-full border border-slate-200 object-cover bg-slate-100 shrink-0`}
      />
    );
  }

  return (
    <div
      aria-label={`${fullName}'s avatar`}
      className={`${dimensions} flex items-center justify-center rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 font-bold text-white shadow-sm shrink-0`}
    >
      {getInitials(fullName)}
    </div>
  );
}
