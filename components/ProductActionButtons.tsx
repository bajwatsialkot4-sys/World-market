import React from 'react';
import { Heart, Scale, Check } from 'lucide-react';
import { Product } from '../types';
import { useShopper } from '../context/ShopperContext';

interface ActionButtonProps {
  product: Pick<Product, 'id' | 'name'>;
  className?: string;
  size?: 'sm' | 'md';
  showLabel?: boolean;
}

export const WishlistButton: React.FC<ActionButtonProps> = ({
  product,
  className = '',
  size = 'sm',
  showLabel = false
}) => {
  const { isInWishlist, toggleWishlist } = useShopper();
  const saved = isInWishlist(product.id);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    toggleWishlist(product);
  };

  if (showLabel) {
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-pressed={saved}
        aria-label={saved ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
        className={`inline-flex items-center justify-center gap-1.5 rounded-full border font-bold transition-colors cursor-pointer ${
          size === 'md' ? 'px-4 py-2 text-xs' : 'px-3 py-1.5 text-[11px]'
        } ${
          saved
            ? 'bg-red-50 border-red-300 text-red-600 hover:bg-red-100'
            : 'bg-white border-gray-300 text-gray-800 hover:border-red-400 hover:text-red-600'
        } ${className}`}
      >
        <Heart size={size === 'md' ? 15 : 13} fill={saved ? 'currentColor' : 'none'} />
        <span>{saved ? 'In Wishlist' : 'Add to Wishlist'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
      title={saved ? 'Remove from Wishlist' : 'Add to Wishlist'}
      className={`${
        size === 'md' ? 'w-9 h-9' : 'w-8 h-8'
      } rounded-full flex items-center justify-center border shadow-sm backdrop-blur-md transition-all cursor-pointer active:scale-95 ${
        saved
          ? 'bg-red-50/95 border-red-200 text-red-600 hover:bg-red-100'
          : 'bg-white/95 border-gray-200/80 text-gray-500 hover:text-red-500 hover:border-red-200'
      } ${className}`}
    >
      <Heart size={size === 'md' ? 16 : 14} fill={saved ? 'currentColor' : 'none'} />
    </button>
  );
};

export const CompareButton: React.FC<ActionButtonProps> = ({
  product,
  className = '',
  size = 'sm',
  showLabel = false
}) => {
  const { isInCompare, toggleCompare } = useShopper();
  const active = isInCompare(product.id);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    toggleCompare(product);
  };

  if (showLabel) {
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-pressed={active}
        aria-label={active ? `Remove ${product.name} from comparison` : `Compare ${product.name}`}
        className={`inline-flex items-center justify-center gap-1.5 rounded-full border font-bold transition-colors cursor-pointer ${
          size === 'md' ? 'px-4 py-2 text-xs' : 'px-3 py-1.5 text-[11px]'
        } ${
          active
            ? 'bg-blue-600 border-blue-600 text-white hover:bg-blue-700'
            : 'bg-white border-gray-300 text-gray-800 hover:border-blue-500 hover:text-blue-600'
        } ${className}`}
      >
        {active ? <Check size={size === 'md' ? 15 : 13} /> : <Scale size={size === 'md' ? 15 : 13} />}
        <span>{active ? 'Comparing' : 'Compare'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-pressed={active}
      aria-label={active ? `Remove ${product.name} from comparison` : `Compare ${product.name}`}
      title={active ? 'Remove from Comparison' : 'Compare Product'}
      className={`${
        size === 'md' ? 'w-9 h-9' : 'w-8 h-8'
      } rounded-full flex items-center justify-center border shadow-sm backdrop-blur-md transition-all cursor-pointer active:scale-95 ${
        active
          ? 'bg-blue-600 border-blue-600 text-white hover:bg-blue-700'
          : 'bg-white/95 border-gray-200/80 text-gray-500 hover:text-blue-600 hover:border-blue-200'
      } ${className}`}
    >
      {active ? <Check size={size === 'md' ? 15 : 13} /> : <Scale size={size === 'md' ? 15 : 13} />}
    </button>
  );
};

export const CardActionStack: React.FC<{
  product: Pick<Product, 'id' | 'name'>;
  className?: string;
}> = ({ product, className = 'top-2 right-2' }) => (
  <div className={`absolute z-20 flex flex-col gap-1.5 ${className}`}>
    <WishlistButton product={product} size="sm" />
    <CompareButton product={product} size="sm" />
  </div>
);
