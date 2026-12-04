import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export const Modal = ({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = 'max-w-lg',
}) => {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#191919]/45 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`w-full ${maxWidthClass} bg-white rounded-xl border border-[#E8E8E8] shadow-[0_20px_50px_rgba(0,0,0,0.16)] overflow-hidden`}>
        <div className="px-6 py-4 border-b border-[#E8E8E8] flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[#191919]">{title}</h2>
            {subtitle && <p className="text-xs text-[#878787] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-[#878787] hover:text-[#191919] hover:bg-[#F4F5F7] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 max-h-[82vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};
