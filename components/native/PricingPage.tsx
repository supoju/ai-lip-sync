import { Faq, Section, inline as renderCopy } from '@/components/Layout';
import { SiteFooter, SiteHeader } from '@/components/site/SiteChrome';
import { uiStringsFor } from '@/lib/ui-strings';
import type { NativeRouteProps } from './registry';

export default function PricingPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return <>
    <SiteHeader route={route} config={config} />
    <main id="main-content">
      <Section title={content.h1} lead={content.heroText} level={1} className="lip-policy-hero" />
      {content.sections.map(section => <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
        {section.id === 'plans' && <>
          <div className="lip-price-grid">{section.items?.map((item, index) => <article key={item.body}>
            <h3>{item.title}</h3><p>{renderCopy(item.body)}</p>
            {index === 0 && <a href="/#tool">{t.pricingOpenEditor}</a>}
          </article>)}</div>
          <p>{t.pricingSalesUnavailable}</p>
        </>}
        {section.table && <>
          <div className="ss-scroll" tabIndex={0} role="region" aria-label={section.title}>
            <table className="ss-table lip-price-table">
              {section.table.caption && <caption>{section.table.caption}</caption>}
              <thead><tr>{section.table.columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
              <tbody>{section.table.rows.map(row => <tr key={row.cells[0]}>{row.cells.map((cell, index) => index === 0 ? <th key={index} scope="row">{cell}</th> : <td key={index}>{cell}</td>)}</tr>)}</tbody>
            </table>
          </div>
          {section.table.lastCheckedAt && <time dateTime={section.table.lastCheckedAt}>{section.table.lastCheckedAt}</time>}
        </>}
        {section.id === 'faq' && content.faq && <Faq items={content.faq} />}
      </Section>)}
    </main>
    <SiteFooter config={config} />
  </>;
}
