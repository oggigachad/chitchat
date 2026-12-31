export const DEFAULT_AVATAR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120"><rect width="120" height="120" fill="#241B4B" rx="60"/><circle cx="60" cy="46" r="22" fill="#8E92B2"/><path d="M26 102c0-18.778 15.222-34 34-34s34 15.222 34 34v6H26v-6z" fill="#8E92B2"/></svg>`;

export const DEFAULT_AVATAR = `data:image/svg+xml;utf8,${encodeURIComponent(DEFAULT_AVATAR_SVG)}`;

export const isRobotOrDummyAvatar = (url?: string | null): boolean => {
  if (!url || typeof url !== 'string') return true;
  const low = url.toLowerCase().trim();
  if (
    !low ||
    low === 'null' ||
    low === 'undefined' ||
    low === '[object object]' ||
    low === '-' ||
    low === 'none' ||
    low.length < 5
  ) {
    return true;
  }
  return [
    'bottts',
    'dicebear',
    'identicon',
    'robohash',
    'robot',
    'placeholder',
    'dummy',
    'api.multiavatar.com',
    'avatar-placeholder',
    'avatar_placeholder',
    'default-robot',
    'pink-robot',
  ].some((k) => low.includes(k));
};

export const getSafeAvatar = (url?: string | null, fallback: string = DEFAULT_AVATAR): string => {
  if (!url || isRobotOrDummyAvatar(url)) {
    return fallback;
  }
  return url;
};

export const onAvatarError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
  const target = e.currentTarget;
  if (!target.src.startsWith('data:image/svg+xml')) {
    target.src = DEFAULT_AVATAR;
  }
};


