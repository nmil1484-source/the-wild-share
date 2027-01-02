/** Mountains, a lake, a tent and a kayak, along the bottom of the home page's banner */
export default function HeroScene() {
  return (
    <svg aria-hidden="true" viewBox="0 0 1440 420" preserveAspectRatio="xMidYMax slice" className="absolute inset-0 h-full w-full">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#065f46" /><stop offset=".55" stopColor="#0d9488" /><stop offset="1" stopColor="#fbbf74" /></linearGradient>
        <linearGradient id="lake" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a9d8f" /><stop offset="1" stopColor="#064e3b" /></linearGradient>
      </defs>
      <rect width="1440" height="420" fill="url(#sky)" />
      <circle cx="1090" cy="215" r="44" fill="#fde7c2" />
      <path d="M0 290 L150 180 L240 235 L390 120 L520 225 L640 165 L800 270 L940 190 L1060 260 L1210 140 L1330 225 L1440 170 V420 H0Z" fill="#0f766e" opacity=".55" />
      <path d="M390 120 L350 151 L378 158 L396 148 L416 162 L434 156Z M1210 140 L1172 172 L1198 176 L1214 164 L1232 176 L1254 165Z" fill="#ecfdf5" opacity=".8" />
      <path d="M0 325 L120 255 L260 310 L420 235 L600 315 L760 260 L930 320 L1100 250 L1270 315 L1440 255 V420 H0Z" fill="#065f46" opacity=".8" />
      <rect y="335" width="1440" height="85" fill="url(#lake)" />
      <path d="M1000 352 h180 M1040 364 h100 M1060 376 h60" stroke="#fde7c2" strokeWidth="3" strokeLinecap="round" opacity=".55" />
      <path d="M0 345 Q170 318 400 358 Q460 372 500 420 H0Z" fill="#022c22" />
      {[30, 75, 112, 330, 372].map((x, index) => (
        <path key={x} d={`M${x} ${262 + index % 2 * 14} l-20 40 h11 l-17 34 h52 l-17 -34 h11Z`} fill="#022c22" />
      ))}
      <path d="M165 352 L222 288 L282 352Z" fill="#f59e0b" />
      <path d="M222 288 L208 352 H240Z" fill="#7c2d12" />
      <path d="M690 378 Q780 396 870 378 Q780 364 690 378Z" fill="#f97316" />
      <path d="M772 374 Q768 346 782 346 Q796 346 792 374Z" fill="#022c22" />
      <circle cx="782" cy="338" r="8" fill="#022c22" />
      <path d="M742 346 L824 372" stroke="#fde7c2" strokeWidth="4" strokeLinecap="round" />
    </svg>
  )
}
