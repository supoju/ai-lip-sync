import { Container, Points, inline as renderCopy } from '@/components/Layout';
import { SiteFooter, SiteHeader } from '@/components/site/SiteChrome';
import { uiStringsFor } from '@/lib/ui-strings';
import ContactForm from './ContactForm';
import type { NativeRouteProps } from './registry';

export default function ContactPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return <>
    <SiteHeader config={config} route={route} />
    <main id="main-content" className="lip-contact">
      <Container className="py-section ss-stack max-w-content">
        <div className="ss-head">
          <h1 className="text-5 font-bold leading-tight text-balance">{content.h1}</h1>
          <p className="text-balance">{renderCopy(content.heroText)}</p>
          <a href="/#tool">{config.brandName ?? 'AI Lip Sync'}</a>
        </div>
        <ContactForm t={t} />
        {content.sections.map(section => (
          <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="pt-section ss-stack">
            <div className="ss-head">
              <h2 id={`${section.id}-title`} className="text-title font-bold leading-tight">{section.title}</h2>
              <p>{renderCopy(section.body)}</p>
            </div>
            {section.items?.length ? <Points items={section.items.map(item => ({ title: item.title, text: renderCopy(item.body) }))} /> : null}
          </section>
        ))}
      </Container>
    </main>
    <SiteFooter config={config} />
  </>;
}
