export function LogoMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="lm-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1f3a2e" /><stop offset="1" stopColor="#0f1e17" /></linearGradient>
        <linearGradient id="lm-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f2c46a" /><stop offset="1" stopColor="#c8692c" /></linearGradient>
        <clipPath id="lm-r"><rect width="512" height="512" rx="112" /></clipPath>
      </defs>
      <g clipPath="url(#lm-r)">
        <rect width="512" height="512" fill="url(#lm-sky)" />
        <circle cx="256" cy="226" r="100" fill="url(#lm-sun)" />
        <path d="M0 340 L150 228 L214 282 L292 192 L384 272 L512 196 L512 512 L0 512 Z" fill="#2c4d3d" />
        <path d="M0 380 L130 322 L230 362 L330 304 L512 358 L512 512 L0 512 Z" fill="#16291f" />
        <path d="M214 512 C 236 446, 262 404, 256 366 C 298 404, 304 452, 346 512 Z" fill="#f4efe6" />
      </g>
    </svg>
  );
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2 sm:gap-2.5">
      <span className="shrink-0"><LogoMark /></span>
      <span className={`min-w-0 leading-none ${light ? "text-sand-50" : "text-forest-900"}`}>
        <span className="block font-display text-[1rem] font-semibold tracking-tight min-[400px]:text-[1.2rem]">FreedomOnWheels</span>
        <span className={`block text-[0.62rem] font-semibold uppercase tracking-[0.32em] ${light ? "text-sand-200" : "text-sunset-700"}`}>Rentals</span>
      </span>
    </span>
  );
}

/** Original illustrated landscape used until authorised photography is supplied. */
export function HeroArt({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" className={className} role="img" aria-label="Illustration of a motorhome driving toward desert mountains at sunset">
      <defs>
        <linearGradient id="h-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1f2f3a" /><stop offset="0.38" stopColor="#7a5a5a" /><stop offset="0.62" stopColor="#e09358" /><stop offset="0.8" stopColor="#f3c27f" />
        </linearGradient>
        <radialGradient id="h-sun" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stopColor="#fff1c9" /><stop offset="0.6" stopColor="#f8d48d" /><stop offset="1" stopColor="#f8d48d" stopOpacity="0" /></radialGradient>
        <linearGradient id="h-road" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3a3330" /><stop offset="1" stopColor="#1d1a18" /></linearGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#h-sky)" />
      <circle cx="1060" cy="520" r="260" fill="url(#h-sun)" />
      <circle cx="1060" cy="520" r="92" fill="#fde7b5" />
      <g fill="#fff" opacity="0.5">
        <circle cx="210" cy="90" r="1.6" /><circle cx="420" cy="150" r="1.2" /><circle cx="640" cy="70" r="1.4" /><circle cx="300" cy="210" r="1" /><circle cx="1350" cy="110" r="1.5" /><circle cx="1480" cy="200" r="1" /><circle cx="900" cy="60" r="1.1" />
      </g>
      <path d="M0 560 L140 470 L260 520 L420 400 L560 500 L700 430 L860 520 L1000 470 L1180 540 L1320 450 L1460 510 L1600 460 L1600 900 L0 900Z" fill="#8a5e55" opacity="0.75" />
      <path d="M0 610 L180 540 L330 600 L520 520 L700 590 L900 540 L1100 610 L1300 550 L1600 620 L1600 900 L0 900Z" fill="#5d4a45" />
      <path d="M0 680 L240 630 L520 680 L800 640 L1080 690 L1360 650 L1600 690 L1600 900 L0 900Z" fill="#3b3a32" />
      <path d="M0 740 L1600 720 L1600 900 L0 900Z" fill="#2a2a24" />
      {/* road */}
      <path d="M560 900 C 760 820, 980 760, 1060 690 L1086 690 C 1040 770, 900 840, 860 900Z" fill="url(#h-road)" />
      <path d="M708 900 C 860 830, 1010 760, 1073 692" stroke="#f3c27f" strokeWidth="4" strokeDasharray="26 22" fill="none" opacity="0.8" />
      {/* joshua trees */}
      <g fill="#1d211b">
        <path d="M250 760 l6 -110 l-26 -30 l6 -6 l22 22 l2 -40 l8 0 l2 56 l22 -30 l6 6 l-26 36 l2 96z" />
        <path d="M1380 760 l5 -90 l-20 -24 l5 -5 l17 17 l2 -32 l7 0 l1 44 l18 -24 l5 5 l-21 29 l2 80z" />
        <path d="M120 780 l4 -60 l-14 -16 l4 -4 l12 12 l1 -22 l5 0 l1 30 l12 -16 l4 4 l-15 20 l1 52z" />
      </g>
      {/* class A motorhome */}
      <g transform="translate(1010 742) scale(0.72)">
        <ellipse cx="170" cy="96" rx="190" ry="14" fill="#000" opacity="0.35" />
        <path d="M10 20 Q10 0 30 0 L300 0 Q330 0 340 30 L352 70 Q356 84 342 84 L18 84 Q10 84 10 76Z" fill="#f4efe6" />
        <path d="M300 4 Q326 6 334 32 L344 64 L300 64Z" fill="#273640" />
        <rect x="40" y="18" width="70" height="24" rx="4" fill="#273640" />
        <rect x="130" y="18" width="110" height="24" rx="4" fill="#273640" />
        <path d="M10 52 L352 52 L356 62 L10 62Z" fill="#c8692c" />
        <path d="M10 64 L356 64 L358 70 L10 70Z" fill="#2c4d3d" />
        <circle cx="70" cy="86" r="17" fill="#1b1b1b" /><circle cx="70" cy="86" r="7" fill="#9aa3a0" />
        <circle cx="285" cy="86" r="17" fill="#1b1b1b" /><circle cx="285" cy="86" r="7" fill="#9aa3a0" />
        <rect x="350" y="70" width="8" height="6" rx="2" fill="#fde7b5" />
      </g>
    </svg>
  );
}

/** Brand illustration used where no owner photo exists yet. No "coming soon" text on public pages. */
export function RvPlaceholder({ label = "", className = "" }: { label?: string; className?: string }) {
  return (
    <div className={`relative flex items-end overflow-hidden bg-gradient-to-br from-forest-800 via-forest-700 to-sunset-600 ${className}`}>
      <svg viewBox="0 0 400 200" className="absolute inset-0 h-full w-full opacity-90" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <circle cx="300" cy="80" r="34" fill="#f8d48d" opacity="0.85" />
        <path d="M0 140 L80 100 L140 125 L220 85 L300 120 L400 95 L400 200 L0 200Z" fill="#16291f" opacity="0.6" />
        <g transform="translate(110 118)">
          <path d="M4 8 Q4 0 12 0 L150 0 Q164 0 168 14 L174 34 Q176 42 168 42 L8 42 Q4 42 4 38Z" fill="#f4efe6" />
          <path d="M150 2 Q162 3 166 15 L171 31 L150 31Z" fill="#273640" />
          <rect x="20" y="9" width="34" height="12" rx="2" fill="#273640" /><rect x="64" y="9" width="56" height="12" rx="2" fill="#273640" />
          <path d="M4 26 L172 26 L174 31 L4 31Z" fill="#c8692c" />
          <circle cx="36" cy="43" r="8" fill="#1b1b1b" /><circle cx="140" cy="43" r="8" fill="#1b1b1b" />
        </g>
      </svg>
      {label && <span className="relative m-3 rounded-full bg-black/45 px-3 py-1 text-xs font-medium text-white backdrop-blur">{label}</span>}
    </div>
  );
}
