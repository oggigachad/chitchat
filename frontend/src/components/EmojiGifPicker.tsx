import React, { useState, useEffect, useMemo } from 'react';
import { Search, Smile, Film, X, Loader2 } from 'lucide-react';

export interface EmojiGifPickerProps {
  onSelectEmoji: (emoji: string) => void;
  onSelectGif: (gifUrl: string) => void;
  onClose: () => void;
}

interface EmojiItem {
  char: string;
  name: string;
  category: string;
}

interface GifItem {
  id: string;
  title: string;
  previewUrl: string;
  url: string;
}

const EMOJI_API_URL =
  (import.meta as any).env?.VITE_EMOJI_API_URL || 'https://emojihub.yurace.pro/api/all';
const GIF_API_BASE =
  (import.meta as any).env?.VITE_GIF_API_URL || 'https://g.tenor.com/v1';
const GIF_API_KEY =
  (import.meta as any).env?.VITE_GIF_API_KEY || 'LIVDSRZULELA';

const CATEGORY_TABS = [
  { id: 'all', label: 'All' },
  { id: 'smileys and people', label: 'Smileys' },
  { id: 'animals and nature', label: 'Animals' },
  { id: 'food and drink', label: 'Food' },
  { id: 'activities', label: 'Activities' },
  { id: 'travel and places', label: 'Travel' },
  { id: 'objects', label: 'Objects' },
  { id: 'symbols', label: 'Symbols' },
];

const FALLBACK_GIFS: GifItem[] = [
  { id: 'fb-1', title: 'cat happy cute', previewUrl: 'https://media.giphy.com/media/JIX9t2j0ZTN9S/200w.gif', url: 'https://media.giphy.com/media/JIX9t2j0ZTN9S/giphy.gif' },
  { id: 'fb-2', title: 'dog excited happy', previewUrl: 'https://media.giphy.com/media/4Zo41lhzKt6iZ8xff9/200w.gif', url: 'https://media.giphy.com/media/4Zo41lhzKt6iZ8xff9/giphy.gif' },
  { id: 'fb-3', title: 'laugh lol funny', previewUrl: 'https://media.giphy.com/media/10JhviFuU2gWD6/200w.gif', url: 'https://media.giphy.com/media/10JhviFuU2gWD6/giphy.gif' },
  { id: 'fb-4', title: 'clap applause bravo', previewUrl: 'https://media.giphy.com/media/l3q2XhfQ8oCkm1Ts4/200w.gif', url: 'https://media.giphy.com/media/l3q2XhfQ8oCkm1Ts4/giphy.gif' },
  { id: 'fb-5', title: 'fire lit cool', previewUrl: 'https://media.giphy.com/media/3o72FfM5HJydzafgUE/200w.gif', url: 'https://media.giphy.com/media/3o72FfM5HJydzafgUE/giphy.gif' },
  { id: 'fb-6', title: 'love heart', previewUrl: 'https://media.giphy.com/media/26BRv0ThflsHCqDrG/200w.gif', url: 'https://media.giphy.com/media/26BRv0ThflsHCqDrG/giphy.gif' },
  { id: 'fb-7', title: 'wow shocked', previewUrl: 'https://media.giphy.com/media/5VKbvrjxpVJCM/200w.gif', url: 'https://media.giphy.com/media/5VKbvrjxpVJCM/giphy.gif' },
  { id: 'fb-8', title: 'party celebrate dance', previewUrl: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/200w.gif', url: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif' },
  { id: 'fb-9', title: 'thumbs up yes ok', previewUrl: 'https://media.giphy.com/media/111ebonMs90YLu/200w.gif', url: 'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif' },
  { id: 'fb-10', title: 'mind blown', previewUrl: 'https://media.giphy.com/media/xT0xeJpnrWC4XWblEk/200w.gif', url: 'https://media.giphy.com/media/xT0xeJpnrWC4XWblEk/giphy.gif' },
];

let cachedEmojis: EmojiItem[] | null = null;

function unicodeToChar(codes: string[]): string {
  try {
    const pts = codes
      .map((c) => parseInt(c.replace(/^U\+/i, ''), 16))
      .filter((n) => !Number.isNaN(n));
    return pts.length ? String.fromCodePoint(...pts) : '';
  } catch {
    return '';
  }
}

export function isImageOrGifUrl(text: string): boolean {
  const t = (text || '').trim();
  if (!/^https?:\/\//i.test(t) && !t.startsWith('/uploads/')) return false;
  return /\.(gif|webp|png|jpe?g)(\?.*)?$/i.test(t) || /tenor\.com|giphy\.com/i.test(t);
}

export const EmojiGifPicker: React.FC<EmojiGifPickerProps> = ({
  onSelectEmoji,
  onSelectGif,
  onClose,
}) => {
  const [tab, setTab] = useState<'emoji' | 'gif'>('emoji');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');

  const [emojis, setEmojis] = useState<EmojiItem[]>(cachedEmojis || []);
  const [loadingEmojis, setLoadingEmojis] = useState(!cachedEmojis);

  const [gifs, setGifs] = useState<GifItem[]>([]);
  const [loadingGifs, setLoadingGifs] = useState(false);

  // Fetch all emojis from free EmojiHub API (cached in memory)
  useEffect(() => {
    if (cachedEmojis) return;
    let active = true;
    setLoadingEmojis(true);
    fetch(EMOJI_API_URL)
      .then((res) => res.json())
      .then((data) => {
        if (!active || !Array.isArray(data)) return;
        const parsed: EmojiItem[] = [];
        const seen = new Set<string>();
        for (const item of data) {
          const ch = Array.isArray(item.unicode) ? unicodeToChar(item.unicode) : '';
          if (!ch || seen.has(ch)) continue;
          seen.add(ch);
          parsed.push({
            char: ch,
            name: String(item.name || '').toLowerCase(),
            category: String(item.category || '').toLowerCase(),
          });
        }
        cachedEmojis = parsed;
        setEmojis(parsed);
      })
      .catch((err) => {
        console.error('Emoji API fetch failed:', err);
      })
      .finally(() => {
        if (active) setLoadingEmojis(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Fetch trending or searched GIFs from free Tenor API
  useEffect(() => {
    if (tab !== 'gif') return;
    let active = true;
    const timer = setTimeout(() => {
      setLoadingGifs(true);
      const q = query.trim();
      const endpoint = q
        ? `${GIF_API_BASE}/search?q=${encodeURIComponent(q)}&key=${encodeURIComponent(GIF_API_KEY)}&limit=24&media_filter=minimal`
        : `${GIF_API_BASE}/trending?key=${encodeURIComponent(GIF_API_KEY)}&limit=24&media_filter=minimal`;
      fetch(endpoint)
        .then((res) => res.json())
        .then((data) => {
          if (!active) return;
          const results = Array.isArray(data?.results) ? data.results : [];
          const mapped: GifItem[] = results
            .map((r: any) => {
              const media = r.media?.[0] || {};
              const url = media.tinygif?.url || media.gif?.url || '';
              const previewUrl = media.nanogif?.url || media.tinygif?.url || url;
              return {
                id: String(r.id || url),
                title: String(r.content_description || r.title || 'GIF'),
                previewUrl,
                url,
              };
            })
            .filter((g: GifItem) => Boolean(g.url));
          if (mapped.length > 0) {
            setGifs(mapped);
          } else {
            const ql = q.toLowerCase();
            setGifs(ql ? FALLBACK_GIFS.filter((g) => g.title.includes(ql)) : FALLBACK_GIFS);
          }
        })
        .catch((err) => {
          console.error('GIF API fetch failed, using fallback GIFs:', err);
          if (active) {
            const ql = q.toLowerCase();
            setGifs(ql ? FALLBACK_GIFS.filter((g) => g.title.includes(ql)) : FALLBACK_GIFS);
          }
        })
        .finally(() => {
          if (active) setLoadingGifs(false);
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [tab, query]);

  const filteredEmojis = useMemo(() => {
    const q = query.trim().toLowerCase();
    return emojis
      .filter((e) => {
        if (category !== 'all' && e.category !== category) return false;
        if (q && !e.name.includes(q) && !e.category.includes(q)) return false;
        return true;
      })
      .slice(0, 180);
  }, [emojis, category, query]);

  return (
    <div
      className="w-[320px] min-w-[320px] max-w-[92vw] rounded-2xl border border-white/15 bg-[#151136] text-white shadow-2xl overflow-hidden flex flex-col z-50"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Tabs + Close */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/10">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTab('emoji')}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              tab === 'emoji' ? 'bg-brand-blue text-brand-dark' : 'text-[#B6B8C3] hover:text-white'
            }`}
          >
            <Smile className="w-3.5 h-3.5" />
            <span>Emojis</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('gif')}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              tab === 'gif' ? 'bg-brand-blue text-brand-dark' : 'text-[#B6B8C3] hover:text-white'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>GIFs</span>
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close picker"
          className="p-1 rounded-lg text-[#B6B8C3] hover:text-white hover:bg-white/10"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Search */}
      <div className="p-2 border-b border-white/10">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8E92B2]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tab === 'emoji' ? 'Search emojis...' : 'Search GIFs...'}
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
          />
        </div>
      </div>

      {/* Emoji Categories */}
      {tab === 'emoji' && (
        <div className="flex items-center gap-1 px-2 py-1.5 overflow-x-auto no-scrollbar border-b border-white/10">
          {CATEGORY_TABS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors ${
                category === c.id
                  ? 'bg-white/15 text-white'
                  : 'text-[#8E92B2] hover:text-white'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}

      {/* Body */}
      <div className="h-60 overflow-y-auto no-scrollbar p-2.5">
        {tab === 'emoji' ? (
          loadingEmojis ? (
            <div className="h-full flex items-center justify-center text-xs text-[#8E92B2] gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading emojis...</span>
            </div>
          ) : filteredEmojis.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#8E92B2]">
              No emojis found.
            </div>
          ) : (
            <div className="grid grid-cols-7 gap-1.5">
              {filteredEmojis.map((e) => (
                <button
                  key={e.char}
                  type="button"
                  title={e.name}
                  onClick={() => onSelectEmoji(e.char)}
                  className="h-9 w-9 flex items-center justify-center rounded-lg text-xl hover:bg-white/10 transition-colors"
                >
                  {e.char}
                </button>
              ))}
            </div>
          )
        ) : loadingGifs ? (
          <div className="h-full flex items-center justify-center text-xs text-[#8E92B2] gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading GIFs...</span>
          </div>
        ) : gifs.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-[#8E92B2]">
            No GIFs found.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            {gifs.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  onSelectGif(g.url);
                  onClose();
                }}
                className="relative aspect-video rounded-xl overflow-hidden bg-black/40 border border-white/10 hover:border-brand-blue transition-colors"
              >
                <img
                  src={g.previewUrl}
                  alt={g.title}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
