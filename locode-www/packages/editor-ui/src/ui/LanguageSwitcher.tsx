import React, { useEffect, useRef, useState } from 'react';
import { Check, Languages } from 'lucide-react';
import { type SupportedLocale, useTranslation } from '@shenbi/i18n';
import { TooltipButton } from './FloatingTooltip';

interface LanguageSwitcherProps {
  locale: SupportedLocale;
  onChangeLocale: (locale: SupportedLocale) => void;
}

const locales: { id: SupportedLocale; name: string }[] = [
  { id: 'zh-CN', name: '简体中文' },
  { id: 'en-US', name: 'English' },
];

export function LanguageSwitcher({ locale, onChangeLocale }: LanguageSwitcherProps) {
  const { t } = useTranslation('editorUi');
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="relative" ref={dropdownRef}>
      <TooltipButton
        label={t('titleBar.changeLanguage')}
        aria-label={t('statusBar.language')}
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center gap-1.5 p-1.5 rounded transition-colors ${
          isOpen
            ? 'bg-bg-panel text-primary'
            : 'text-text-secondary hover:text-text-primary hover:bg-bg-panel'
        }`}
      >
        <Languages size={16} />
      </TooltipButton>
      {isOpen && (
        <div className="absolute top-full right-0 mt-1 w-40 bg-bg-panel border border-border-ide rounded shadow-lg py-1 z-50 !text-[14px]">
          <div className="px-3 py-1.5 text-[10px] font-bold text-text-secondary uppercase tracking-wider border-b border-border-ide mb-1">
            {t('titleBar.selectLanguage')}
          </div>
          {locales.map((option) => (
            <button
              key={option.id}
              aria-pressed={locale === option.id}
              onClick={() => {
                onChangeLocale(option.id);
                setIsOpen(false);
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 !text-[14px] text-text-primary hover:bg-bg-activity-bar transition-colors text-left"
            >
              <div className="w-4 flex justify-center">
                {locale === option.id ? <Check size={14} className="text-primary" /> : null}
              </div>
              {option.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
