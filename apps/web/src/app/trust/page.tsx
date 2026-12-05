import Link from 'next/link';
import { ShieldCheck } from '@phosphor-icons/react/dist/ssr';

export default function TrustAndTermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div
        style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
        className="space-y-6 rounded-3xl border p-6 shadow-sm sm:p-8"
      >
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--hasp-released)' }}>
          <ShieldCheck size={18} weight="duotone" /> Trust Model, Privacy & Terms
        </div>
        <h1 className="font-display text-3xl font-bold">How your deposit stays safe</h1>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-lg font-bold">1. Plain-Language Trust Model</h2>
          <p style={{ color: 'var(--hasp-text-muted)' }}>
            <strong>Deposits are not pooled and stay in the attendee&apos;s channel as a locked payment.</strong>{' '}
            Hasp&apos;s resolution service releases (<code className="font-mono text-xs">cancel_invoice</code>) or settles (<code className="font-mono text-xs">settle_invoice</code>) per the event policy.
          </p>
          <p style={{ color: 'var(--hasp-text-muted)' }}>
            We do <strong>not</strong> call Hasp &quot;trustless escrow&quot;. Under Fiber hold invoices, whoever holds the encrypted payment preimage can claim funds after grace if an attendee skips check-in. Hasp mitigates insider or operational risk by:
          </p>
          <ul style={{ color: 'var(--hasp-text-muted)' }} className="list-disc space-y-1 pl-5">
            <li>Generating a fresh random preimage per commitment, encrypted with AES-256-GCM and never written to logs.</li>
            <li>Requiring explicit engine state guards (<code className="font-mono text-xs">packages/engine</code>) so forfeits are impossible before event grace ends or inside the pre-expiry safety margin.</li>
            <li>Recording every state transition and manual override reason in an append-only audit log visible on every ticket.</li>
          </ul>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-lg font-bold">2. Check-In Honesty Notice</h2>
          <p style={{ color: 'var(--hasp-text-muted)' }}>
            Hasp uses rotating 30-second venue QRs, signed single-use personal QRs, and manual overrides with mandatory reasons. We never claim a QR code alone proves physical location; multi-signal checks make screenshot forwarding impractical for typical community events.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-lg font-bold">3. Testnet Disclaimer & Privacy</h2>
          <p style={{ color: 'var(--hasp-text-muted)' }}>
            Current deployments run exclusively on <strong>CKB Pudge Testnet</strong> (<code className="font-mono text-xs">Fibt</code>) with test funds carrying no real-world monetary value. Do not send mainnet funds. Hasp stores only minimal event registration data (name and email or Telegram handle for tickets and reminders).
          </p>
        </section>

        <div className="pt-2 text-xs">
          <Link href="/sandbox" className="font-semibold underline">
            Try the 3-minute Judge Sandbox →
          </Link>
        </div>
      </div>
    </main>
  );
}
