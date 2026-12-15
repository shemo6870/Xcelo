import React from 'react';
import { toEnglishDigits } from '../lib/arabicUtils';

export type PerformanceTierLabel = 'التميز' | 'التقدم' | 'الانطلاق' | 'التهيئة';

export interface PerformanceTierInfo {
  label: PerformanceTierLabel;
  numericValue: number;
  badgeClass: string;
  dotClass: string;
}

/**
 * استخراج القيمة الرقمية من نص النسبة (يدعم الأرقام العربية والإنجليزية والكسور العشرية وعلامة %)
 */
export const parsePercentageValue = (val?: string | number | null): number | null => {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  const normalized = toEnglishDigits(String(val))
    .replace(/[%٪\s,]/g, '')
    .trim();
  if (!normalized) return null;
  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed)) return null;
  return parsed;
};

/**
 * تصنيف الأداء الموحد وفق النسبة المئوية:
 * - 90% فأكثر => التميز
 * - من 75% إلى أقل من 90% => التقدم
 * - من 50% إلى أقل من 75% => الانطلاق
 * - أقل من 50% => التهيئة
 */
export const getPerformanceTier = (val?: string | number | null): PerformanceTierInfo | null => {
  const num = parsePercentageValue(val);
  if (num === null) return null;

  if (num >= 90) {
    return {
      label: 'التميز',
      numericValue: num,
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
      dotClass: 'bg-emerald-500'
    };
  }
  if (num >= 75) {
    return {
      label: 'التقدم',
      numericValue: num,
      badgeClass: 'bg-blue-100 text-blue-800 border-blue-300',
      dotClass: 'bg-blue-500'
    };
  }
  if (num >= 50) {
    return {
      label: 'الانطلاق',
      numericValue: num,
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
      dotClass: 'bg-amber-500'
    };
  }
  return {
    label: 'التهيئة',
    numericValue: num,
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
    dotClass: 'bg-rose-500'
  };
};

interface PerformanceTierBadgeProps {
  value?: string | number | null;
  size?: 'xs' | 'sm';
  className?: string;
}

export const PerformanceTierBadge: React.FC<PerformanceTierBadgeProps> = ({
  value,
  size = 'sm',
  className = ''
}) => {
  const tier = getPerformanceTier(value);
  if (!tier) return null;

  const sizeClasses =
    size === 'xs'
      ? 'text-[10px] px-2 py-0.5 gap-1'
      : 'text-[11px] px-2.5 py-0.5 gap-1.5';

  return (
    <span
      className={`inline-flex items-center rounded-full border font-black whitespace-nowrap shrink-0 ${sizeClasses} ${tier.badgeClass} ${className}`}
      title={`تصنيف الأداء: ${tier.label}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${tier.dotClass}`} />
      <span>{tier.label}</span>
    </span>
  );
};
