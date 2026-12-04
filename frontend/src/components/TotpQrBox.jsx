import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy } from 'lucide-react';

export const TotpQrBox = ({ secret, otpauthUri }) => {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(otpauthUri, { width: 180, margin: 1 })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [otpauthUri]);

  function handleCopySecret() {
    navigator.clipboard?.writeText(secret);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  const groupedSecret = secret.replace(/(.{4})/g, '$1 ').trim();

  return (
    <div className="p-4 rounded-xl bg-[#F4F5F7] border border-[#E8E8E8] flex flex-col items-center gap-3 text-center">
      {qrDataUrl ? (
        <img
          src={qrDataUrl}
          alt="Scan with Authenticator App"
          className="w-40 h-40 rounded-lg bg-white p-2 border border-[#E8E8E8]"
        />
      ) : (
        <div className="w-40 h-40 rounded-lg bg-white border border-[#E8E8E8] animate-pulse" />
      )}
      <div className="w-full space-y-1">
        <p className="text-[11px] font-semibold text-[#525256]">Manual Setup Key</p>
        <div className="flex items-center justify-center gap-2">
          <code className="px-2.5 py-1 rounded bg-white border border-[#E8E8E8] font-mono-data text-xs text-[#191919] select-all">
            {groupedSecret}
          </code>
          <button
            type="button"
            onClick={handleCopySecret}
            className="p-1.5 rounded-md border border-[#E8E8E8] bg-white hover:border-[#299D91] text-[#525256] cursor-pointer"
            title="Copy setup key"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#299D91]" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
};
