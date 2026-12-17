import { useEffect, useState } from 'react';
import type { IgPostFormat } from '../../types/lapIg';

interface IgThumbnailProps {
  shortcode?: string;
  postType?: IgPostFormat;
  title?: string;
  size?: 'sm' | 'md';
}

const FORMAT_SHORT: Record<IgPostFormat, string> = {
  'Reel IG': 'REEL',
  'Carousel IG': 'SLIDE',
  'Gambar IG': 'FOTO',
};

/**
 * Preview thumbnail kecil untuk postingan Instagram.
 * Menggunakan endpoint media publik IG dengan fallback elegan bila diblokir/offline.
 */
export function IgThumbnail({
  shortcode,
  postType = 'Reel IG',
  title = 'Preview Instagram',
  size = 'md',
}: IgThumbnailProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [shortcode]);

  const src = shortcode
    ? `https://www.instagram.com/p/${encodeURIComponent(shortcode)}/media/?size=m`
    : '';

  const boxCls =
    size === 'sm'
      ? 'h-10 w-10 rounded-lg text-[9px]'
      : 'h-14 w-14 rounded-xl text-[10px]';

  if (!src || failed) {
    return (
      <div
        className={`${boxCls} shrink-0 border border-slate-200 bg-gradient-to-br from-slate-100 to-slate-200/70 flex flex-col items-center justify-center font-bold tracking-wider text-slate-500 select-none`}
        title={title}
      >
        <span>{FORMAT_SHORT[postType]}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={title}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${boxCls} shrink-0 border border-slate-200 bg-slate-100 object-cover`}
    />
  );
}
