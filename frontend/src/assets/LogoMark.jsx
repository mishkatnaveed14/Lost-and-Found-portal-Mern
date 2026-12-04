import React from 'react';

export const LogoMark = ({ variant = 'dark', size = 'md' }) => {
  const iconSize = size === 'sm' ? 24 : size === 'lg' ? 32 : 28;
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';
  const primaryText = variant === 'dark' ? 'text-white' : 'text-[#299D91]';
  const accentText = variant === 'dark' ? 'text-[#299D91]' : 'text-[#191919]';

  return (
    <div className="inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="2" y="2" width="12.5" height="12.5" rx="3.5" fill="#299D91" />
        <rect
          x="17.5"
          y="2"
          width="12.5"
          height="12.5"
          rx="3.5"
          fill={variant === 'dark' ? '#FFFFFF' : '#191919'}
          fillOpacity={variant === 'dark' ? '0.92' : '0.9'}
        />
        <rect
          x="2"
          y="17.5"
          width="12.5"
          height="12.5"
          rx="3.5"
          fill={variant === 'dark' ? '#FFFFFF' : '#191919'}
          fillOpacity={variant === 'dark' ? '0.28' : '0.16'}
        />
        <path
          d="M17.5 21C17.5 19.067 19.067 17.5 21 17.5H26.5C28.433 17.5 30 19.067 30 21V26.5C30 28.433 28.433 30 26.5 30H21C19.067 30 17.5 28.433 17.5 26.5V21Z"
          stroke="#299D91"
          strokeWidth="2.4"
        />
      </svg>
      <span className={`${textSize} font-extrabold tracking-tight leading-none`}>
        <span className={primaryText}>CAMPUS</span>
        <span className={accentText}>grid</span>
      </span>
    </div>
  );
};
