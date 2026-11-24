import React, { useRef, useState, useEffect } from 'react';
import { motion, useScroll, useTransform, useInView, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Waves,
  Star,
  Zap,
  Orbit,
  Gem,
  MessageCircle,
  Video,
  Users,
  Shield,
  Calendar,
  FolderKanban,
  ArrowRight,
  Check,
  Globe,
  Heart,
  Cpu,
  Layers,
  Lock,
  Activity,
  CheckCircle2,
} from 'lucide-react';
import gsap from 'gsap';

interface LandingPageProps {
  onEnterAuth: (initialMode?: 'login' | 'signup') => void;
}

const navLinks = ['Home', 'Spaces', 'Stories', 'Moments', 'Connect'];

const row1Logos = [
  { icon: Sparkles, name: 'Prism' },
  { icon: Waves, name: 'Cascade' },
  { icon: Star, name: 'Pinnacle' },
  { icon: Sparkles, name: 'Prism' },
  { icon: Waves, name: 'Cascade' },
  { icon: Star, name: 'Pinnacle' },
];

const row2Logos = [
  { icon: Zap, name: 'Impulse' },
  { icon: Orbit, name: 'Nexus' },
  { icon: Gem, name: 'Radiant' },
  { icon: Zap, name: 'Impulse' },
  { icon: Orbit, name: 'Nexus' },
  { icon: Gem, name: 'Radiant' },
];

const statsData = [
  { value: '500K+', label: 'Active Moments' },
  { value: '25+', label: 'Global Hubs' },
  { value: '12M', label: 'Daily Messages' },
  { value: '99%', label: 'Member Joy' },
];

const revealParagraph =
  'We craft refined digital spaces that merge remarkable design, effortless connection, and expressive storytelling. Every conversation is designed for the closeness it delivers, not merely the screen it occupies.';



const showcaseSpaces = [
  {
    title: 'Close Friends & Stories',
    subtitle: 'Everyday Visual Moments',
    image:
      'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=900&q=80',
    tag: 'Social Lounge',
  },
  {
    title: 'Creative Studio Rooms',
    subtitle: 'Live Video & Screen Collaboration',
    image:
      'https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=900&q=80',
    tag: 'Voice & Video',
  },
  {
    title: 'Private Community Channels',
    subtitle: 'Curated Groups & Events',
    image:
      'https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?auto=format&fit=crop&w=900&q=80',
    tag: 'Communities',
  },
];

const testimonials = [
  {
    quote:
      'ChitChat brought our entire creative circle, daily stories, and project calls into one gorgeous cosmic space.',
    author: 'Elena Rostova',
    role: 'Creative Director',
    avatar: '/default_avatar.svg',
  },
  {
    quote:
      'Switching from scattered apps to ChitChat made catching up with close friends and running team sprints feel natural.',
    author: 'Marcus Vance',
    role: 'Product Lead',
    avatar: '/default_avatar.svg',
  },
  {
    quote:
      'The purple aesthetic, instant voice lounges, and shared whiteboards are unmatched in speed and clarity.',
    author: 'Sora Takahashi',
    role: 'Design Architect',
    avatar: '/default_avatar.svg',
  },
];

function ScrollChar({
  char,
  index,
  total,
  scrollYProgress,
}: {
  char: string;
  index: number;
  total: number;
  scrollYProgress: any;
}) {
  const pos = index / total;
  const start = Math.max(0, pos - 0.01);
  const end = Math.min(1, pos + 0.01);
  const opacity = useTransform(scrollYProgress, [start, end], [0.25, 1]);

  return (
    <motion.span style={{ opacity }} className="inline">
      {char}
    </motion.span>
  );
}

export const LandingPage: React.FC<LandingPageProps> = ({ onEnterAuth }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [previewTab, setPreviewTab] = useState<'feed' | 'calls' | 'messages' | 'vault'>('feed');
  const bentoContainerRef = useRef<HTMLDivElement>(null);

  // GSAP entrance animations
  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.gsap-hero-badge',
        { opacity: 0, y: 20 },
        { opacity: 1, y: 0, duration: 1, ease: 'power3.out', delay: 0.2 }
      );
    }, bentoContainerRef);
    return () => ctx.revert();
  }, []);

  // Section 2: Hero Parallax
  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const bgY = useTransform(heroScroll, [0, 1], ['0%', '8%']);

  // Section 3: Mountain Wrapper Parallax
  const mountainWrapperRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress: mountainScroll } = useScroll({
    target: mountainWrapperRef,
    offset: ['start start', 'end end'],
  });
  const mountainY = useTransform(mountainScroll, [0, 1], ['0%', '-20%']);

  // Section 5: Text Fill Section
  const textFillRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress: textFillScroll } = useScroll({
    target: textFillRef,
    offset: ['start 0.8', 'end 0.2'],
  });

  // Section 7: Stats Section InView
  const statsRef = useRef<HTMLDivElement>(null);
  const statsInView = useInView(statsRef, { once: true, margin: '-100px' });

  const chars = revealParagraph.split('');

  const ctaButtonStyle: React.CSSProperties = {
    background:
      'linear-gradient(180deg, rgba(255,255,255,0) 30%, rgba(255,255,255,0.10) 76%), radial-gradient(ellipse at 50% 100%, rgba(255,255,255,0.7) 0%, transparent 100%), #BEC7FF',
  };

  return (
    <div
      ref={bentoContainerRef}
      className="min-h-screen w-full bg-brand-dark text-white selection:bg-brand-blue selection:text-brand-dark"
    >
      {/* Section 1: Navbar (fixed, centered, floating pill) */}
      <header className="fixed top-0 left-0 right-0 z-[60] flex justify-center px-4 pt-4 md:pt-6">
        <nav className="flex items-center justify-between gap-4 md:gap-8 lg:gap-20 rounded-full bg-[#312D7C]/40 backdrop-blur-[15px] px-4 py-3 border border-white/10 shadow-2xl">
          {/* Logo & Brand Name */}
          <a
            href="#home"
            className="flex items-center gap-2 focus:outline-none"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            <svg
              viewBox="0 0 256 256"
              className="h-6 w-6 md:h-7 md:w-7 fill-white shrink-0"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path d="M 228 0 C 172.772 0 128 44.772 128 100 L 128 0 L 0 0 L 0 28 C 0 83.228 44.772 128 100 128 L 0 128 L 0 256 L 28 256 C 83.228 256 128 211.228 128 156 L 128 256 L 256 256 L 256 228 C 256 172.772 211.228 128 156 128 L 256 128 L 256 0 Z" />
            </svg>
            <span className="text-base md:text-xl font-medium text-white whitespace-nowrap">
              ChitChat
            </span>
          </a>

          {/* Desktop Nav Links */}
          <div className="hidden md:flex items-center gap-6 text-sm">
            {navLinks.map((link, idx) => (
              <button
                key={link}
                onClick={() => {
                  if (link === 'Connect') {
                    onEnterAuth('login');
                  } else {
                    const el = document.getElementById(link.toLowerCase());
                    if (el) el.scrollIntoView({ behavior: 'smooth' });
                  }
                }}
                className={`transition-colors duration-200 ${
                  idx === 0
                    ? 'text-white font-medium'
                    : 'text-[#B6B8C3] hover:text-white'
                }`}
              >
                {link}
              </button>
            ))}
          </div>

          {/* CTA Button */}
          <div className="hidden md:flex items-center gap-2">
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onEnterAuth('login')}
              style={ctaButtonStyle}
              className="rounded-full border border-white/80 px-6 py-2 text-[15px] font-medium text-brand-navy/80 drop-shadow-sm transition-transform"
            >
              Get in touch
            </motion.button>
          </div>

          {/* Mobile Animated Hamburger */}
          <button
            type="button"
            aria-label="Toggle Menu"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="flex md:hidden flex-col justify-center items-center w-9 h-9 rounded-full bg-white/10 border border-white/20 gap-1.5"
          >
            <motion.span
              animate={
                mobileMenuOpen ? { rotate: 45, y: 6 } : { rotate: 0, y: 0 }
              }
              className="w-4 h-0.5 bg-white block rounded-full"
            />
            <motion.span
              animate={mobileMenuOpen ? { opacity: 0 } : { opacity: 1 }}
              className="w-4 h-0.5 bg-white block rounded-full"
            />
            <motion.span
              animate={
                mobileMenuOpen ? { rotate: -45, y: -6 } : { rotate: 0, y: 0 }
              }
              className="w-4 h-0.5 bg-white block rounded-full"
            />
          </button>
        </nav>
      </header>

      {/* Mobile Fullscreen Overlay */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-brand-dark/95 backdrop-blur-xl flex flex-col items-center justify-center gap-8 px-6 md:hidden"
          >
            {navLinks.map((link, idx) => (
              <motion.button
                key={link}
                initial={{ opacity: 0, y: 20, filter: 'blur(8px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: 10, filter: 'blur(4px)' }}
                transition={{ delay: idx * 0.08, duration: 0.4 }}
                onClick={() => {
                  setMobileMenuOpen(false);
                  onEnterAuth('login');
                }}
                className="text-3xl font-medium text-white hover:text-brand-blue transition-colors"
              >
                {link}
              </motion.button>
            ))}

            <motion.button
              initial={{ opacity: 0, y: 20, filter: 'blur(8px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ delay: navLinks.length * 0.08, duration: 0.4 }}
              onClick={() => {
                setMobileMenuOpen(false);
                onEnterAuth('login');
              }}
              style={ctaButtonStyle}
              className="mt-4 rounded-full border border-white/80 px-8 py-3 text-lg font-medium text-brand-navy/80 drop-shadow-sm"
            >
              Get in touch
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Section 2: Hero (full viewport height, parallax layers) */}
      <section
        id="home"
        ref={heroRef}
        className="relative h-screen w-full overflow-hidden z-10"
      >
        {/* Layer 1 (z-0) - Sky background */}
        <motion.div style={{ y: bgY }} className="absolute inset-0 z-0">
          <img
            src="https://soft-zoom-63098134.figma.site/_assets/v11/7af55796a90a26e2d57c9fa2a48815874023cff0.png"
            alt="Cosmic Sky Background"
            className="h-[120%] w-full object-cover"
          />
        </motion.div>

        {/* Layer 2 (z-10) - Title text */}
        <div className="relative z-10 flex justify-center pt-[22vh] md:pt-32 lg:pt-36 pointer-events-none select-none">
          <h1
            style={{
              backgroundImage: 'linear-gradient(to bottom, #A8B4FF, #FFFFFF)',
            }}
            className="text-[clamp(3rem,14vw,14rem)] font-semibold leading-none whitespace-nowrap bg-clip-text text-transparent mix-blend-lighten"
          >
            Chit&nbsp;&nbsp;Chat
          </h1>
        </div>

        {/* Layer 3 (z-20) - Subtexts */}
        <div className="absolute inset-0 z-20 pointer-events-none">
          <p className="hidden md:block absolute left-6 top-[200px] md:left-12 md:top-[320px] lg:left-24 text-lg md:text-[22px] md:leading-6 font-medium text-white/70 mix-blend-overlay">
            Elegance Above the Skyline
          </p>
          <p className="hidden md:block absolute right-6 top-[200px] md:right-12 md:top-[320px] lg:right-24 text-lg md:text-[22px] md:leading-6 font-medium text-white mix-blend-overlay">
            Your Social Universe Starts Here
          </p>
        </div>

        {/* Layer 4 (z-30) - Building image (overlaps text) */}
        <motion.div
          style={{ y: bgY }}
          className="absolute inset-0 z-30 pointer-events-none"
        >
          <img
            src="https://soft-zoom-63098134.figma.site/_assets/v11/644aba5492aa8bd5756bc5c6d65255d577b1aaf3.png"
            alt="Foreground Architecture"
            className="h-[120%] w-full object-cover"
          />
        </motion.div>
      </section>

      {/* Section 3: Mountain Background + Content (overlaps hero by -25vh) */}
      <div
        ref={mountainWrapperRef}
        className="relative z-40 -mt-[25vh] overflow-hidden"
      >
        {/* Mountain image in background with separate parallax */}
        <motion.div
          style={{ y: mountainY }}
          className="absolute -top-[10vh] left-0 right-0 bottom-0 z-0 pointer-events-none"
        >
          <img
            src="https://soft-zoom-63098134.figma.site/_assets/v11/3d8fdaf726b804c1299840860af873a910ce1571.png"
            alt="Mountain Landscape"
            className="h-[120%] w-full object-cover object-top"
          />
        </motion.div>

        {/* Section 4: Content Section (inside mountain wrapper) */}
        <div className="relative z-10 pt-24 sm:pt-32 md:pt-40">
          {/* Description block */}
          <div className="flex flex-col items-center justify-center px-5 sm:px-6 py-16 md:py-32">
            <p
              style={{ textShadow: '2px 4px 26px rgba(0, 0, 0, 0.56)' }}
              className="max-w-[600px] text-sm sm:text-base md:text-lg font-medium text-white/90 leading-relaxed text-center"
            >
              Explore distinguished communities, iconic conversations, and
              meticulously curated spaces across the world&apos;s most vibrant
              circles.
            </p>
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onEnterAuth('login')}
              style={ctaButtonStyle}
              className="mt-6 sm:mt-7 rounded-full border border-white/80 px-8 sm:px-10 py-2.5 sm:py-3 text-base sm:text-lg font-medium text-brand-navy/80 drop-shadow-sm transition-transform"
            >
              Get in touch
            </motion.button>
          </div>

          {/* Section 5: Text Fill Section (scroll-driven character reveal) */}
          <div
            ref={textFillRef}
            className="max-w-[820px] mx-auto px-5 sm:px-6 pb-16 sm:pb-24 pt-8 sm:pt-12 md:px-12"
          >
            <p className="text-xl sm:text-2xl md:text-[40px] md:leading-[48px] text-center leading-snug tracking-tight font-medium text-white">
              {chars.map((char, index) => (
                <ScrollChar
                  key={index}
                  char={char}
                  index={index}
                  total={chars.length}
                  scrollYProgress={textFillScroll}
                />
              ))}
            </p>
          </div>

          {/* Section 6: Logo Marquee (infinite scroll) */}
          <div className="max-w-[820px] mx-auto py-4 sm:py-6 overflow-hidden space-y-4">
            {/* Row 1 (left to right) */}
            <div className="flex overflow-hidden">
              <div className="flex animate-marquee gap-8 sm:gap-12 shrink-0 pr-8 sm:pr-12">
                {[...row1Logos, ...row1Logos].map((item, idx) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={`r1-${idx}`}
                      className="flex items-center gap-2.5 shrink-0"
                    >
                      <Icon className="h-4 w-4 sm:h-5 sm:w-5 text-white/80" />
                      <span className="text-sm sm:text-base font-medium text-white/90 whitespace-nowrap">
                        {item.name}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Row 2 (right to left) */}
            <div className="flex overflow-hidden">
              <div className="flex animate-marquee-reverse gap-8 sm:gap-12 shrink-0 pr-8 sm:pr-12">
                {[...row2Logos, ...row2Logos].map((item, idx) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={`r2-${idx}`}
                      className="flex items-center gap-2.5 shrink-0"
                    >
                      <Icon className="h-4 w-4 sm:h-5 sm:w-5 text-white/80" />
                      <span className="text-sm sm:text-base font-medium text-white/90 whitespace-nowrap">
                        {item.name}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section 7: Stats Section */}
          <div
            ref={statsRef}
            className="relative px-5 sm:px-6 py-16 md:py-32 mt-20"
          >
            {/* White gradient overlay on top */}
            <div className="absolute -top-[400px] left-0 right-0 bottom-0 bg-gradient-to-b from-transparent via-white/60 to-white pointer-events-none z-0" />

            <div className="relative z-10">
              <h2 className="text-2xl md:text-[40px] md:leading-[44px] font-medium text-brand-navy text-center mb-10 sm:mb-16">
                Only the proven results here
              </h2>

              <div className="grid grid-cols-2 md:flex items-center justify-center max-w-5xl mx-auto gap-y-10">
                {statsData.map((stat, idx) => (
                  <React.Fragment key={stat.label}>
                    <motion.div
                      initial={{ opacity: 0, y: 30 }}
                      animate={
                        statsInView
                          ? { opacity: 1, y: 0 }
                          : { opacity: 0, y: 30 }
                      }
                      transition={{
                        delay: idx * 0.15,
                        duration: 0.6,
                        ease: 'easeOut',
                      }}
                      className="flex flex-col items-center justify-center flex-1 px-2"
                    >
                      <span className="text-4xl sm:text-5xl md:text-[64px] md:leading-[76px] font-semibold text-brand-navy">
                        {stat.value}
                      </span>
                      <span className="text-sm sm:text-base md:text-xl font-medium text-brand-navy/70 text-center mt-1">
                        {stat.label}
                      </span>
                    </motion.div>

                    {idx < statsData.length - 1 && (
                      <div className="hidden md:block h-[80px] w-px bg-brand-navy/20 mx-8 lg:mx-12 shrink-0" />
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>



      {/* Section 9: Interactive Spaces Showcase */}
      <section
        id="spaces"
        className="relative z-40 bg-[#08061F] py-24 sm:py-32 px-5 sm:px-8 border-t border-white/10"
      >
        <div className="max-w-6xl mx-auto space-y-14">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="space-y-3">
              <span className="text-xs font-semibold uppercase tracking-widest text-brand-blue">
                Curated Experiences
              </span>
              <h2 className="text-3xl sm:text-5xl font-semibold text-white">
                Spaces built for every circle
              </h2>
            </div>
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onEnterAuth('login')}
              style={ctaButtonStyle}
              className="self-start md:self-auto rounded-full border border-white/80 px-7 py-3 text-sm font-semibold text-brand-navy/90"
            >
              Launch Your Space
            </motion.button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
            {showcaseSpaces.map((sp) => (
              <motion.div
                key={sp.title}
                whileHover={{ y: -8 }}
                onClick={() => onEnterAuth('login')}
                className="group cursor-pointer rounded-3xl overflow-hidden bg-[#171336] border border-white/10 hover:border-brand-blue/50 shadow-2xl flex flex-col"
              >
                <div className="relative h-64 overflow-hidden">
                  <img
                    src={sp.image}
                    alt={sp.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#171336] via-transparent to-transparent" />
                  <span className="absolute top-4 left-4 px-3 py-1 rounded-full bg-brand-dark/80 backdrop-blur-md border border-white/15 text-xs font-medium text-brand-blue">
                    {sp.tag}
                  </span>
                </div>
                <div className="p-6 space-y-1.5">
                  <div className="text-xs text-[#B6B8C3]">{sp.subtitle}</div>
                  <h3 className="text-xl font-semibold text-white flex items-center justify-between">
                    <span>{sp.title}</span>
                    <ArrowRight className="w-4 h-4 text-brand-blue group-hover:translate-x-1 transition-transform" />
                  </h3>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 10: Community Stories & Testimonials */}
      <section
        id="stories"
        className="relative z-40 bg-gradient-to-b from-[#08061F] via-[#17113A] to-brand-dark py-24 sm:py-32 px-5 sm:px-8 border-t border-white/10"
      >
        <div className="max-w-6xl mx-auto space-y-14">
          <div className="text-center max-w-xl mx-auto space-y-3">
            <span className="text-xs font-semibold uppercase tracking-widest text-brand-blue">
              Loved by Creators &amp; Friends
            </span>
            <h2 className="text-3xl sm:text-4xl font-semibold text-white">
              Moments shared across ChitChat
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {testimonials.map((item) => (
              <div
                key={item.author}
                className="rounded-3xl bg-[#21194A]/50 backdrop-blur-xl border border-white/10 p-7 flex flex-col justify-between space-y-6"
              >
                <p className="text-base text-white/90 leading-relaxed">
                  &ldquo;{item.quote}&rdquo;
                </p>
                <div className="flex items-center gap-3 pt-4 border-t border-white/10">
                  <img
                    src={item.avatar}
                    alt={item.author}
                    className="w-11 h-11 rounded-full bg-brand-navy border border-brand-blue/40"
                  />
                  <div>
                    <div className="text-sm font-semibold text-white">
                      {item.author}
                    </div>
                    <div className="text-xs text-[#B6B8C3]">{item.role}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 11: Interactive Live Experience Studio */}
      <section className="relative z-40 bg-[#060417] py-24 sm:py-32 px-5 sm:px-8 border-t border-white/10 overflow-hidden">
        <div className="max-w-6xl mx-auto space-y-12">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <span className="text-xs font-semibold uppercase tracking-widest text-brand-blue flex items-center justify-center gap-1.5">
              <Layers className="w-3.5 h-3.5" /> Interactive Studio
            </span>
            <h2 className="text-3xl sm:text-5xl font-semibold text-white tracking-tight">
              Experience ChitChat in action
            </h2>
            <p className="text-sm sm:text-base text-[#B6B8C3]">
              Switch between our core creative interfaces to see how conversations, media, and rooms connect in real time.
            </p>
          </div>

          {/* Interactive Navigation Pills */}
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
            {[
              { id: 'feed', label: 'Social Feed & Stories', icon: Heart },
              { id: 'calls', label: 'Voice & Video Lounges', icon: Video },
              { id: 'messages', label: 'Direct & Ephemeral Messaging', icon: MessageCircle },
              { id: 'vault', label: 'Cloud Vault & Tasks', icon: FolderKanban },
            ].map((tab) => {
              const TabIcon = tab.icon;
              const isActive = previewTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setPreviewTab(tab.id as any)}
                  className={`flex items-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold transition-all ${
                    isActive
                      ? 'bg-brand-blue text-brand-dark shadow-lg shadow-brand-blue/20 scale-105'
                      : 'bg-white/5 hover:bg-white/10 text-[#B6B8C3] hover:text-white border border-white/10'
                  }`}
                >
                  <TabIcon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Interactive Stage Preview Card */}
          <div className="rounded-3xl bg-[#141033]/90 border border-white/15 p-6 sm:p-10 shadow-2xl backdrop-blur-2xl">
            {previewTab === 'feed' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
                <div className="md:col-span-5 space-y-4">
                  <span className="px-3 py-1 rounded-full bg-pink-500/15 border border-pink-500/30 text-pink-300 text-xs font-bold uppercase tracking-wider">
                    24h Ephemeral Stories &amp; Carousels
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-semibold text-white">
                    Share moments with your close friends
                  </h3>
                  <p className="text-sm text-[#B6B8C3] leading-relaxed">
                    Post multi-image carousels, react with floating hearts, explore 24-hour video stories, and engage in real-time comment threads.
                  </p>
                  <button
                    onClick={() => onEnterAuth('login')}
                    className="px-6 py-2.5 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5"
                  >
                    Open Live Feed <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="md:col-span-7 rounded-2xl overflow-hidden border border-white/15 shadow-2xl bg-black/40">
                  <img
                    src="https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80"
                    alt="Social Feed Preview"
                    className="w-full h-80 object-cover"
                  />
                  <div className="p-4 bg-[#1A1442] flex items-center justify-between text-xs text-white">
                    <div className="flex items-center gap-2">
                      <Heart className="w-4 h-4 text-pink-500 fill-pink-500" />
                      <span className="font-semibold">Real-time Post Reactions</span>
                    </div>
                    <span className="text-brand-blue">#CosmicVibes #RealtimeChitChat</span>
                  </div>
                </div>
              </div>
            )}

            {previewTab === 'calls' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
                <div className="md:col-span-5 space-y-4">
                  <span className="px-3 py-1 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-300 text-xs font-bold uppercase tracking-wider">
                    Low-Latency Audio &amp; Video Lounges
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-semibold text-white">
                    Jump into voice lounges with zero setup
                  </h3>
                  <p className="text-sm text-[#B6B8C3] leading-relaxed">
                    Crystal-clear WebRTC audio with active speaker highlighting, interactive reactions, and 1080p screen sharing.
                  </p>
                  <button
                    onClick={() => onEnterAuth('login')}
                    className="px-6 py-2.5 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5"
                  >
                    Join a Voice Lounge <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="md:col-span-7 rounded-2xl overflow-hidden border border-white/15 shadow-2xl bg-black/40">
                  <img
                    src="https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=1200&q=80"
                    alt="Video Lounge Preview"
                    className="w-full h-80 object-cover"
                  />
                  <div className="p-4 bg-[#1A1442] flex items-center justify-between text-xs text-white">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span className="font-semibold">Cosmic Devs Lounge · 8 Active Speakers</span>
                    </div>
                    <span className="text-emerald-400 font-bold">HD Live</span>
                  </div>
                </div>
              </div>
            )}

            {previewTab === 'messages' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
                <div className="md:col-span-5 space-y-4">
                  <span className="px-3 py-1 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-300 text-xs font-bold uppercase tracking-wider">
                    Instant Messaging &amp; Communities
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-semibold text-white">
                    Private encrypted chats with custom reactions
                  </h3>
                  <p className="text-sm text-[#B6B8C3] leading-relaxed">
                    Direct messages with read receipts, typing indicators, rich file attachments, and secret expiring messages.
                  </p>
                  <button
                    onClick={() => onEnterAuth('login')}
                    className="px-6 py-2.5 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5"
                  >
                    Start Chatting <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="md:col-span-7 rounded-2xl overflow-hidden border border-white/15 shadow-2xl bg-black/40">
                  <img
                    src="https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&q=80"
                    alt="Messaging Preview"
                    className="w-full h-80 object-cover"
                  />
                  <div className="p-4 bg-[#1A1442] flex items-center justify-between text-xs text-white">
                    <div className="flex items-center gap-2">
                      <MessageCircle className="w-4 h-4 text-brand-blue" />
                      <span className="font-semibold">Sub-second Real-Time WebSocket Delivery</span>
                    </div>
                    <span className="text-brand-blue font-bold">Active</span>
                  </div>
                </div>
              </div>
            )}

            {previewTab === 'vault' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
                <div className="md:col-span-5 space-y-4">
                  <span className="px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold uppercase tracking-wider">
                    Cloud Storage &amp; Workspace Hub
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-semibold text-white">
                    Shared team drive, notes, and Kanban boards
                  </h3>
                  <p className="text-sm text-[#B6B8C3] leading-relaxed">
                    Store high-resolution media, organize group tasks across visual Kanban columns, and collaborate on shared notes.
                  </p>
                  <button
                    onClick={() => onEnterAuth('login')}
                    className="px-6 py-2.5 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5"
                  >
                    Open Workspaces <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="md:col-span-7 rounded-2xl overflow-hidden border border-white/15 shadow-2xl bg-black/40">
                  <img
                    src="https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?auto=format&fit=crop&w=1200&q=80"
                    alt="Vault Preview"
                    className="w-full h-80 object-cover"
                  />
                  <div className="p-4 bg-[#1A1442] flex items-center justify-between text-xs text-white">
                    <div className="flex items-center gap-2">
                      <FolderKanban className="w-4 h-4 text-amber-400" />
                      <span className="font-semibold">Collaborative Canvas &amp; Cloud Storage</span>
                    </div>
                    <span className="text-amber-400 font-bold">500MB Free</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section 12: High-Performance Cosmic Architecture */}
      <section className="relative z-40 bg-gradient-to-b from-[#060417] via-[#100C2E] to-brand-dark py-24 sm:py-32 px-5 sm:px-8 border-t border-white/10">
        <div className="max-w-6xl mx-auto space-y-14">
          <div className="text-center max-w-xl mx-auto space-y-3">
            <span className="text-xs font-semibold uppercase tracking-widest text-brand-blue flex items-center justify-center gap-1.5">
              <Activity className="w-3.5 h-3.5" /> Performance &amp; Security
            </span>
            <h2 className="text-3xl sm:text-5xl font-semibold text-white tracking-tight">
              Engineered for absolute reliability
            </h2>
            <p className="text-sm sm:text-base text-[#B6B8C3]">
              Built with an uncompromising standard of privacy, low latency, and distributed resilience.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                icon: Activity,
                title: '< 20ms Latency',
                desc: 'Sub-second real-time delivery with persistent WebSocket channels.',
              },
              {
                icon: Lock,
                title: 'Persistent Session Lock',
                desc: 'JWT refresh token rotation and verified single-device sign-in.',
              },
              {
                icon: Cpu,
                title: 'High-Speed Cloud Storage',
                desc: 'Reliable, high-performance storage for all authentic profiles, posts, and feeds.',
              },
              {
                icon: Shield,
                title: 'Passwordless Magic Link',
                desc: 'Instant sign-in links dispatched right to your inbox with zero hassle.',
              },
            ].map((card, i) => {
              const CardIcon = card.icon;
              return (
                <div
                  key={i}
                  className="rounded-3xl bg-[#1C1645]/50 border border-white/10 p-6 space-y-3 backdrop-blur-xl hover:border-brand-blue/50 transition-colors shadow-xl"
                >
                  <div className="w-10 h-10 rounded-2xl bg-brand-blue/15 border border-brand-blue/30 flex items-center justify-center text-brand-blue">
                    <CardIcon className="w-5 h-5" />
                  </div>
                  <h4 className="text-base font-bold text-white">{card.title}</h4>
                  <p className="text-xs text-[#B6B8C3] leading-relaxed">{card.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 11: Final Call To Action & Footer */}
      <footer className="relative z-40 bg-brand-dark pt-20 pb-12 px-5 sm:px-8 border-t border-white/10">
        <div className="max-w-5xl mx-auto rounded-3xl bg-gradient-to-r from-[#271C40] via-[#312D7C] to-[#271C40] border border-white/15 p-10 sm:p-16 text-center space-y-6 shadow-2xl mb-16">
          <h2 className="text-3xl sm:text-5xl font-semibold text-white">
            Ready to join ChitChat?
          </h2>
          <p className="text-sm sm:text-base text-white/80 max-w-lg mx-auto">
            See everyday moments from your close friends, jump into live voice and video lounges, and message anyone in real time.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onEnterAuth('login')}
              style={ctaButtonStyle}
              className="rounded-full border border-white/80 px-9 py-3.5 text-base font-semibold text-brand-navy/90 shadow-xl"
            >
              Log in to ChitChat
            </motion.button>
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onEnterAuth('signup')}
              className="rounded-full border border-white/30 bg-white/10 hover:bg-white/15 px-9 py-3.5 text-base font-medium text-white"
            >
              Create new account
            </motion.button>
          </div>
        </div>

        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#B6B8C3] border-t border-white/10 pt-8">
          <div className="flex items-center gap-2">
            <svg
              viewBox="0 0 256 256"
              className="h-5 w-5 fill-white"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path d="M 228 0 C 172.772 0 128 44.772 128 100 L 128 0 L 0 0 L 0 28 C 0 83.228 44.772 128 100 128 L 0 128 L 0 256 L 28 256 C 83.228 256 128 211.228 128 156 L 128 256 L 256 256 L 256 228 C 256 172.772 211.228 128 156 128 L 256 128 L 256 0 Z" />
            </svg>
            <span className="font-semibold text-white">ChitChat</span>
          </div>
          <div className="flex flex-wrap justify-center gap-5">
            <span>About</span>
            <span>Blog</span>
            <span>Jobs</span>
            <span>Help</span>
            <span>Privacy</span>
            <span>Terms</span>
            <span>Locations</span>
          </div>
          <div>© 2026 ChitChat</div>
        </div>
      </footer>
    </div>
  );
};
