import { Section } from '@/components/Layout';
import { SiteFooter, SiteHeader } from '@/components/site/SiteChrome';
import type { NativeRouteProps } from './registry';

export default function PrivacyPage({ route, content, config }: NativeRouteProps) {
  return <>
    <SiteHeader config={config} route={route} />
    <main id="main-content" className="lip-policy lip-privacy">
      <Section title={content.h1} lead={content.heroText} level={1} className="lip-policy-head">
        <nav className="lip-policy-index">{content.sections.map(s => <a key={s.id} href={`#${s.id}`}>{s.title}</a>)}</nav>
        <a href="/#tool">{config.brandName}</a>
      </Section>
      {content.sections.map(s => <Section key={s.id} id={s.id} title={s.title} className="lip-policy-body">{s.body}</Section>)}
    </main>
    <SiteFooter config={config} />
  </>;
}
