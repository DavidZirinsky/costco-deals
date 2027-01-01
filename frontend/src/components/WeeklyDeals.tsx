import React from 'react';
import { ProductGrid, ProductTile } from './ProductGrid';

interface WeeklyDeal {
  title: string | null;
  itemNumbers: string[];
  price: string | null;
  discount: string | null;
  priceNote: string | null;
  details: string[];
  image: string | null;
  url: string | null;
}

interface WeeklyDealsProps {
  items: WeeklyDeal[];
  viewMode: 'grid' | 'table';
  onCheckStock: (itemNumber: string) => void;
}

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function Offer({ price, discount, priceNote }: WeeklyDeal) {
  const amount = price ?? discount;
  const displayAmount = amount && Number.isFinite(Number(amount))
    ? dollars.format(Number(amount))
    : amount;

  return (
    <div className="flex flex-wrap items-center justify-end gap-x-2 ml-2 text-right">
      {priceNote && <span className="text-xs text-gray-600">{priceNote}</span>}
      {displayAmount && (
        <span className="font-bold text-lg text-costco-blue whitespace-nowrap">
          {displayAmount}{price == null && ' OFF'}
        </span>
      )}
    </div>
  );
}

export default function WeeklyDeals({ items, viewMode, onCheckStock }: WeeklyDealsProps) {
  const itemLinks = (item: WeeklyDeal) => (
    <div className="flex flex-wrap gap-x-1.5 text-xs pb-1">
      {item.itemNumbers.map(number => (
        <button
          key={number}
          className="text-costco-blue hover:underline leading-5 whitespace-nowrap"
          aria-label={`Check stock for item #${number}`}
          title="Check warehouse stock"
          onClick={() => onCheckStock(number)}
        >
          {item.itemNumbers.length === 1 && 'Item '}#{number}
        </button>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50 p-3 sm:p-6 font-sans text-gray-800">
      <div className="max-w-7xl mx-auto bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {!items.length ? (
          <p className="p-12 text-center text-gray-500">No weekly deals available right now.</p>
        ) : viewMode === 'grid' ? (
          <ProductGrid>
            {items.map((item, index) => (
              <ProductTile
                key={index}
                title={item.title || 'Warehouse special'}
                image={item.image}
                href={item.url}
                details={item.details}
              >
                {itemLinks(item)}
                <Offer {...item} />
              </ProductTile>
            ))}
          </ProductGrid>
        ) : (
          <table className="w-full divide-y divide-gray-200 table-fixed">
            <thead className="bg-gray-50 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              <tr>
                <th className="w-20 sm:w-32 px-2 sm:px-6 py-3">Image</th>
                <th className="px-2 sm:px-6 py-3">Title</th>
                <th className="hidden sm:table-cell w-36 px-4 py-3">Item #</th>
                <th className="w-32 sm:w-44 px-2 sm:px-6 py-3 text-right">Offer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {items.map((item, index) => (
                <tr key={index} className="hover:bg-gray-50">
                  <td className="px-2 sm:px-6 py-2">
                    {item.image && <img src={item.image} alt="" className="h-16 w-16 sm:h-20 sm:w-20 object-contain border rounded p-1" />}
                  </td>
                  <td className="px-2 sm:px-6 py-4 text-sm font-medium text-gray-900">
                    {item.url ? (
                      <a href={item.url} target="_blank" rel="noreferrer" className="hover:text-costco-blue hover:underline">
                        {item.title || 'Warehouse special'}
                      </a>
                    ) : item.title}
                    {item.details.map((note, i) => (
                      <p key={i} className="text-xs text-gray-500 mt-1">{note}</p>
                    ))}
                  </td>
                  <td className="hidden sm:table-cell px-4">{itemLinks(item)}</td>
                  <td className="px-2 sm:px-6"><Offer {...item} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
