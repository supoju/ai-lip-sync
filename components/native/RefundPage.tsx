import { Section } from '@/components/Layout';
import { SiteFooter, SiteHeader } from '@/components/site/SiteChrome';
import type { NativeRouteProps } from './registry';

export default function RefundPage({ route, content, config }: NativeRouteProps) {
  return <>
    <SiteHeader config={config} route={route} />
    <main id="main-content" className="lip-policy lip-refund">
      <Section title={content.h1} lead={content.heroText} level={1} className="lip-policy-head">
        <a href="/contact/">{(config.footerGroups ?? []).flatMap(group => group.links).find(link => link.href === "/contact/")?.label}</a>
        <a href="/#tool">{config.brandName}</a>
      </Section>
      {content.sections.map(s => <Section key={s.id} id={s.id} title={s.title} className="lip-policy-body">{s.body}</Section>)}
    </main>
    <SiteFooter config={config} />
  </>;
}
