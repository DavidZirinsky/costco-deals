import React, { useEffect, useRef } from 'react';

// All AdSense config comes from build-time env vars so the public repo carries
// no publisher ID: forks and local dev builds simply render no ads.
const AD_CLIENT = import.meta.env.VITE_ADSENSE_CLIENT;

declare global {
  interface Window {
    adsbygoogle?: unknown[];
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

export default function AdSlot({ slot, format = 'auto', fullWidthResponsive = false, className = '' }: AdSlotProps) {
  // StrictMode runs effects twice in dev; a second push for the same <ins> throws.
  const pushedRef = useRef(false);

  useEffect(() => {
    if (!AD_CLIENT || !slot || pushedRef.current) return;
    loadAdSenseScript(AD_CLIENT);
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
      pushedRef.current = true;
    } catch (err) {
      console.warn('AdSense push failed', err);
    }
  }, [slot]);

  const configured = Boolean(AD_CLIENT && slot);
  // Without config, render nothing in production and a placeholder in dev.
  if (!configured && !import.meta.env.DEV) return null;

  return (
    // .ad-container is hidden by CSS when AdSense reports the slot as unfilled.
    <div className={`ad-container flex flex-col ${className}`}>
      {/* AdSense only allows "Advertisement" or "Sponsored Links" as a label. */}
      <span className="text-[10px] text-gray-400 uppercase tracking-wider mb-1">Advertisement</span>
      {configured ? (
        <ins
          className="adsbygoogle block w-full"
          data-ad-client={AD_CLIENT}
          data-ad-slot={slot}
          data-ad-format={format}
          data-full-width-responsive={fullWidthResponsive ? 'true' : 'false'}
          {...(import.meta.env.DEV ? { 'data-adtest': 'on' } : {})}
        />
      ) : (
        <div className="flex-1 min-h-[90px] flex items-center justify-center border-2 border-dashed border-gray-300 rounded text-xs text-gray-400 uppercase tracking-wider">
          Ad placeholder (dev only)
        </div>
      )}
    </div>
  );
}
