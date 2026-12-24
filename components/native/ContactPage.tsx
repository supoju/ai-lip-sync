import { Container, Points, Section, inline as renderCopy } from '@/components/Layout';
import { SiteFooter, SiteHeader } from '@/components/site/SiteChrome';
import { uiStringsFor } from '@/lib/ui-strings';
import ContactForm from './ContactForm';
import type { NativeRouteProps } from './registry';

export default function ContactPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return <>
    <SiteHeader config={config} route={route} />
    <main id="main-content" className="lip-contact">
      <Container className="lip-contact-desk">
        <div className="lip-contact-intro">
          <h1>{content.h1}</h1>
          <p>{renderCopy(content.heroText)}</p>
          <a href="/#tool">{config.brandName ?? 'AI Lip Sync'}</a>
        </div>
        <ContactForm t={t} />
      </Container>
      {content.sections.map(section => <Section key={section.id} id={section.id} title={section.title} lead={section.body} className="lip-reading">
        {section.items?.length ? <Points items={section.items} /> : null}
      </Section>)}
    </main>
    <SiteFooter config={config} />
  </>;
}
