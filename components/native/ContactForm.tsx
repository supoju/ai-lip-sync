'use client';

import { useRef, useState, type FormEvent } from 'react';
import type { UiStrings } from '@/lib/ui-strings';

export default function ContactForm({ t }: { t: UiStrings }) {
  const sending = useRef(false);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get('email') ?? '').trim();
    const message = String(data.get('message') ?? '').trim();
    if (message.length < 10) {
      setStatus(t.contactInvalid);
      return;
    }
    sending.current = true;
    setPending(true);
    setStatus('');
    try {
      const response = await fetch('/api/_site/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, message, path: '/contact/' }),
      });
      if (!response.ok) {
        setStatus(response.status === 429 ? t.contactRateLimited : response.status === 400 ? t.contactInvalid : t.contactRetry);
        return;
      }
      const result: { ok?: boolean } = await response.json();
      if (!result.ok) {
        setStatus(t.contactRetry);
        return;
      }
      form.reset();
      setStatus(t.contactSent);
    } catch {
      setStatus(t.contactRetry);
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  return <form data-shipsite-contact className="lip-contact-form" onSubmit={submit} aria-busy={pending}>
    <label>{t.contactEmail}<input name="email" type="email" autoComplete="email" maxLength={254} required readOnly={pending} /></label>
    <label>{t.contactMessage}<textarea name="message" rows={6} minLength={10} maxLength={4000} required readOnly={pending} /></label>
    <button className="ss-primary" type="submit" disabled={pending}>{pending ? t.contactSending : t.contactSend}</button>
    <p data-shipsite-status role="status" aria-live="polite">{status}</p>
  </form>;
}
