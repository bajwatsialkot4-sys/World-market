import React from 'react';
import {
  BRAND_LOGO_ORIGINAL_URL,
  handleImageError,
  optimizeImageUrl
} from '../utils/imageOptimization';

interface BrandLogoProps {
  className?: string;
  showTagline?: boolean;
}

const OPTIMIZED_LOGO_URL = optimizeImageUrl(BRAND_LOGO_ORIGINAL_URL, {
  width: 128,
  quality: 'auto:good'
});

const BrandLogo: React.FC<BrandLogoProps> = ({ className = '', showTagline = true }) => {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <div className="relative w-12 h-12 md:w-14 md:h-14 flex-shrink-0">
        <img
          src={OPTIMIZED_LOGO_URL}
          alt="W-LORD MARKET Logo"
          width={56}
          height={56}
          decoding="async"
          className="w-full h-full object-contain"
          referrerPolicy="no-referrer"
          onError={(e) => handleImageError(e, BRAND_LOGO_ORIGINAL_URL)}
        />
      </div>

      <div className="flex flex-col leading-none">
        <div className="flex items-baseline gap-1">
          <span className="text-2xl md:text-3xl font-black italic tracking-tighter text-white">W-</span>
          <span className="text-3xl md:text-4xl font-black italic tracking-tighter text-[#fbbf24] drop-shadow-sm">LORD</span>
        </div>
        {showTagline && (
          <span className="text-xs md:text-sm font-bold tracking-[0.2em] text-[#94a3b8] uppercase mt-1">
            MARKET
          </span>
        )}
      </div>
    </div>
  );
};

export default BrandLogo;
