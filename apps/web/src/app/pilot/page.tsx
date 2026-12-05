import Link from 'next/link';
import { ClipboardText } from '@phosphor-icons/react/dist/ssr';

export default function PilotProtocolPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div
        style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
        className="space-y-6 rounded-3xl border p-6 shadow-sm sm:p-8"
      >
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--hasp-locked)' }}>
          <ClipboardText size={18} weight="duotone" /> Pilot Protocol
        </div>
        <h1 className="font-display text-3xl font-bold">Measuring attendance honestly</h1>
        <p style={{ color: 'var(--hasp-text-muted)' }} className="text-sm leading-relaxed">
          Peer-reviewed studies (Cochrane 7 RCTs) show reminders alone improve attendance (67.8% → 78.6%). To avoid overclaiming, Hasp&apos;s pilot tests refundable deposits vs. a reminder-only control arm where both groups receive identical reminders.
        </p>

        <div
          style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
          className="space-y-2 rounded-2xl border p-4 text-xs"
        >
          <div className="font-semibold">Pre-Registered Pilot Hypotheses</div>
          <ul style={{ color: 'var(--hasp-text-muted)' }} className="list-disc space-y-1 pl-4">
            <li><strong>H1:</strong> Deposit arm reduces no-shows by ≥40% relative to reminder-only control.</li>
            <li><strong>H2:</strong> ≥95% of check-in releases complete in under 3s with zero fee.</li>
            <li><strong>H3:</strong> ≥60% of invited RSVPs confirm their lock within the 24–36h window.</li>
            <li><strong>H4:</strong> Zero fund-loss incidents and 100% database-to-node reconciliation.</li>
          </ul>
        </div>

        <section className="space-y-2 text-xs leading-relaxed" style={{ color: 'var(--hasp-text-muted)' }}>
          <div className="font-semibold text-sm" style={{ color: 'var(--hasp-text)' }}>
            Participant Consent Notice (Testnet Pilot)
          </div>
          <p>
            By registering for the pilot session, you understand that deposits use Nervos Fiber Testnet tokens, funds return automatically upon check-in or event cancellation, and aggregate anonymous attendance rates may appear in the public Hasp hackathon report.
          </p>
        </section>

        <div className="pt-2 text-xs">
          <Link href="/organiser/new" className="font-semibold underline">
            Configure an A/B pilot event →
          </Link>
        </div>
      </div>
    </main>
  );
}
