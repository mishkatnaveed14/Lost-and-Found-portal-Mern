import React from 'react';
import { Check, Circle } from 'lucide-react';
import { evaluatePasswordRules } from '../utils/passwordRules';

export const PasswordRequirements = ({ password }) => {
  const { checks } = evaluatePasswordRules(password);

  return (
    <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1">
      {checks.map((item) => (
        <div
          key={item.key}
          className={`flex items-center gap-1.5 text-[11px] font-medium transition-colors ${
            item.passed ? 'text-[#299D91]' : 'text-[#878787]'
          }`}
        >
          {item.passed ? (
            <Check className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Circle className="w-3 h-3 shrink-0 opacity-60" />
          )}
          <span>{item.label}</span>
        </div>
      ))}
    </div>
  );
};
