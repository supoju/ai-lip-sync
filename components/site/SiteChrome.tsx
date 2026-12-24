'use client';

import { usePathname } from 'next/navigation';
import { SiteEvents } from '@/components/SiteEvents';
import type { Route, SiteConfig } from '@/lib/site-config';
import { uiStringsFor } from '@/lib/ui-strings';

function BrandLink({ config }: { config: SiteConfig }) {
  return <a className="lip-brand" href="/">
    {config.brandLogo && <img src={config.brandLogo} width={30} height={30} alt="" />}
    <span>{config.brandName}</span>
  </a>;
}

function normalizePath(path: string) {
  return path.replace(/\/+$/, '') || '/';
}

export function SiteHeader({ config }: { config: SiteConfig; route?: Route; currentPath?: string }) {
  const t = uiStringsFor(config.language);
  const path = normalizePath(usePathname() ?? '/');
  const links = config.nav.map(link => <a key={link.href} href={link.href} aria-current={link.href.startsWith('/') && !link.href.includes('#') && normalizePath(link.href) === path ? 'page' : undefined}>{link.label}</a>);
  return <>
    <a className="lip-skip" href="#main-content">{t.chromeSkip}</a>
    <header className="lip-header">
      <div className="lip-header-row">
        <BrandLink config={config} />
        <nav className="lip-nav" aria-label={t.chromeNavigation}>{links}</nav>
        <details className="lip-phone-menu">
          <summary>{t.chromeMenu}</summary>
          <nav aria-label={t.chromeNavigation}>{links}</nav>
        </details>
      </div>
    </header>
    <SiteEvents />
  </>;
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  const t = uiStringsFor(config.language);
  return <footer className="lip-footer">
    <div className="lip-footer-wrap">
      <BrandLink config={config} />
      <nav aria-label={t.chromeFooter} className="lip-footer-groups">
        {config.footerGroups?.map(group => <div key={group.title}>
          <h2>{group.title}</h2>
          <ul>{group.links.map(link => <li key={link.href}><a href={link.href}>{link.label}</a></li>)}</ul>
        </div>)}
      </nav>
      {config.footerNote && <p className="lip-footer-note">{config.footerNote}</p>}
    </div>
  </footer>;
}
