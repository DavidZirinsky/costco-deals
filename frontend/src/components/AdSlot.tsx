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

// pending: waiting on Google, laid out but invisible (Google needs the slot's width to pick an ad)
// filled:  Google served an ad, so show it
// gone:    no ad (unfilled, ad blocker, or no answer), so remove the slot entirely
type AdState = 'pending' | 'filled' | 'gone';

export default function AdSlot({ slot, format = 'auto', fullWidthResponsive = false, className = '' }: AdSlotProps) {
  const insRef = useRef<HTMLModElement>(null);
  // StrictMode runs effects twice in dev; a second push for the same <ins> throws.
  const pushedRef = useRef(false);
  const [state, setState] = useState<AdState>('pending');

  useEffect(() => {
    const ins = insRef.current;
    if (!AD_CLIENT || !slot || !ins) return;

    if (!pushedRef.current) {
      loadAdSenseScript(AD_CLIENT);
      try {
        (window.adsbygoogle = window.adsbygoogle || ([] as object[])).push({});
        pushedRef.current = true;
      } catch (err) {
        console.warn('AdSense push failed', err);
      }
    }

    // Google marks the <ins> with data-ad-status="filled" or "unfilled" once it decides.
    const observer = new MutationObserver(() => {
      const status = ins.getAttribute('data-ad-status');
      if (status === 'filled') setState('filled');
      else if (status === 'unfilled') setState('gone');
    });
    observer.observe(ins, { attributes: true, attributeFilter: ['data-ad-status'] });

    const giveUpIfPending = () => setState((s) => (s === 'pending' ? 'gone' : s));
    const scriptTimer = setTimeout(() => {
      if (!window.adsbygoogle?.loaded) giveUpIfPending();
    }, SCRIPT_TIMEOUT_MS);
    const fillTimer = setTimeout(giveUpIfPending, FILL_TIMEOUT_MS);

    return () => {
      observer.disconnect();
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
    <div className={`ad-container flex flex-col ${state === 'pending' ? 'invisible' : ''} ${className}`}>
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
