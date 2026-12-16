import React, { useState } from 'react';
import { FRIEND_MAP, type FriendId } from '../types/finance';

interface FriendAvatarProps {
  friendId: FriendId;
  size?: 'sm' | 'md' | 'lg';
  avatarUrl?: string | null;
}

export const FriendAvatar: React.FC<FriendAvatarProps> = ({
  friendId,
  size = 'md',
  avatarUrl,
}) => {
  const friend = FRIEND_MAP[friendId];
  const [imgError, setImgError] = useState(false);

  const sizeClass =
    size === 'sm'
      ? 'h-9 w-9 text-xs'
      : size === 'lg'
        ? 'h-14 w-14 text-lg'
        : 'h-11 w-11 text-sm';

  if (avatarUrl && !imgError) {
    return (
      <img
        src={avatarUrl}
        alt={friend.nameAr}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizeClass} ring-1 ${friend.accentRing} rounded-2xl object-cover shrink-0 select-none`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} ${friend.avatarBg} ${friend.avatarText} ring-1 ${friend.accentRing} rounded-2xl font-bold flex items-center justify-center shrink-0 select-none`}
    >
      {friend.initial}
    </div>
  );
};
