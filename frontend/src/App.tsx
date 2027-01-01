import React, { useState, useEffect, useCallback, useLayoutEffect, useRef } from 'react';
import { API_URL } from './api';
import ProductCatalogDashboard from './components/ProductCatalogDashboard';
import WarehouseOnboarding, { type Warehouse } from './components/WarehouseOnboarding';
import GasPrices from './components/GasPrices';
import WeeklyDeals from './components/WeeklyDeals';
import ContactPage from './components/ContactPage';
import { LayoutGrid, List, Search, Mail } from 'lucide-react';

// Sort options that map to the backend SortEnum + SortDirection
const SEARCH_SORT_OPTIONS = [
  { label: 'Best Match', sortField: 'lastWeek', sortDirection: 'desc' },
  { label: 'Price: Low to High', sortField: 'sellPrice', sortDirection: 'asc' },
  { label: 'Price: High to Low', sortField: 'sellPrice', sortDirection: 'desc' },
  { label: 'Stock Status', sortField: 'inventoryStatus', sortDirection: 'asc' },
];

const MODES = [
  { id: 'specials', label: "Your Warehouse's Weekly Deals", shortLabel: 'Weekly Deals', icon: '🏷️' },
  { id: 'deals', label: 'Deals & Clearance', shortLabel: 'Clearance', icon: '🔥' },
  { id: 'search', label: 'Search Warehouse Inventory', shortLabel: 'Search', icon: '🔍' },
] as const;
type Mode = typeof MODES[number]['id'];
type ViewMode = 'grid' | 'table';

interface StockNavigation {
  viewMode: ViewMode;
  itemNumber?: string;
  scrollY: number;
}

function App() {
  const [warehouse, setWarehouse] = useState<Warehouse | null>(() => {
    try {
      const stored = localStorage.getItem('costco_warehouse');
      return stored ? JSON.parse(stored) : null;
    } catch (e) {
      return null;
    }
  });
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>(MODES[0].id);
  const [searchQuery, setSearchQuery] = useState('');
  const [search, setSearch] = useState({ term: '', sortIndex: 0 });
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const pendingScrollY = useRef(0);
  const [dealsSortConfig, setDealsSortConfig] = useState({ key: 'price', direction: 'asc' });
  const [view, setView] = useState<'catalog' | 'contact'>(() => {
    const hash = window.location.hash;
    return hash === '#/contact' || hash === '#contact' ? 'contact' : 'catalog';
  });

  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash;
      if (hash === '#/contact' || hash === '#contact') {
        setView('contact');
      } else {
        setView('catalog');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigateToContact = useCallback(() => {
    window.location.hash = '#/contact';
    setView('contact');
  }, []);

  const navigateToCatalog = useCallback(() => {
    window.location.hash = '';
    setView('catalog');
  }, []);
  
  useEffect(() => {
    if (!warehouse || (mode === 'search' && !search.term)) return;

    const abortController = new AbortController();
    const { signal } = abortController;
    const params = new URLSearchParams({ warehouse: warehouse.salesLocationId });
    let path = `/costco?${params}`;
    if (mode === 'specials') {
      path = '/specials';
    } else if (mode === 'search') {
      const { sortField, sortDirection } = SEARCH_SORT_OPTIONS[search.sortIndex];
      params.set('keyword', search.term);
      params.set('sortField', sortField);
      params.set('sortDirection', sortDirection);
      path = `/search?${params}`;
    }

    fetch(`${API_URL}${path}`, { signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
        return res.json();
      })
      .then((data) => {
        const results = mode === 'deals' ? data?.searchResult?.results : data?.items;
        if (!signal.aborted) setProducts(results ?? []);
      })
      .catch((err) => {
        if (!signal.aborted) {
          setError(err.message);
        }
      })
      .finally(() => {
        if (!signal.aborted) {
          setLoading(false);
        }
      });

    return () => abortController.abort();
  }, [mode, warehouse, search]);

  const updateSearch = (term: string, sortIndex: number) => {
    setSearch({ term, sortIndex });
    setError(null);
    setLoading(!!term);
  };

  const showMode = useCallback((newMode: Mode, term = '', scrollY = 0) => {
    pendingScrollY.current = scrollY;
    setMode(newMode);
    if (newMode === 'deals') setViewMode('grid');
    setProducts([]);
    setSearchQuery(term);
    setSearch({ term, sortIndex: 0 });
    setError(null);
    setLoading(newMode !== 'search' || !!term);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const checkStock = (itemNumber: string) => {
    const weekly: StockNavigation = { viewMode, scrollY: window.scrollY };
    const lookup: StockNavigation = { viewMode, itemNumber, scrollY: 0 };
    window.history.replaceState({ ...window.history.state, stockNavigation: weekly }, '');
    // Native restoration would start scrolling while the loading screen is still visible.
    window.history.scrollRestoration = 'manual';
    window.history.pushState({ stockNavigation: lookup }, '');
    showMode('search', itemNumber);
  };

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const entry: StockNavigation | undefined = event.state?.stockNavigation;
      if (!entry) return;
      setViewMode(entry.viewMode);
      showMode(entry.itemNumber ? 'search' : 'specials', entry.itemNumber, entry.scrollY);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [showMode]);

  // Wait for the weekly tiles to render so the saved position is in scroll range.
  useLayoutEffect(() => {
    if (loading || error || !warehouse || view !== 'catalog' || !pendingScrollY.current) return;
    window.scrollTo({ top: pendingScrollY.current, behavior: 'instant' });
    pendingScrollY.current = 0;
  }, [loading, error, warehouse, view]);

  if (view === 'contact') {
    return (
      <ContactPage 
        onBack={navigateToCatalog} 
        warehouseName={warehouse?.name?.[0]?.value} 
      />
    );
  }

  if (!warehouse) {
    return (
      <WarehouseOnboarding 
        onComplete={(selected: Warehouse) => {
          localStorage.setItem('costco_warehouse', JSON.stringify(selected));
          setLoading(mode !== 'search' || !!search.term);
          setError(null);
          setWarehouse(selected);
        }} 
      />
    );
  }

  return (
    <div className="App min-h-screen flex flex-col justify-between">
      {/* Mode Toggle Bar */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-50 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-2 pb-3 sm:py-3 flex flex-col gap-2 sm:gap-3">
          
          {/* Top Row: Title & Toggle */}
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-2 lg:gap-4">
            {/* Title - Top Left */}
            <div className="flex flex-col gap-0.5 sm:gap-1">
              <h1 className="text-lg sm:text-xl font-bold text-costco-blue tracking-tight leading-tight">Dave&apos;s Costco Discoveries</h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
                <div className="flex items-center text-xs sm:text-sm text-gray-500 font-medium">
                  📍 You&apos;re Shopping: {warehouse.name?.[0]?.value || 'Costco Warehouse'}
                  <button
                    onClick={() => {
                      localStorage.removeItem('costco_warehouse');
                      setWarehouse(null);
                    }}
                    className="ml-2 text-costco-blue hover:underline text-xs"
                  >
                    (Change)
                  </button>
                </div>
                <GasPrices key={warehouse.salesLocationId} warehouseId={warehouse.salesLocationId} />
              </div>
            </div>

            {/* Toggle Pill */}
            <div role="group" aria-label="Browse warehouse" className="flex bg-gray-100 p-1 rounded-xl shadow-inner shrink-0 w-full lg:w-auto">
              {MODES.map(({ id, label, shortLabel, icon }) => (
                <button
                  key={id}
                  aria-label={label}
                  aria-pressed={mode === id}
                  onClick={() => {
                    if (id !== mode) showMode(id);
                  }}
                  className={`grow flex justify-center items-center gap-1 px-1 sm:px-2 xl:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs md:text-sm font-semibold transition-all duration-200 whitespace-nowrap ${
                    mode === id
                      ? 'bg-costco-blue text-white shadow-md'
                      : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  <span aria-hidden="true">{icon}</span>
                  <span className="hidden sm:inline">{label}</span>
                  <span className="sm:hidden">{shortLabel}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Bottom Row: Search, Sort & View Toggle */}
          <div className="flex items-center gap-3 w-full">
            
            {/* Sorting for Deals (Grid View) */}
            {mode === 'deals' && viewMode === 'grid' && (
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-gray-500 font-sans whitespace-nowrap">Sort:</span>
                <select
                  value={`${dealsSortConfig.key}-${dealsSortConfig.direction}`}
                  onChange={(e) => {
                    const [key, direction] = e.target.value.split('-');
                    setDealsSortConfig({ key, direction });
                  }}
                  className="py-1.5 px-3 border border-gray-300 rounded-lg bg-white text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-costco-blue focus:border-costco-blue cursor-pointer shadow-sm hover:border-gray-400 transition-colors font-sans w-full max-w-[200px]"
                >
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                  <option value="title-asc">Title: A to Z</option>
                  <option value="title-desc">Title: Z to A</option>
                  <option value="brand-asc">Brand: A to Z</option>
                  <option value="brand-desc">Brand: Z to A</option>
                </select>
              </div>
            )}

            {mode === 'specials' && (
              <div className="flex flex-wrap items-baseline gap-x-3 text-xs sm:text-sm text-gray-500">
                <h2 className="font-semibold text-gray-800">
                  {products.length > 0 && !loading && !error ? `${products.length} weekly deal${products.length === 1 ? '' : 's'}` : 'Weekly deals'}
                </h2>
                <span>Prices and availability may vary by warehouse.</span>
              </div>
            )}

            {mode === 'search' && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (searchQuery.trim()) updateSearch(searchQuery.trim(), search.sortIndex);
              }}
              className="flex flex-1 gap-2 w-full items-center"
            >
              <div className="relative flex-1">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Search className="h-4 w-4 text-gray-400" />
                </div>
               
                  <input
                    type="text"
                    placeholder={"Search Costco warehouse products by name or item # (e.g. butter)..." }
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="block w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg leading-5 bg-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-costco-blue focus:border-costco-blue sm:text-sm transition-shadow"
                    autoFocus={!search.term}
                  />
              
              </div>
              {mode === 'search' && (
                  <>
                    <select
                      value={search.sortIndex}
                      onChange={(e) => updateSearch(search.term, Number(e.target.value))}
                      className="py-2 px-3 border border-gray-300 rounded-lg bg-white text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-costco-blue focus:border-costco-blue cursor-pointer hidden sm:block"
                    >
                      {SEARCH_SORT_OPTIONS.map((opt, idx) => (
                        <option key={idx} value={idx}>{opt.label}</option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={!searchQuery.trim()}
                      className="px-5 py-2 bg-costco-red text-white font-semibold rounded-lg hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-costco-red focus:ring-offset-2 disabled:opacity-40 disabled:cursor-not-allowed transition-all text-sm shadow-sm whitespace-nowrap"
                    >
                      Search
                    </button>
                  </>
                )}
              </form>
              )}

            {/* View Toggle & Feedback - Top Right */}
            <div className="flex items-center gap-2 ml-auto flex-shrink-0">
              <div className="bg-gray-100 p-1 rounded-lg hidden sm:flex">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 rounded-md ${viewMode === 'grid' ? 'bg-white shadow-sm text-costco-blue' : 'text-gray-500 hover:text-gray-700'}`}
                  title="Grid View"
                >
                  <LayoutGrid size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`p-1.5 rounded-md ${viewMode === 'table' ? 'bg-white shadow-sm text-costco-blue' : 'text-gray-500 hover:text-gray-700'}`}
                  title="Table View"
                >
                  <List size={18} />
                </button>
              </div>

              <button
                type="button"
                onClick={navigateToContact}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors shadow-sm cursor-pointer"
                title="Send Feedback"
              >
                <Mail className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Feedback</span>
              </button>
            </div>
          </div>

        </div>
      </div>

      {/* Content Area */}
      <div className="flex-1">
        {loading ? (
          <div className="min-h-[70vh] flex items-center justify-center bg-gray-50">
            <div className="text-center">
              <div className="inline-block h-10 w-10 animate-spin rounded-full border-4 border-costco-blue border-t-transparent mb-3"></div>
              <div className="text-lg text-costco-blue font-semibold">
                {mode === 'specials' ? 'Loading weekly deals…' : mode === 'deals' ? 'Loading live deals...' : 'Searching Costco...'}
              </div>
            </div>
          </div>
        ) : error ? (
          <div className="min-h-[70vh] flex flex-col items-center justify-center bg-gray-50 text-gray-800 p-6">
            <div className="bg-white p-8 rounded-xl shadow-sm border border-red-100 max-w-lg text-center">
              <div className="text-4xl mb-4">⚠️</div>
              <h2 className="text-xl font-bold text-costco-red mb-2">
                {mode === 'specials' ? 'Could not load weekly deals' : 'Failed to load data'}
              </h2>
              <button
                className="font-semibold text-costco-blue hover:underline"
                onClick={() => {
                  setLoading(true);
                  setError(null);
                  setSearch({ ...search });
                }}
              >
                Try again
              </button>
            </div>
          </div>
        ) : mode === 'specials' ? (
          <WeeklyDeals
            items={products}
            viewMode={viewMode}
            onCheckStock={checkStock}
          />
        ) : mode === 'search' && !search.term ? (
          <div className="min-h-[70vh] flex flex-col items-center justify-center bg-gray-50 text-gray-600 p-6">
            <div className="text-center max-w-md">
              <div className="text-6xl mb-4">🔍</div>
              <h2 className="text-2xl font-bold text-gray-800 mb-2">Search Costco Products</h2>
              <p className="text-gray-500 leading-relaxed">
                Find in-warehouse prices, stock status, and product availability.
                Type a product name above and hit <span className="font-semibold text-costco-red">Search</span> to get started.
              </p>
            </div>
          </div>
        ) : (
          <ProductCatalogDashboard
            rawData={products}
            mode={mode}
            searchTerm={search.term}
            viewMode={viewMode}
            dealsSortConfig={dealsSortConfig}
            onDealsSortChange={(key, direction) => setDealsSortConfig({ key, direction })}
          />
        )}
      </div>
    </div>
  );
}

export default App;
