import React, { useEffect, useRef, useState } from 'react';

// All AdSense config comes from build-time env vars so the public repo carries
// no publisher ID: forks and local dev builds simply render no ads.
const AD_CLIENT = import.meta.env.VITE_ADSENSE_CLIENT;

// If Google's script hasn't run by now, assume an ad blocker stopped it.
const SCRIPT_TIMEOUT_MS = 3000;
// Give up on a slot Google never answers (e.g. a request that errored).
const FILL_TIMEOUT_MS = 10000;

declare global {
  interface Window {
    // An array until adsbygoogle.js runs, which swaps in its own object and sets `loaded`.
    adsbygoogle?: { push(params: object): void; loaded?: boolean };
  }
}

// The width the slot will have once shown: one grid column if its parent is a grid.
function slotWidth(el: HTMLElement) {
  const parent = el.parentElement;
  if (!parent) return 300;
  const firstColumn = parseFloat(getComputedStyle(parent).gridTemplateColumns); // "278px 278px ..." -> 278
  return firstColumn > 0 ? firstColumn : parent.clientWidth;
}

// Real ads render in a frame served from Google's ad domains.
const GOOGLE_AD_FRAME = /^https:\/\/([\w-]+\.)*(doubleclick\.net|googlesyndication\.com)\//;
const MIN_AD_HEIGHT_PX = 50;

// Ad blockers such as uBlock Origin and Ghostery replace adsbygoogle.js with a fake that marks
// every slot data-ad-status="filled" around an empty frame, so "filled" alone can't be trusted.
function readAdStatus(ins: HTMLElement): 'filled' | 'unfilled' | 'fake' | 'waiting' {
  const status = ins.getAttribute('data-ad-status');
  if (status === 'unfilled') return 'unfilled';
  if (status !== 'filled') return 'waiting';
  const googleFrames = [...ins.querySelectorAll('iframe')].filter((f) => GOOGLE_AD_FRAME.test(f.src));
  if (googleFrames.length === 0) return 'fake';
  return googleFrames.some((f) => f.offsetHeight >= MIN_AD_HEIGHT_PX) ? 'filled' : 'waiting';
}

// index.html already includes the script for the production site; this only
// covers builds whose index.html doesn't (e.g. a fork with its own publisher ID).
function loadAdSenseScript(client: string) {
  if (document.querySelector('script[src*="/pagead/js/adsbygoogle.js"]')) return;
  const script = document.createElement('script');
  script.id = 'adsbygoogle-js';
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`;
  document.head.appendChild(script);
}

interface AdSlotProps {
  slot: string | undefined;
  format?: 'auto' | 'rectangle' | 'horizontal' | 'vertical';
  fullWidthResponsive?: boolean;
  className?: string;
}

// pending: waiting on Google. Invisible and out of the layout, so no blank tile shows,
//          but sized like a grid column because Google needs the slot's width to pick an ad.
// filled:  Google served an ad, so move it into the layout and show it.
// gone:    no real ad (unfilled, ad blocker, fake fill, or no answer), so remove the slot entirely.
type AdState = 'pending' | 'filled' | 'gone';

export default function AdSlot({ slot, format = 'auto', fullWidthResponsive = false, className = '' }: AdSlotProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const insRef = useRef<HTMLModElement>(null);
  // StrictMode runs effects twice in dev; a second push for the same <ins> throws.
  const pushedRef = useRef(false);
  const [state, setState] = useState<AdState>('pending');

  useEffect(() => {
    const box = boxRef.current;
    const ins = insRef.current;
    if (!AD_CLIENT || !slot || !box || !ins) return;

    if (!pushedRef.current) {
      // Set before the push: if Google's script is already loaded it measures the slot right away.
      box.style.width = `${slotWidth(box)}px`;
      loadAdSenseScript(AD_CLIENT);
      try {
        (window.adsbygoogle = window.adsbygoogle || ([] as object[])).push({});
        pushedRef.current = true;
      } catch (err) {
        console.warn('AdSense push failed', err);
      }
    }

    // Re-check whenever the slot or anything inside it changes (status, frames, size).
    const check = () => {
      const status = readAdStatus(ins);
      if (status === 'filled') {
        box.style.width = ''; // in the layout now, so the grid sets its width
        setState('filled');
      } else if (status === 'unfilled' || status === 'fake') {
        setState('gone');
      }
    };
    const observer = new MutationObserver(check);
    observer.observe(ins, { attributes: true, childList: true, subtree: true });
    const resizeObserver = new ResizeObserver(check);
    resizeObserver.observe(ins);

    const giveUpIfPending = () => setState((s) => (s === 'pending' ? 'gone' : s));
    const scriptTimer = setTimeout(() => {
      if (!window.adsbygoogle?.loaded) giveUpIfPending();
    }, SCRIPT_TIMEOUT_MS);
    const fillTimer = setTimeout(giveUpIfPending, FILL_TIMEOUT_MS);

    return () => {
      observer.disconnect();
      resizeObserver.disconnect();
      clearTimeout(scriptTimer);
      clearTimeout(fillTimer);
    };
  }, [slot]);

  const configured = Boolean(AD_CLIENT && slot);

  if (!configured) {
    // Without config, render nothing in production and a placeholder in dev.
    if (!import.meta.env.DEV) return null;
    return (
      <div className={`ad-container flex flex-col ${className}`}>
        <span className="text-[10px] text-gray-400 uppercase tracking-wider mb-1">Advertisement</span>
        <div className="flex-1 min-h-[90px] flex items-center justify-center border-2 border-dashed border-gray-300 rounded text-xs text-gray-400 uppercase tracking-wider">
          Ad placeholder (dev only)
        </div>
      </div>
    );
  }

  if (state === 'gone') return null;

  return (
    <div
      ref={boxRef}
      className={`ad-container flex flex-col ${state === 'pending' ? 'absolute invisible pointer-events-none' : ''} ${className}`}
    >
      {/* AdSense only allows "Advertisement" or "Sponsored Links" as a label. */}
      <span className="text-[10px] text-gray-400 uppercase tracking-wider mb-1">Advertisement</span>
      <ins
        ref={insRef}
        className="adsbygoogle block w-full"
        data-ad-client={AD_CLIENT}
        data-ad-slot={slot}
        data-ad-format={format}
        data-full-width-responsive={fullWidthResponsive ? 'true' : 'false'}
        {...(import.meta.env.DEV ? { 'data-adtest': 'on' } : {})}
      />
    </div>
  );
}
