import React, { useEffect, useMemo, useState } from 'react';
import { Ruler, X, Check, Info } from 'lucide-react';
import { SizeGuideCategoryKey } from '../types';
import {
  SIZE_GUIDES,
  SIZE_GUIDE_ORDER,
  normalizeSizeToken
} from '../data/sizeGuides';

export type MeasurementUnit = 'in' | 'cm' | 'both';

interface SizeGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCategory: SizeGuideCategoryKey;
  availableSizes?: string[];
  selectedSize?: string;
  productName?: string;
  onSelectSize?: (size: string) => void;
}

const SizeGuideModal: React.FC<SizeGuideModalProps> = ({
  isOpen,
  onClose,
  initialCategory,
  availableSizes = [],
  selectedSize = '',
  productName,
  onSelectSize
}) => {
  const [activeCategory, setActiveCategory] = useState<SizeGuideCategoryKey>(initialCategory);
  const [unit, setUnit] = useState<MeasurementUnit>('in');

  useEffect(() => {
    if (isOpen) {
      setActiveCategory(initialCategory);
    }
  }, [isOpen, initialCategory]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const availableMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of availableSizes) {
      map.set(normalizeSizeToken(s), s);
    }
    return map;
  }, [availableSizes]);

  const normalizedSelected = normalizeSizeToken(selectedSize);
  const chart = SIZE_GUIDES[activeCategory] || SIZE_GUIDES.tshirt;
  const isProductCategory = activeCategory === initialCategory && availableSizes.length > 0;

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[260] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="size-guide-modal-title"
    >
      <div
        className="absolute inset-0 bg-black/65 backdrop-blur-sm"
        onClick={onClose}
      />

      <div className="relative bg-white w-full max-w-3xl max-h-[92vh] rounded-2xl sm:rounded-3xl shadow-2xl border border-gray-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#232f3e] text-white px-5 py-4 sm:px-6 sm:py-5 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[#febd69]">
              <Ruler size={18} />
              <span className="text-[10px] font-black uppercase tracking-widest">
                W-LORD MARKET Fit Reference
              </span>
            </div>
            <h2
              id="size-guide-modal-title"
              className="text-lg sm:text-xl font-black tracking-tight mt-1"
            >
              Size Guide — {chart.label}
            </h2>
            {productName && (
              <p className="text-xs text-gray-300 truncate mt-0.5">{productName}</p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close size guide"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Category tabs & Unit toggle */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-hide"
              role="tablist"
              aria-label="Clothing categories"
            >
              {SIZE_GUIDE_ORDER.map((catKey) => {
                const item = SIZE_GUIDES[catKey];
                const active = activeCategory === catKey;
                return (
                  <button
                    key={catKey}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveCategory(catKey)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#232f3e] text-white border-[#232f3e]'
                        : 'bg-gray-50 text-gray-700 border-gray-200 hover:border-gray-400'
                    }`}
                  >
                    {item.shortLabel}
                  </button>
                );
              })}
            </div>

            <div
              className="inline-flex rounded-lg border border-gray-300 bg-gray-100 p-0.5 self-start sm:self-auto shrink-0"
              role="group"
              aria-label="Measurement unit"
            >
              {(
                [
                  { id: 'in', label: 'Inches (in)' },
                  { id: 'cm', label: 'CM' },
                  { id: 'both', label: 'Both' }
                ] as { id: MeasurementUnit; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setUnit(opt.id)}
                  aria-pressed={unit === opt.id}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-black uppercase tracking-wide transition-colors cursor-pointer ${
                    unit === opt.id
                      ? 'bg-white text-gray-900 shadow-sm'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Fit note */}
          <div className="bg-blue-50 border border-blue-100 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-blue-950">
            <Info size={16} className="text-blue-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-medium leading-relaxed">{chart.fitNote}</p>
              {isProductCategory && onSelectSize && (
                <p className="text-[11px] text-blue-700 font-bold mt-1">
                  Tap an available size row below to select it for this item.
                </p>
              )}
            </div>
          </div>

          {/* Responsive size table */}
          <div className="border border-gray-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-gray-100 border-b border-gray-200 text-gray-800">
                    <th className="sticky left-0 z-10 bg-gray-100 px-3 sm:px-4 py-3 font-black uppercase text-[11px] tracking-wider border-r border-gray-200">
                      Size
                    </th>
                    {chart.columns.map((col) => (
                      <th
                        key={col.key}
                        className="px-3 sm:px-4 py-3 font-black uppercase text-[11px] tracking-wider whitespace-nowrap"
                      >
                        {col.label}{' '}
                        <span className="font-semibold text-gray-500 lowercase">
                          {unit === 'in' ? '(in)' : unit === 'cm' ? '(cm)' : '(in / cm)'}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {chart.rows.map((row) => {
                    const matchedProductSize = isProductCategory
                      ? availableMap.get(row.size)
                      : undefined;
                    const isAvailable = !isProductCategory || Boolean(matchedProductSize);
                    const isSelected =
                      isProductCategory && normalizedSelected === row.size;
                    const canClick = Boolean(matchedProductSize && onSelectSize);

                    return (
                      <tr
                        key={row.size}
                        onClick={() => {
                          if (matchedProductSize && onSelectSize) {
                            onSelectSize(matchedProductSize);
                            onClose();
                          }
                        }}
                        className={`transition-colors ${
                          isSelected
                            ? 'bg-[#fff5ec]'
                            : isAvailable
                              ? canClick
                                ? 'bg-white hover:bg-blue-50/60 cursor-pointer'
                                : 'bg-white'
                              : 'bg-gray-50/70 text-gray-400'
                        }`}
                      >
                        <td
                          className={`sticky left-0 z-10 px-3 sm:px-4 py-3 font-black whitespace-nowrap border-r border-gray-200 ${
                            isSelected
                              ? 'bg-[#fff5ec] text-[#c45500]'
                              : isAvailable
                                ? 'bg-white text-gray-900'
                                : 'bg-gray-50 text-gray-400'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span>{row.size}</span>
                            {isSelected && <Check size={14} className="text-[#c45500]" />}
                            {isProductCategory && !isAvailable && (
                              <span className="text-[9px] font-bold uppercase text-gray-400">
                                N/A
                              </span>
                            )}
                          </div>
                        </td>
                        {chart.columns.map((col) => {
                          const pair = row.values[col.key];
                          return (
                            <td
                              key={col.key}
                              className="px-3 sm:px-4 py-3 whitespace-nowrap font-medium tabular-nums"
                            >
                              {unit === 'in' && `${pair.in}"`}
                              {unit === 'cm' && `${pair.cm} cm`}
                              {unit === 'both' && (
                                <span className="flex flex-col leading-tight">
                                  <span className={isAvailable ? 'text-gray-900 font-semibold' : ''}>
                                    {pair.in}"
                                  </span>
                                  <span className="text-[11px] text-gray-500">
                                    {pair.cm} cm
                                  </span>
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {isProductCategory && (
            <p className="text-[11px] text-gray-500">
              Sizes offered for this product:{' '}
              <span className="font-bold text-gray-800">{availableSizes.join(', ')}</span>.
              Allow ±0.5 in (±1.5 cm) manual manufacturing tolerance.
            </p>
          )}

          {/* How to Measure */}
          <div className="pt-2 border-t border-gray-100">
            <h3 className="text-xs font-black uppercase tracking-wider text-gray-900 mb-3">
              How to Measure
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {chart.tips.map((tip) => (
                <div
                  key={tip.title}
                  className="bg-gray-50 border border-gray-100 rounded-xl p-3"
                >
                  <p className="text-xs font-black text-gray-900">{tip.title}</p>
                  <p className="text-[11px] text-gray-600 mt-1 leading-relaxed">
                    {tip.detail}
                  </p>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-gray-500 mt-3">
              Tip: Between two sizes? Order the larger size for a looser fit or the smaller size for a closer fit.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SizeGuideModal;
