import React from 'react';
import { useTranslation } from '@shenbi/i18n';
import { companyBranding } from '../assets/branding';
import './status-bar.css';

export function StatusBar() {
  const { t } = useTranslation('editorUi');

  return (
    <footer className="editor-status-bar" aria-label={t('statusBar.brand')} tabIndex={0}>
      <div className="editor-status-bar__content">
        <img
          className="editor-status-bar__logo"
          src={companyBranding.logoUrl}
          alt={t('statusBar.brand')}
        />
        <div className="editor-status-bar__info">
          <a href={companyBranding.filingUrl} target="_blank" rel="noopener noreferrer">
            {companyBranding.filingNumber}
          </a>
          <span aria-hidden="true">|</span>
          <span>{t('statusBar.copyright', { company: companyBranding.companyName })}</span>
        </div>
        <span className="editor-status-bar__hotline">
          {t('statusBar.hotline', { phone: companyBranding.supportPhone })}
        </span>
      </div>
    </footer>
  );
}
