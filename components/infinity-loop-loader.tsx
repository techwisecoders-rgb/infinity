"use client";

import { useEffect, useState } from "react";

const SPLASH_DURATION_MS = 1000;

/** Splash is pointless (and delays perceived load) when already offline. */
function shouldShowSplash(): boolean {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine !== false;
}

// One-shot mount guard: the splash timer/listener must arm exactly once per
// page load. Reading this does not re-run the effect when `visible` flips.
let splashArmed = false;

export default function InfinityLoopLoader() {
  // Initialized from the environment instead of flipping state in an effect.
  const [visible, setVisible] = useState<boolean>(shouldShowSplash);

  useEffect(() => {
    if (splashArmed) return;
    splashArmed = true;

    const handleOffline = () => {
      setVisible(false);
    };

    window.addEventListener("offline", handleOffline);
    const timer = window.setTimeout(() => {
      setVisible(false);
    }, SPLASH_DURATION_MS);

    return () => {
      window.removeEventListener("offline", handleOffline);
      window.clearTimeout(timer);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      id="infinityLoopSplashOverlay"
      className="infinity-loop-splash-overlay"
      role="status"
      aria-label="Loading"
    >
      <svg
        className="infinity-loader"
        viewBox="0 0 1024 731"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Loading"
      >
        <defs>
          <linearGradient id="grad-orange" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ff6d00" />
            <stop offset="40%" stopColor="#ea580c" />
            <stop offset="75%" stopColor="#d9480f" />
            <stop offset="100%" stopColor="#c2410c" />
          </linearGradient>

          <linearGradient id="grad-yellow" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ffe600" />
            <stop offset="45%" stopColor="#ffd000" />
            <stop offset="80%" stopColor="#ffaa00" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>

          <linearGradient id="grad-pink" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#d81b60" />
            <stop offset="50%" stopColor="#ff2e93" />
            <stop offset="100%" stopColor="#ec008c" />
          </linearGradient>

          <linearGradient id="grad-blue" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#0ea5e9" />
            <stop offset="50%" stopColor="#0284c7" />
            <stop offset="100%" stopColor="#0369a1" />
          </linearGradient>

          <filter id="ribbon-glow" x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow
              dx="0"
              dy="0"
              stdDeviation="8"
              floodColor="#ff6d00"
              floodOpacity="0.32"
            />
          </filter>

          <path
            id="shape-orange"
            d="M 24 22
               C 24 16, 30 14, 62 14
               C 96 14, 110 18, 110 34
               L 110 278
               C 155 232, 212 212, 274 212
               C 374 212, 444 268, 526 376
               L 618 498
               C 652 542, 688 574, 728 594
               L 680 694
               C 618 666, 566 618, 520 558
               L 426 434
               C 366 356, 322 318, 266 318
               C 198 318, 148 352, 112 414
               C 104 426, 94 428, 62 428
               C 28 428, 16 422, 16 404
               L 16 36
               C 16 26, 18 22, 24 22 Z"
          />

          <path
            id="shape-pink"
            d="M 496 422
               C 562 292, 656 226, 774 226
               C 886 226, 968 286, 1002 382
               L 906 432
               C 882 362, 834 328, 772 328
               C 694 328, 628 378, 568 494
               Z"
          />

          <path
            id="shape-blue"
            d="M 28 504
               C 56 492, 92 480, 114 470
               C 138 564, 202 612, 276 612
               C 366 612, 434 544, 496 422
               L 568 494
               C 492 642, 392 714, 272 714
               C 136 714, 48 626, 28 504 Z"
          />

          <path
            id="shape-yellow"
            d="M 1002 382
               C 1014 414, 1018 446, 1018 478
               C 1018 614, 916 716, 776 716
               C 740 716, 708 708, 680 694
               L 728 594
               C 744 602, 760 606, 778 606
               C 854 606, 912 550, 912 474
               C 912 458, 910 444, 906 432
               L 1002 382 Z"
          />

          <path
            id="edge-pink-blue"
            d="M 1002 382
               C 968 286, 886 226, 774 226
               C 656 226, 562 292, 496 422
               C 434 544, 366 612, 276 612
               C 202 612, 138 564, 114 470
               C 92 480, 56 492, 28 504
               C 48 626, 136 714, 272 714
               C 392 714, 492 642, 568 494
               C 628 378, 694 328, 772 328
               C 834 328, 882 362, 906 432"
          />

          <mask
            id="mask-orange"
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="1024"
            height="731"
          >
            <rect width="1024" height="731" fill="#000" />
            <path
              className="mask-stroke m-orange-full"
              pathLength={100}
              d="M 63 14
                 L 63 380
                 C 63 340, 108 308, 160 282
                 C 202 264, 236 264, 270 264
                 C 355 264, 415 325, 505 442
                 L 575 535
                 C 625 600, 675 642, 748 656"
            />
          </mask>

          <mask
            id="mask-yellow"
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="1024"
            height="731"
          >
            <rect width="1024" height="731" fill="#000" />
            <path
              className="mask-stroke m-yellow"
              pathLength={100}
              d="M 662 628 C 705 652, 742 660, 776 660 C 890 660, 966 578, 966 474 C 966 435, 956 402, 938 364"
            />
          </mask>

          <mask
            id="mask-pink"
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="1024"
            height="731"
          >
            <rect width="1024" height="731" fill="#000" />
            <path
              className="mask-stroke m-pink"
              pathLength={100}
              d="M 974 446 C 950 342, 874 277, 774 277 C 668 277, 590 335, 506 508"
            />
          </mask>

          <mask
            id="mask-blue"
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="1024"
            height="731"
          >
            <rect width="1024" height="731" fill="#000" />
            <path
              className="mask-stroke m-blue"
              pathLength={100}
              d="M 556 410 C 482 572, 390 663, 272 663 C 162 663, 88 594, 62 472"
            />
          </mask>
        </defs>

        {/* Visible Path Outline */}
        <g>
          <use href="#edge-pink-blue" className="ghost-track" />
          <use href="#shape-yellow" className="ghost-track" />
          <use href="#shape-orange" className="ghost-track" />
        </g>

        <g filter="url(#ribbon-glow)">
          <g mask="url(#mask-pink)">
            <use href="#shape-pink" fill="url(#grad-pink)" />
            <use href="#edge-pink-blue" className="active-edge" />
          </g>

          <g mask="url(#mask-blue)">
            <use href="#shape-blue" fill="url(#grad-blue)" />
            <use href="#edge-pink-blue" className="active-edge" />
          </g>

          <g mask="url(#mask-yellow)">
            <use href="#shape-yellow" fill="url(#grad-yellow)" />
            <use href="#shape-yellow" className="active-edge" />
          </g>

          <g mask="url(#mask-orange)">
            <use href="#shape-orange" fill="url(#grad-orange)" />
            <use href="#shape-orange" className="active-edge" />
          </g>
        </g>
      </svg>
    </div>
  );
}
