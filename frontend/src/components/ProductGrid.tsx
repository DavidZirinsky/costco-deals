import React, { type ReactNode } from 'react';

export function ProductGrid({ children }: { children: ReactNode }) {
  return (
    <div className="relative p-6 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
      {children}
    </div>
  );
}

interface ProductTileProps {
  title: string;
  image: string | null;
  href?: string | null;
  brand?: string;
  details?: string[];
  children: ReactNode;
}

export function ProductTile({ title, image, href, brand, details, children }: ProductTileProps) {
  const link = href ? { href, target: '_blank', rel: 'noreferrer' } : {};
  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden hover:shadow-md transition-shadow bg-white flex flex-col group">
      <a {...link} className={`h-64 bg-gray-100 relative p-4 flex items-center justify-center overflow-hidden transition-opacity ${href ? 'group-hover:opacity-90' : ''}`}>
        {image ? (
          <img src={image} alt={title} className="max-h-full object-contain mix-blend-multiply group-hover:scale-105 transition-transform duration-300" />
        ) : (
          <span className="text-gray-400">No Image</span>
        )}
      </a>
      <div className={`px-4 flex flex-col flex-1 ${details ? 'py-3' : 'py-4'}`}>
        {brand && <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">{brand}</span>}
        <a {...link} className={`text-sm font-medium text-gray-900 line-clamp-2 ${href ? 'hover:text-costco-blue hover:underline' : ''}`} title={title}>{title}</a>
        {details?.map((note, index) => (
          <p key={index} className="text-xs text-gray-500 mt-1">{note}</p>
        ))}
        <div className={`mt-auto ${details ? 'pt-1' : 'pt-2'}`}>
          <div className={`border-t border-gray-100 flex items-end justify-between ${details ? 'pt-2' : 'pt-4'}`}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
