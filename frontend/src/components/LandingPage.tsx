import {motion,AnimatePresence,useReducedMotion,useInView} from 'framer-motion';
import {ArrowUpRight,ArrowUp,Play,Pause,Plus,FileAudio,Phone,Video,Mic,Heart} from 'lucide-react';
import React, { useRef, useEffect, useState, useCallback } from 'react';

interface LandingPageProps {
  onEnterAuth: (initialMode?: 'login' | 'signup') => void;
}

const HERO_IMAGE = '/landing/hero.jpg';
const SECTION2_IMAGE = '/landing/section2.jpg';
const SECTION3_IMG1 = '/landing/section3-1.jpg';
const SECTION3_IMG2 = '/landing/section3-2.jpg';
const SECTION3_BG = '/landing/section3-bg.jpg';

const featureBars = [
  'Real-Time Messaging',
  'Crystal-Clear Call Studio',
  'ChitClips & Cloud Drive',
];

const platformModules = [
  { name: 'Direct\nMessages', num: '01' },
  { name: 'Chit\nClips', num: '02' },
  { name: 'Call\nStudio', num: '03' },
  { name: 'Cloud\nDrive', num: '04' },
];

interface CardPosition {
  x: number;
  y: number;
  sw: number;
  sh: number;
}

function useMaskPositions(
  sectionRef: React.RefObject<HTMLElement | null>,
  cardRefs: React.MutableRefObject<(HTMLDivElement | null)[]>
) {
  const [positions, setPositions] = useState<CardPosition[]>([]);

  const measure = useCallback(() => {
    if (!sectionRef.current || !cardRefs.current) return;
    const sRect = sectionRef.current.getBoundingClientRect();
    const newPositions = cardRefs.current.map((card) => {
      if (!card) return { x: 0, y: 0, sw: sRect.width, sh: sRect.height };
      const cRect = card.getBoundingClientRect();
      return {
        x: cRect.left - sRect.left,
        y: cRect.top - sRect.top,
        sw: sRect.width,
        sh: sRect.height,
      };
    });
    setPositions(newPositions);
  }, [sectionRef, cardRefs]);

  useEffect(() => {
    measure();
    const observer = new ResizeObserver(measure);
    if (sectionRef.current) observer.observe(sectionRef.current);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure, sectionRef]);

  return positions;
}

function useImageWidth(src: string, sectionHeight: number) {
  const [renderWidth, setRenderWidth] = useState<number | null>(null);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalHeight > 0) {
        const scale = sectionHeight / img.naturalHeight;
        setRenderWidth(img.naturalWidth * scale);
      }
    };
    img.src = src;
  }, [src, sectionHeight]);

  return renderWidth;
}

interface MaskedCardProps {
  bgImage: string;
  position?: CardPosition;
  className?: string;
  children?: React.ReactNode;
  cardRef: (el: HTMLDivElement | null) => void;
  imageWidth: number | null;
  focalX?: number;
  style?: React.CSSProperties;
}

function MaskedCard({
  bgImage,
  position,
  className = '',
  children,
  cardRef,
  imageWidth,
  focalX = 0.75,
  style,
}: MaskedCardProps) {
  let bgStyle: React.CSSProperties = {
    backgroundColor: '#120D24',
  };

  if (position && position.sw > 0 && position.sh > 0) {
    const overflow =
      imageWidth && imageWidth > position.sw ? imageWidth - position.sw : 0;
    const focalOffset = overflow * focalX;
    const bgSize =
      imageWidth && imageWidth >= position.sw
        ? `auto ${position.sh}px`
        : `${position.sw}px auto`;

    bgStyle = {
      backgroundColor: '#120D24',
      backgroundImage: `url(${bgImage})`,
      backgroundSize: bgSize,
      backgroundPosition: `-${position.x + focalOffset}px -${position.y}px`,
      backgroundRepeat: 'no-repeat',
    };
  }

  return (
    <div ref={cardRef} className={className} style={{ ...bgStyle, ...style }}>
      {children}
    </div>
  );
}

function useStaggeredReveal(threshold = 0.12) {
  const containerRef = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold }
    );
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [threshold]);

  const getAnimStyle = (index: number): React.CSSProperties => ({
    opacity: visible ? 1 : 0,
    transform: visible ? 'translateY(0)' : 'translateY(24px)',
    transition: `opacity 0.6s cubic-bezier(0.16,1,0.3,1) ${index * 110}ms, transform 0.6s cubic-bezier(0.16,1,0.3,1) ${index * 110}ms`,
  });

  return { containerRef, getAnimStyle };
}

function useIsMobile(breakpoint = 768) {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < breakpoint : false
  );

  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener('change', handler);
    setIsMobile(mq.matches);
    return () => mq.removeEventListener('change', handler);
  }, [breakpoint]);

  return isMobile;
}

function ChitChatLogo({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 256 256"
      className={`${className} fill-current shrink-0`}
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path d="M 228 0 C 172.772 0 128 44.772 128 100 L 128 0 L 0 0 L 0 28 C 0 83.228 44.772 128 100 128 L 0 128 L 0 256 L 28 256 C 83.228 256 128 211.228 128 156 L 128 256 L 256 256 L 256 228 C 256 172.772 211.228 128 156 128 L 256 128 L 256 0 Z" />
    </svg>
  );
}

function SplashScreen({ onComplete }: { onComplete: () => void }) {
  const [count, setCount] = useState(0);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const duration = 1100;
    const steps = 100;
    const interval = duration / steps;
    let current = 0;
    let exitTimer: ReturnType<typeof setTimeout> | null = null;
    let doneTimer: ReturnType<typeof setTimeout> | null = null;

    const timer = setInterval(() => {
      current++;
      setCount(current);
      if (current >= 100) {
        clearInterval(timer);
        exitTimer = setTimeout(() => setExiting(true), 120);
        doneTimer = setTimeout(() => onComplete(), 650);
      }
    }, interval);

    return () => {
      clearInterval(timer);
      if (exitTimer) clearTimeout(exitTimer);
      if (doneTimer) clearTimeout(doneTimer);
    };
  }, [onComplete]);

  return (
    <div
      className={`fixed inset-0 z-[100] bg-[#020319] flex items-end justify-between transition-opacity duration-500 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <span className="text-white text-7xl md:text-9xl font-bold tabular-nums p-6 md:p-10 leading-none tracking-tight">
        {count}
      </span>
      <div className="flex items-center gap-2.5 text-white p-6 md:p-10">
        <ChitChatLogo className="h-6 w-6 text-[#8F9EFF]" />
        <span className="text-[#8F9EFF] text-xs md:text-sm font-semibold uppercase tracking-[0.22em]">
          ChitChat
        </span>
      </div>
    </div>
  );
}

function Navbar({
  onEnterAuth,
}: {
  onEnterAuth: (initialMode?: 'login' | 'signup') => void;
}) {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    document.body.style.overflow = isOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  const scrollToSection = (id: string) => {
    setIsOpen(false);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth' });
  };

  return (
    <>
      <nav className="fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-4 md:px-6 py-3 md:py-3.5 bg-[#020319]/80 backdrop-blur-md border-b border-white/10">
        <button
          type="button"
          onClick={() => scrollToSection('hero')}
          className="flex items-center gap-2.5 text-left group hover:opacity-90 transition-opacity"
        >
          <ChitChatLogo className="h-7 w-7 text-white" />
          <span className="flex flex-col leading-none">
            <span className="text-white text-lg md:text-xl font-bold tracking-tight">
              ChitChat
            </span>

          </span>
        </button>

        <div className="hidden lg:flex items-center gap-8 text-sm text-white/80">
          {["Spaces","Call Studio","Take a tour","FAQ"].map((label,i)=><button key={label} onClick={()=>scrollToSection(["spaces","studio","tour","faq"][i])} className="hover:text-[#b6c0ff]">{label}</button>)}
        </div>
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="hidden md:block px-6 py-2 bg-white/5 rounded-full border border-white/25 text-white text-sm font-semibold hover:bg-[#8F9EFF] hover:text-[#020319] hover:border-[#8F9EFF] transition-colors duration-200"
        >
          {isOpen ? 'Close' : 'Menu'}
        </button>

        <button
          type="button"
          onClick={() => onEnterAuth('login')}
          className="hidden md:block text-sm font-semibold text-[#8F9EFF] hover:text-white transition-colors"
        >
          Sign In
        </button>

        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="md:hidden relative w-10 h-10 flex items-center justify-center"
          aria-label="Toggle menu"
        >
          <span
            className={`absolute h-0.5 w-6 bg-white rounded-full transition-all duration-300 ease-[cubic-bezier(0.76,0,0.24,1)] ${
              isOpen ? 'rotate-45 translate-y-0' : '-translate-y-2'
            }`}
          />
          <span
            className={`absolute h-0.5 w-6 bg-white rounded-full transition-all duration-300 ease-[cubic-bezier(0.76,0,0.24,1)] ${
              isOpen ? 'opacity-0 scale-x-0' : 'opacity-100 scale-x-100'
            }`}
          />
          <span
            className={`absolute h-0.5 w-6 bg-white rounded-full transition-all duration-300 ease-[cubic-bezier(0.76,0,0.24,1)] ${
              isOpen ? '-rotate-45 translate-y-0' : 'translate-y-2'
            }`}
          />
        </button>
      </nav>

      {/* Slide-over Navigation Drawer (Desktop & Mobile) */}
      <div
        style={{visibility:isOpen?"visible":"hidden"}} className={`fixed inset-0 z-40 transition-all duration-500 ease-[cubic-bezier(0.76,0,0.24,1)] ${
          isOpen ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        <div
          className={`absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity duration-500 ${
            isOpen ? 'opacity-100' : 'opacity-0'
          }`}
          onClick={() => setIsOpen(false)}
        />
        <div
          className={`absolute top-0 right-0 h-full overflow-y-auto w-[85%] max-w-sm bg-[#0B081C] border-l border-white/10 shadow-2xl transition-transform duration-500 ease-[cubic-bezier(0.76,0,0.24,1)] ${
            isOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          <div className="flex flex-col justify-center min-h-full px-8 gap-2 py-24">
            {[
              { label: 'Overview', id: 'hero' },
              { label: 'Spaces', id: 'spaces' },
              { label: 'Call Studio', id: 'studio' },
              { label: 'Take a tour', id: 'tour' },
              { label: 'FAQ', id: 'faq' },
            ].map((item, i) => (
              <button
                key={item.label}
                onClick={() => scrollToSection(item.id)}
                className={`text-left text-4xl font-bold text-white hover:text-[#8F9EFF] transition-all duration-500 ease-[cubic-bezier(0.76,0,0.24,1)] ${
                  isOpen
                    ? 'opacity-100 translate-x-0'
                    : 'opacity-0 translate-x-8'
                }`}
                style={{
                  transitionDelay: isOpen ? `${100 + i * 60}ms` : '0ms',
                }}
              >
                {item.label}
              </button>
            ))}

            <div
              className={`mt-8 pt-8 border-t border-white/10 flex flex-col gap-3 transition-all duration-500 ease-[cubic-bezier(0.76,0,0.24,1)] ${
                isOpen ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
              }`}
              style={{ transitionDelay: isOpen ? '320ms' : '0ms' }}
            >
              <button
                onClick={() => {
                  setIsOpen(false);
                  onEnterAuth('login');
                }}
                className="w-full px-6 py-3.5 bg-white/10 border border-white/15 rounded-full text-white text-sm font-semibold hover:bg-white/20 transition-colors duration-200"
              >
                Sign In
              </button>
              <button
                onClick={() => {
                  setIsOpen(false);
                  onEnterAuth('signup');
                }}
                className="w-full px-6 py-4 bg-[#8F9EFF] rounded-full text-[#020319] text-sm font-bold hover:brightness-110 transition-all duration-200"
              >
                Create Free Account
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

export function LandingPage({ onEnterAuth }: LandingPageProps) {
  const [showSplash, setShowSplash] = useState(()=>!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [activeModule, setActiveModule] = useState(0);
  const handleSplashComplete = useCallback(() => setShowSplash(false), []);
  const isMobile = useIsMobile();
  const focalS1 = isMobile ? 0.65 : 0.75;
  const focalS2 = isMobile ? 0.6 : 0.75;

  const section1Ref = useRef<HTMLElement | null>(null);
  const section1Cards = useRef<(HTMLDivElement | null)[]>([]);
  const section1Positions = useMaskPositions(section1Ref, section1Cards);

  const section2Ref = useRef<HTMLElement | null>(null);
  const section2Cards = useRef<(HTMLDivElement | null)[]>([]);
  const section2Positions = useMaskPositions(section2Ref, section2Cards);

  const s1Height =
    section1Positions[0]?.sh ??
    (typeof window !== 'undefined' ? window.innerHeight : 900);
  const s2Height =
    section2Positions[0]?.sh ??
    (typeof window !== 'undefined' ? window.innerHeight : 900);
  const heroImgWidth = useImageWidth(HERO_IMAGE, s1Height);
  const s2ImgWidth = useImageWidth(SECTION2_IMAGE, s2Height);

  const s1Reveal = useStaggeredReveal(0.1);
  const s2Reveal = useStaggeredReveal(0.15);
  const s3Reveal = useStaggeredReveal(0.15);

  const setSection1Card = (index: number) => (el: HTMLDivElement | null) => {
    section1Cards.current[index] = el;
  };
  const setSection2Card = (index: number) => (el: HTMLDivElement | null) => {
    section2Cards.current[index] = el;
  };

  return (
    <div className="landing bg-[#020319] text-white min-h-screen selection:bg-[#8F9EFF] selection:text-[#020319]">
      {showSplash && <SplashScreen onComplete={handleSplashComplete} />}
      <style>{`
        .landing section:not(#hero){scroll-margin-top:69px}
        @media(max-width:767px){.landing .hero-note{left:auto;right:7%;top:25%;width:80%;transform-origin:right center;scale:.85}}
        @media(max-height:700px){.landing .hero-note{display:none}}
        .landing summary::-webkit-details-marker{display:none}
        @media(prefers-reduced-motion:reduce){.landing *{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
      `}</style>
      <Navbar onEnterAuth={onEnterAuth} />

      {/* Section 1 - Hero */}
      <section
        id="hero"
        ref={(el) => {
          section1Ref.current = el;
          s1Reveal.containerRef.current = el;
        }}
        className="h-screen w-full overflow-hidden flex flex-col pt-20 md:pt-24 px-3 md:px-5 pb-1.5 md:pb-2 gap-1.5 md:gap-2"
      >
        {featureBars.map((feature, i) => (
          <MaskedCard
            key={feature}
            bgImage={HERO_IMAGE}
            position={section1Positions[i]}
            cardRef={setSection1Card(i)}
            imageWidth={heroImgWidth}
            focalX={focalS1}
            className="w-full h-14 md:h-20 shrink-0 rounded-xl md:rounded-2xl overflow-hidden relative border border-white/10"
            style={s1Reveal.getAnimStyle(i)}
          >
            <div className="absolute inset-0 bg-[#020319]/35" />
            <span className="relative z-10 flex items-center justify-center h-full text-white text-lg md:text-3xl font-bold text-center tracking-tight">
              {feature}
            </span>
          </MaskedCard>
        ))}

        <MaskedCard
          bgImage={HERO_IMAGE}
          position={section1Positions[3]}
          cardRef={setSection1Card(3)}
          imageWidth={heroImgWidth}
          focalX={focalS1}
          className="w-full flex-1 min-h-0 rounded-xl md:rounded-2xl overflow-hidden relative border border-white/10 flex flex-col justify-between p-5 md:p-8"
          style={s1Reveal.getAnimStyle(3)}
        >
          <div className="absolute inset-0 bg-gradient-to-t from-[#020319]/80 via-[#020319]/30 to-[#020319]/45 pointer-events-none" />

          <HeroNote/>
          <p className="relative z-10 text-white/90 text-xs md:text-sm font-semibold leading-5 max-w-[300px] md:max-w-[360px]">
            One unified space for real-time conversations, stories, and live studio calls.
          </p>

          <div className="relative z-10 flex items-end justify-between gap-4 mt-4">
            <div className="min-w-0">
              <span className="block text-[#8F9EFF] text-xs md:text-sm font-semibold mb-1.5 md:mb-2 tracking-wide">
                Connect, Share &amp; Collaborate
              </span>
              <h1 className="text-white text-[clamp(2.75rem,8.5vw,7.5rem)] font-bold leading-[0.86] tracking-tight">
                Chit
                <br />
                Chat
              </h1>
            </div>

            <button
              type="button"
              onClick={() => onEnterAuth('signup')}
              className="shrink-0 px-5 py-2.5 md:px-7 md:py-3.5 bg-[#8F9EFF] text-[#020319] rounded-full text-xs md:text-sm font-bold hover:scale-105 transition-transform"
            >
              Get Started Free
            </button>
          </div>
        </MaskedCard>
      </section>

      {/* Section 2 - Spaces & Modules Bento */}
      <section
        id="spaces"
        ref={(el) => {
          section2Ref.current = el;
          s2Reveal.containerRef.current = el;
        }}
        className="min-h-screen md:h-screen md:min-h-[680px] w-full overflow-hidden flex flex-col pt-1.5 md:pt-2 px-3 md:px-5 pb-1.5 md:pb-2 gap-1.5 md:gap-2"
      >
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 grid-rows-[auto_auto_auto_auto] md:grid-rows-[1fr_1fr_0.8fr] gap-1.5 md:gap-2">
          <MaskedCard
            bgImage={SECTION2_IMAGE}
            position={section2Positions[0]}
            cardRef={setSection2Card(0)}
            imageWidth={s2ImgWidth}
            focalX={focalS2}
            className="rounded-xl md:rounded-2xl overflow-hidden relative min-h-[160px] md:min-h-0 border border-white/10 flex flex-col justify-between p-5 md:p-7"
            style={s2Reveal.getAnimStyle(0)}
          >
            <div className="absolute inset-0 bg-[#020319]/45 pointer-events-none" />
            <h2 className="relative z-10 text-white text-2xl md:text-3xl font-bold">
              ChitClips &amp; Feed
            </h2>
            <p className="relative z-10 text-[#8F9EFF] text-xs md:text-sm font-semibold">
              Everyday moments, stories &amp; short-form reels
            </p>
          </MaskedCard>

          <MaskedCard
            bgImage={SECTION2_IMAGE}
            position={section2Positions[1]}
            cardRef={setSection2Card(1)}
            imageWidth={s2ImgWidth}
            focalX={focalS2}
            className="md:row-span-2 rounded-xl md:rounded-2xl overflow-hidden relative min-h-[220px] md:min-h-0 border border-white/10 flex flex-col justify-end p-5 md:p-7"
            style={s2Reveal.getAnimStyle(1)}
          >
            <div className="absolute inset-0 bg-gradient-to-t from-[#020319]/80 via-[#020319]/25 to-transparent pointer-events-none" />
            <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <p className="text-white/95 text-xs md:text-sm font-semibold leading-5 max-w-xs">
                Bring your close friends and creative circle together in one distraction-free space.
              </p>
              <button
                type="button"
                onClick={() => onEnterAuth('signup')}
                className="self-start sm:self-end shrink-0 px-5 py-3 md:px-8 md:py-4 bg-white rounded-full text-[#020319] text-base md:text-xl font-bold hover:bg-[#8F9EFF] hover:scale-105 transition-all"
              >
                Join Now
              </button>
            </div>
          </MaskedCard>

          <MaskedCard
            bgImage={SECTION2_IMAGE}
            position={section2Positions[2]}
            cardRef={setSection2Card(2)}
            imageWidth={s2ImgWidth}
            focalX={focalS2}
            className="rounded-xl md:rounded-2xl overflow-hidden relative min-h-[160px] md:min-h-0 border border-white/10"
            style={s2Reveal.getAnimStyle(2)}
          >
            <div className="absolute inset-0 bg-[#020319]/45" />
            <h2 className="absolute top-4 left-5 md:top-6 md:left-7 text-white text-[clamp(2.8rem,7vw,5.75rem)] font-bold leading-[0.9] tracking-tight z-10">
              Social
              <br />
              spaces
            </h2>
            <div className="absolute right-[5%] top-1/2 -translate-y-1/2 w-[34%]"><Bubbles /></div>
          </MaskedCard>

          <MaskedCard
            bgImage={SECTION2_IMAGE}
            position={section2Positions[3]}
            cardRef={setSection2Card(3)}
            imageWidth={s2ImgWidth}
            focalX={focalS2}
            className="col-span-1 md:col-span-2 rounded-xl md:rounded-2xl overflow-hidden relative min-h-[210px] md:min-h-0 border border-white/10"
            style={s2Reveal.getAnimStyle(3)}
          >
            <div className="absolute inset-0 bg-[#020319]/35" />
            <div className="absolute inset-0 z-10 flex flex-wrap md:flex-nowrap gap-1.5 md:gap-2 p-2 md:p-3">
              {platformModules.map((mod, idx) => {
                const isActive = activeModule === idx;
                return (
                  <button
                    key={mod.name}
                    type="button"
                    onClick={() => {setActiveModule(idx);document.getElementById("tour")?.scrollIntoView();}}
                    className={`flex-1 min-w-[calc(50%-4px)] md:min-w-0 rounded-xl md:rounded-2xl p-3 md:p-5 flex flex-col justify-between text-left transition-all duration-300 ${
                      isActive
                        ? 'bg-[#8F9EFF] text-[#020319]'
                        : 'bg-[#020319]/55 backdrop-blur-xl text-white border border-white/15 hover:bg-[#271C40]/75'
                    }`}
                  >
                    <h3
                      className={`text-xl md:text-4xl font-bold leading-[1.05] whitespace-pre-line ${
                        isActive ? 'text-[#020319]' : 'text-white'
                      }`}
                    >
                      {mod.name}
                    </h3>
                    <div
                      className={`self-end w-8 h-8 md:w-12 md:h-12 rounded-full border flex items-center justify-center text-xs md:text-sm font-semibold ${
                        isActive
                          ? 'border-[#020319] text-[#020319]'
                          : 'border-white/50 text-white'
                      }`}
                    >
                      {mod.num}
                    </div>
                  </button>
                );
              })}
            </div>
          </MaskedCard>
        </div>
      </section>

      {/* Section 3 - Call Studio & Workspace */}
      <section
        id="studio"
        ref={s3Reveal.containerRef}
        className="min-h-screen md:h-screen md:min-h-[680px] w-full overflow-hidden flex flex-col pt-1.5 md:pt-2 px-3 md:px-5 pb-3 md:pb-4 gap-1.5 md:gap-2"
      >
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-1.5 md:gap-2">
          <div className="flex flex-col gap-1.5 md:gap-2">
            <div
              className="rounded-xl md:rounded-2xl relative overflow-hidden bg-[#120D24] border border-white/10 p-5 md:p-7 flex flex-col justify-between flex-[1.2] min-h-[180px] md:min-h-0"
              style={s3Reveal.getAnimStyle(0)}
            >
              <div className="absolute right-[4%] top-[14%] h-[62%] w-[42%]"><Wave /></div>
              <h2 className="relative text-[clamp(2.8rem,7vw,6.2rem)] font-bold leading-[0.95] tracking-tight text-white">
                Call
                <br />
                Studio
              </h2>
              <p className="text-xs md:text-sm font-semibold text-[#8F9EFF]">
                HD Voice, Video &amp; Live Group Rooms
              </p>
            </div>

            <div
              className="flex gap-1.5 md:gap-2 flex-1 min-h-[150px] md:min-h-0"
              style={s3Reveal.getAnimStyle(1)}
            >
              <div className="flex-1 rounded-xl md:rounded-2xl overflow-hidden border border-white/10 bg-[#120D24]">
                <img
                  src={SECTION3_IMG1}
                  alt="ChitChat real-time voice and video studio"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex-1 rounded-xl md:rounded-2xl overflow-hidden border border-white/10 bg-[#120D24]">
                <img
                  src={SECTION3_IMG2}
                  alt="ChitChat encrypted cloud drive and file sharing"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <div
              className="rounded-xl md:rounded-2xl bg-[#271C40] border border-white/10 p-5 md:p-7 flex items-end justify-between flex-[0.8] min-h-[160px] md:min-h-0"
              style={s3Reveal.getAnimStyle(2)}
            >
              <div>
                <p className="text-xs md:text-sm font-semibold text-[#8F9EFF] mb-2 md:mb-3">
                  Workspace
                </p>
                <h3 className="text-xl md:text-3xl font-bold text-white leading-6 md:leading-8">
                  Cloud Drive &amp;
                  <br />
                  Productivity
                  <br />
                  Hub
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onEnterAuth('login')}
                className="px-5 py-3 md:px-8 md:py-4 bg-white rounded-full text-[#020319] text-base md:text-xl font-bold hover:bg-[#8F9EFF] hover:scale-105 transition-all"
              >
                Open App
              </button>
            </div>
          </div>

          <div
            className="rounded-xl md:rounded-2xl overflow-hidden relative min-h-[360px] md:min-h-0 border border-white/10 bg-[#120D24]"
            style={s3Reveal.getAnimStyle(3)}
          >
            <img
              src={SECTION3_BG}
              alt="Creators collaborating on ChitChat"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#020319]/85 via-transparent to-[#020319]/20" />
            <div className="absolute bottom-3 left-3 right-3 md:bottom-5 md:left-5 md:right-5 flex gap-1.5 md:gap-2">
              <button
                type="button"
                onClick={() => onEnterAuth('signup')}
                className="flex-1 bg-[#8F9EFF] rounded-xl md:rounded-2xl p-3 md:p-5 flex flex-col justify-between h-36 md:h-52 text-left hover:brightness-105 transition-all group"
              >
                <h4 className="text-lg md:text-2xl font-bold text-[#020319] leading-5 md:leading-7">
                  Instant
                  <br />
                  Private
                  <br />
                  Messaging
                </h4>
                <div className="self-end w-9 h-9 md:w-12 md:h-12 rounded-full border border-[#020319] flex items-center justify-center text-[#020319] group-hover:bg-[#020319] group-hover:text-white transition-colors">
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 14 14"
                    fill="none"
                    style={{ transform: 'rotate(-45deg)' }}
                  >
                    <path
                      d="M1 7h12m0 0L8 2m5 5L8 12"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onEnterAuth('signup')}
                className="flex-1 bg-[#020319]/55 backdrop-blur-xl border border-white/20 rounded-xl md:rounded-2xl p-3 md:p-5 flex flex-col justify-between h-36 md:h-52 text-left hover:bg-[#271C40]/75 transition-all group"
              >
                <h4 className="text-lg md:text-2xl font-bold text-white leading-5 md:leading-7">
                  AirDrop QR
                  <br />
                  Nearby
                  <br />
                  Sharing
                </h4>
                <div className="self-end w-9 h-9 md:w-12 md:h-12 rounded-full border border-white/60 flex items-center justify-center text-white group-hover:bg-white group-hover:text-[#020319] transition-colors">
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 14 14"
                    fill="none"
                    style={{ transform: 'rotate(-45deg)' }}
                  >
                    <path
                      d="M1 7h12m0 0L8 2m5 5L8 12"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <Tour index={activeModule} select={setActiveModule}/>
      <Questions/>
      <Scene onEnterAuth={onEnterAuth} select={setActiveModule}/>
    </div>
  );
}

function HeroNote(){
  const reduced=useReducedMotion();
  return <motion.div aria-hidden className="hero-note absolute left-[47%] top-[32%] z-10 pointer-events-none w-[38%] max-w-xs"
    initial={reduced?false:{opacity:0,y:20}} animate={{opacity:1,y:0}} transition={{delay:reduced?0:1.75,duration:.55}}>
    <motion.div animate={reduced?{}:{y:[0,-7,0]}} transition={{duration:5,repeat:Infinity}}>
      <div className="-rotate-3 bg-white/10 backdrop-blur-xl rounded-3xl rounded-bl-md border border-white/30 p-4 shadow-xl">
        <div className="flex gap-3 items-center">
          <img src={SECTION3_BG} alt="" className="size-10 rounded-full object-cover"/>
          <div><b className="text-sm">Studio friends</b><p className="text-xs text-white/75">Maya sent a voice note</p></div>
        </div>
        <div className="mt-3 flex items-center gap-3"><Mic size={18}/><div className="h-9 flex-1"><Wave/></div><span className="text-xs tabular-nums">0:12</span></div>
      </div>
      <span className="float-right rotate-3 rounded-full mt-2 bg-[#aebaff] text-[#090927] text-sm font-semibold px-4 py-2">See you in five 💜</span>
    </motion.div>
  </motion.div>
}

function Wave(){
  const reduce=useReducedMotion();
  return <div aria-hidden className="flex h-full w-full items-center gap-[1.7%]">
    {Array.from({length:28},(_,i)=><motion.i key={i} className="rounded-full flex-1" style={{height:(18+Math.abs(Math.sin(i*.45)*Math.sin(i*.13))*80)+'%',background:'hsl('+(232+i*1.8)+' 94% 79%)'}}
      whileInView={reduce?{}:{scaleY:[.55,1,.35,.55]}} transition={{duration:1+i%4*.18,delay:i*.035,repeat:Infinity}}/>)}
  </div>
}

function Bubbles(){
  const reduce=useReducedMotion();
  return <div aria-hidden className="flex flex-col gap-2 items-end">
    {['On my way!','See you soon ✨'].map((text,i)=><motion.span key={text}
      whileInView={reduce?{}:{y:[0,-6,0],rotate:[i?3:-4,i?6:-2,i?3:-4]}} transition={{duration:4,delay:i*.3,repeat:Infinity}}
      className={'rounded-2xl px-3 py-2 md:px-5 md:py-3 text-[11px] lg:text-base font-semibold shadow-xl '+(i?'bg-[#a8b6ff] text-[#020319] rounded-br-sm':'self-start bg-white text-[#181334] rounded-bl-sm')}>{text}</motion.span>)}
  </div>
}

const scenes=[
 ['Messages','Start with a hello.','Send a voice note, share a clip or bring the whole group into one conversation.',SECTION2_IMAGE],
 ['ChitClips','Find your next favorite.','Explore short videos shaped by the clips you like. Send a discovery straight to a friend.',HERO_IMAGE],
 ['Call Studio','Pull up a chair.','Bring up to six people together. Switch on your camera or share your screen mid-call.',SECTION3_IMG1],
 ['Cloud Drive','Share on your terms.','Compress a file, choose when the link expires and revoke access whenever you like.',SECTION3_IMG2]
];
function Tour({index,select}:{index:number;select:(n:number)=>void}){
  const reduced=useReducedMotion();
  const [name,title,body,image]=scenes[index];
  return <section id="tour" className="mx-3 md:mx-5 my-2 grid md:grid-cols-2 overflow-hidden rounded-2xl bg-[#e5e7ff] text-[#080824]">
    <div className="p-6 lg:p-14 flex flex-col justify-between gap-8">
      <div className="flex items-center gap-3 font-semibold text-sm"><span className="w-8 h-px bg-current"/>Feature tour</div>
      <AnimatePresence mode="wait">
        <motion.div key={name} aria-live="polite" initial={reduced?false:{opacity:0,y:14}} animate={{opacity:1,y:0}} exit={{opacity:0}} transition={{duration:.22}}>
          <h2 className="text-[clamp(2.5rem,5vw,5.6rem)] leading-[.96] tracking-[-.055em] font-bold max-w-[12ch]">{title}</h2>
          <p className="max-w-sm mt-5 text-base leading-relaxed">{body}</p>
        </motion.div>
      </AnimatePresence>
      <div>{scenes.map(([label],i)=><button key={label} aria-pressed={index===i} onClick={()=>select(i)}
        className={'flex w-full py-3 border-t border-black/20 items-center gap-5 text-left font-semibold '+(index===i?'text-indigo-700':'hover:text-indigo-600')}>
        <span className="font-mono text-xs">0{i+1}</span>{label}
        <motion.span className="ml-auto" animate={{rotate:index===i?45:0}}><ArrowUpRight size={20}/></motion.span>
      </button>)}</div>
    </div>
    <div className="relative overflow-hidden min-h-[340px] bg-[#14112f]">
      <motion.img key={image} src={image} alt="" initial={reduced?false:{scale:1.1,opacity:.4}} animate={{scale:1,opacity:1}} transition={{duration:.7}} className="absolute inset-0 w-full h-full object-cover"/>
      <motion.div key={index} initial={reduced?false:{opacity:0,y:25}} whileInView={{opacity:1,y:0}} viewport={{once:true}} className="absolute inset-0 p-6 flex items-end justify-center bg-gradient-to-t from-black/60 to-transparent">
        <div className="w-full max-w-sm rounded-3xl border border-white/25 bg-[#090721]/70 backdrop-blur-xl p-5 text-white">
          <div className="flex items-center gap-3 font-bold"><span className="size-2 bg-emerald-300 rounded-full"/>{['Weekend plans','Now playing','Group call','Shared file'][index]}</div>
          <div className="mt-5">{index===0?<Bubbles/>:index===1?<div className="flex items-center gap-4"><Play fill="currentColor"/><div className="flex-1 h-1 bg-white/30"><motion.div className="h-full bg-white" initial={{width:'15%'}} whileInView={{width:'90%'}} transition={{duration:reduced?0:8}}/></div><Heart/></div>:index===2?<><div className="h-16"><Wave/></div><div className="flex justify-center gap-5 mt-3"><Mic/><Video/><Phone className="text-rose-400"/></div></>:<div className="flex items-center gap-3"><FileAudio size={36}/><div>Session.zip<small className="block text-indigo-200">Link expires in 1 hour</small></div></div>}</div>
        </div>
      </motion.div>
    </div>
  </section>
}

const questions=[
 ['How do I start a group call?','Open a group chat with up to six members and choose the phone or camera icon. Each person can join or leave independently.'],
 ['Can I take back a shared link?','Yes. Open Drive in Settings, choose Share on the file and select Revoke link. Copies someone already downloaded stay on their device.'],
 ['Who can see my story viewers?','Only you can see the viewer list for your story. Repeat views from the same account count once.'],
 ['How do I find friends nearby?','Open Search and choose Scan QR Code. Nearby discovery uses approximate location when both of you have it open. You can also scan a profile QR code.']
];
function Questions(){
  return <section id="faq" className="grid md:grid-cols-[2fr_3fr] gap-8 px-[6%] py-14 md:py-24">
    <h2 className="text-5xl lg:text-7xl tracking-tight font-bold">Good to<br/><span className="text-[#a3afff]">know.</span></h2>
    <div>{questions.map(([q,a])=><details key={q} className="group border-b border-white/20">
      <summary className="cursor-pointer list-none flex items-center justify-between gap-4 py-5 text-lg lg:text-xl font-semibold">{q}<Plus className="shrink-0 transition-transform group-open:rotate-45"/></summary>
      <p className="pb-6 text-indigo-100/80 leading-relaxed max-w-xl">{a}</p>
    </details>)}</div>
  </section>
}

function Scene({onEnterAuth,select}:LandingPageProps & {select:(n:number)=>void}){
  const video=useRef<HTMLVideoElement>(null);
  const visible=useInView(video,{amount:.25});
  const reduce=useReducedMotion();
  const [playing,setPlaying]=useState(false);
  const [manual,setManual]=useState(false);
  useEffect(()=>{
    const el=video.current;
    if(!el)return;
    if(!visible)el.pause();
    else if(!reduce&&!manual&&!el.ended)void el.play().catch(()=>{});
  },[visible,reduce,manual]);
  const link='block w-fit text-sm md:text-base hover:underline underline-offset-4 text-left';
  return <footer className="relative isolate min-h-[92svh] overflow-hidden bg-[#1a3176] px-[6%] py-12 md:py-20 flex flex-col justify-between gap-40">
    <video ref={video} playsInline muted preload="none" poster="/landing/af6deff1-d678-4dc6-ae24-2880b16cdb20.jpg"
      onPlaying={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)}
      className="absolute inset-0 w-full h-full object-cover object-bottom -z-20">
      <source media="(max-width: 760px)" src="/landing/15017aa7-135b-471f-a8a1-42a208bc61b2.mp4"/>
      <source src="/landing/abdab52e-bb1b-477d-ae7c-26c5f8915433.mp4"/>
    </video>
    <div className="absolute inset-0 -z-10 bg-gradient-to-b from-[#020319]/85 via-[#020319]/30 to-[#020319]/50"/>
    <div className="grid grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1fr] gap-8">
      <div className="col-span-2 md:col-span-1">
        <a className="flex items-center gap-3 text-4xl font-bold tracking-tight" href="#hero"><ChitChatLogo className="size-9"/>ChitChat</a>
        <p className="mt-4 max-w-[23ch] text-indigo-50">A place for the people you want to hear from.</p>
      </div>
      {['Explore','Features','Account'].map((label,i)=><motion.nav key={label} aria-label={label} initial={reduce?false:{opacity:0,y:18}} whileInView={{opacity:1,y:0}} viewport={{once:true}} transition={{delay:i*.08}} className="space-y-3">
        <h3 className="text-xl font-bold mb-5">{label}</h3>
        {i===0?[['Overview','hero'],['Spaces','spaces'],['Call Studio','studio'],['FAQ','faq']].map(([t,id])=><a key={id} className={link} href={'#'+id}>{t}</a>):i===1?scenes.map(([t],idx)=><a key={t} className={link} href="#tour" onClick={()=>select(idx)}>{t}</a>):<><button className={link} onClick={()=>onEnterAuth('login')}>Sign in</button><button className={link} onClick={()=>onEnterAuth('signup')}>Get started</button></>}
      </motion.nav>)}
    </div>
    <div className="flex items-center gap-4 text-sm"><span className="mr-auto">© {new Date().getFullYear()} ChitChat</span>
      <button aria-label={playing?'Pause background':'Play background'} className="p-3 rounded-full border border-white/60" onClick={()=>{const el=video.current;if(!el)return;setManual(true);if(el.paused)void el.play().catch(()=>{});else el.pause();}}>{playing?<Pause size={18}/>:<Play size={18}/>}</button>
      <a href="#hero" aria-label="Back to top" className="p-3 rounded-full bg-white text-[#020319]"><ArrowUp size={18}/></a>
    </div>
  </footer>
}
