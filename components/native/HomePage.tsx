import { Closing, Faq, HeroTool, Points, Section } from '@/components/Layout';
import { SiteFooter, SiteHeader } from '@/components/site/SiteChrome';
import { uiStringsFor } from '@/lib/ui-strings';
import LipSyncEditor from './LipSyncEditor';
import type { NativeRouteProps } from './registry';

export default function HomePage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const cta = content.ctas[0];
  return <>
    <SiteHeader config={config} route={route} />
    <main id="main-content" className="lip-home">
      <HeroTool id="tool" className="lip-hero" title={content.h1} lead={content.heroText}>
        <LipSyncEditor t={t} />
      </HeroTool>
      {content.sections.flatMap(section => {
        if (section.id === 'return') {
          const action = cta ? <a className="ss-primary" href="#tool">{cta.label}</a> : undefined;
          const closing = <Closing key={section.id} id={section.id} title={section.title} line={section.body} action={action} />;
          if (!content.faq?.length) return [closing];
          return [<Section key="faq" id="faq" title={t.homeFaq}><Faq items={content.faq} /></Section>, closing];
        }
        return [<Section key={section.id} id={section.id} title={section.title} lead={section.body} className={`lip-reading lip-${section.id}`}>
          {section.steps?.length ? <Points ordered items={section.steps.map(item => ({ ...item, text: item.body }))} /> : null}
          {section.items?.length ? <Points items={section.items.map(item => ({ ...item, text: item.body }))} /> : null}
        </Section>];
      })}
    </main>
    <SiteFooter config={config} />
  </>;
}
