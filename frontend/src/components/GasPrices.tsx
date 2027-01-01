import React, { useEffect, useState } from 'react';
import { Fuel } from 'lucide-react';
import { API_URL } from '../api';

const FUEL_GRADES = ['Regular', 'Midgrade', 'Premium', 'Diesel'];

export default function GasPrices({ warehouseId }: { warehouseId: string }) {
  const [prices, setPrices] = useState<Record<string, string | number> | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    fetch(`${API_URL}/gas?warehouse=${encodeURIComponent(warehouseId)}`, { signal })
      .then(response => {
        if (!response.ok) throw new Error('Gas prices unavailable');
        return response.json();
      })
      .then(data => {
        if (!signal.aborted) setPrices(data?.[warehouseId] ?? {});
      })
      .catch(() => {
        if (!signal.aborted) setPrices({});
      });

    return () => controller.abort();
  }, [warehouseId]);

  const grades = FUEL_GRADES.map(grade => ({
    grade,
    price: Number(prices?.[grade.toLowerCase()]),
  })).filter(({ price }) => Number.isFinite(price) && price > 0);

  return (
    <div role="status" className="flex flex-wrap items-center gap-x-2 text-xs text-gray-600">
      <Fuel aria-hidden="true" size={16} className="text-costco-blue" />
      {grades.length ? (
        <>
          <span className="sr-only">Gas prices per gallon</span>
          {grades.map(({ grade, price }, index) => (
            <span key={grade} className="whitespace-nowrap">
              {grade} <strong className="text-costco-blue tabular-nums">${price.toFixed(3)}</strong>
              {index === grades.length - 1 && <span aria-hidden="true" className="text-gray-500"> /gal</span>}
            </span>
          ))}
        </>
      ) : (
        <span>{prices === null ? 'Loading gas prices…' : 'Gas prices unavailable'}</span>
      )}
    </div>
  );
}
