'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CalendarPlus,
  Coins,
  CopySimple,
  DownloadSimple,
  FileText,
  MagnifyingGlass,
  PaintBrush,
  QrCode,
  SignOut,
  Sparkle,
  UserCircle,
  UserPlus,
  UsersThree,
  Wallet,
} from '@phosphor-icons/react';
import {
  API_BASE,
  apiFetch,
  clearSessionToken,
  formatAssetAmount,
  formatDateRange,
  saveSessionToken,
  shortHash,
} from '@/lib/api';
import { HaspAvatar } from '@/components/HaspAvatar';
import { FadeInView, MotionSurface, StaggerContainer, StaggerItem } from '@/components/MotionPrimitives';

interface EventItem {
  id: string;
  slug: string;
  title: string;
  event_type: string;
  organisation_id: string;
  organisation_name: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  deposit_amount_shannons: string;
  asset: string;
  forfeit_policy: string;
  registered_count: string;
  waitlisted_count: string;
  status: string;
  recurrence_rule?: string;
}

interface PayoutSummary {
  settledTotalRaw: string;
  paidOutTotalRaw: string;
  availableBalanceRaw: string;
  payouts: Array<{
    id: string;
    destination: string;
    amount_raw: string;
    asset: string;
    status: string;
    fiber_payment_hash: string | null;
    created_at: string;
  }>;
}

interface OrgRow {
  id: string;
  name: string;
  slug: string;
  accent_color: string | null;
  description: string | null;
  website_url: string | null;
  payout_destination: string | null;
}

interface OrgMember {
  id: string;
  role: 'owner' | 'admin' | 'checkin_staff';
  email: string;
  display_name: string;
}

export default function OrganiserDashboardPage() {
  const [user, setUser] = useState<{ email: string; displayName: string; role: string } | null>(null);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [payouts, setPayouts] = useState<PayoutSummary | null>(null);
  const [orgs, setOrgs] = useState<OrgRow[]>([]);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [destInvoice, setDestInvoice] = useState('');
  const [brandName, setBrandName] = useState('');
  const [brandColor, setBrandColor] = useState('#9EB3F7');
  const [brandDesc, setBrandDesc] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<'admin' | 'checkin_staff' | 'owner'>('checkin_staff');
  const [eventQuery, setEventQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [sess, evs, pay, orgRes] = await Promise.all([
        apiFetch<{ authenticated: boolean; user: typeof user }>('/api/auth/session'),
        apiFetch<{ events: EventItem[] }>('/api/events'),
        apiFetch<PayoutSummary>('/api/organiser/payouts'),
        apiFetch<{ organisations: OrgRow[] }>('/api/organisations').catch(() => ({ organisations: [] })),
      ]);
      setUser(sess.authenticated ? sess.user : null);
      setEvents(evs.events);
      setPayouts(pay);
      setOrgs(orgRes.organisations);
      const primaryOrg = orgRes.organisations[0];
      if (primaryOrg) {
        setBrandName(primaryOrg.name);
        setBrandColor(primaryOrg.accent_color || '#9EB3F7');
        setBrandDesc(primaryOrg.description || '');
        const memRes = await apiFetch<{ members: OrgMember[] }>(`/api/organisations/${primaryOrg.id}/members`).catch(
          () => ({ members: [] }),
        );
        setMembers(memRes.members);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleQuickSandboxLogin() {
    setBusy('login');
    setError(null);
    try {
      const res = await apiFetch<{ sessionToken: string }>('/api/auth/sandbox-login', {
        method: 'POST',
        body: '{}',
      });
      saveSessionToken(res.sessionToken);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleLogout() {
    await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => undefined);
    clearSessionToken();
    setUser(null);
  }

  async function handlePayout(sandboxPayout: boolean) {
    setBusy('payout');
    setError(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ paymentHash: string; amountRaw: string }>('/api/organiser/payouts', {
        method: 'POST',
        body: JSON.stringify(
          sandboxPayout ? { sandboxPayout: true } : { destinationInvoice: destInvoice.trim() },
        ),
      });
      setMsg(`Paid out ${formatAssetAmount(res.amountRaw, 'CKB')} via Fiber (${shortHash(res.paymentHash)}).`);
      setDestInvoice('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleCloneSeries(slug: string) {
    setBusy(`clone:${slug}`);
    setError(null);
    setMsg(null);
    try {
      const cloned = await apiFetch<{ slug: string; title: string }>(`/api/events/${slug}/clone`, {
        method: 'POST',
        body: JSON.stringify({ shiftDays: 7 }),
      });
      setMsg(`Scheduled next recurring session: ${cloned.title}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveBranding(e: React.FormEvent) {
    e.preventDefault();
    const orgId = orgs[0]?.id;
    if (!orgId) return;
    setBusy('branding');
    setError(null);
    setMsg(null);
    try {
      await apiFetch(`/api/organisations/${orgId}/branding`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: brandName.trim(),
          accentColor: brandColor.trim(),
          description: brandDesc.trim(),
        }),
      });
      setMsg('Organisation branding saved.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleInviteMember(e: React.FormEvent) {
    e.preventDefault();
    const orgId = orgs[0]?.id;
    if (!orgId || !memberEmail.trim()) return;
    setBusy('invite');
    setError(null);
    try {
      await apiFetch(`/api/organisations/${orgId}/members`, {
        method: 'POST',
        body: JSON.stringify({ email: memberEmail.trim(), role: memberRole }),
      });
      setMsg(`Added ${memberEmail.trim()} as ${memberRole}.`);
      setMemberEmail('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const filteredEvents = useMemo(() => {
    const q = eventQuery.trim().toLowerCase();
    if (!q) return events;
    return events.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.slug.toLowerCase().includes(q) ||
        e.asset.toLowerCase().includes(q),
    );
  }, [events, eventQuery]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <FadeInView>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3.5">
            <HaspAvatar role="organiser" size={50} alt="Organiser host avatar" />
            <div>
              <div
                style={{ color: 'var(--hasp-locked)' }}
                className="font-mono text-xs font-semibold uppercase tracking-wider"
              >
                ORGANISER STUDIO & TREASURY
              </div>
              <h1 className="font-display text-3xl tracking-tight">Organiser Console</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {user ? (
              <div
                style={{
                  backgroundColor: 'var(--hasp-surface)',
                  borderColor: 'var(--hasp-border)',
                }}
                className="flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs"
              >
                <UserCircle size={16} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
                <span className="font-medium">{user.email}</span>
                <span
                  style={{
                    backgroundColor: 'var(--hasp-locked-soft)',
                    color: 'var(--hasp-locked)',
                  }}
                  className="rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase"
                >
                  {user.role}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Sign out"
                  className="ml-1 opacity-70 hover:opacity-100"
                >
                  <SignOut size={15} weight="duotone" />
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={handleQuickSandboxLogin}
                  style={{
                    backgroundColor: 'var(--hasp-locked-soft)',
                    color: 'var(--hasp-locked)',
                  }}
                  className="inline-flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-semibold"
                >
                  <Sparkle size={14} weight="duotone" />
                  1-Click Sandbox Sign-In
                </button>
                <Link
                  href="/organiser/login"
                  style={{
                    borderColor: 'var(--hasp-border)',
                    backgroundColor: 'var(--hasp-surface)',
                  }}
                  className="inline-flex items-center gap-1.5 rounded-2xl border px-4 py-2.5 text-xs font-semibold"
                >
                  Magic Link Login
                </Link>
              </div>
            )}

            <Link
              href="/organiser/new"
              style={{
                backgroundColor: 'var(--hasp-primary)',
                color: 'var(--hasp-primary-text)',
              }}
              className="inline-flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-semibold shadow-sm"
            >
              <CalendarPlus size={16} weight="duotone" />
              Create Event
            </Link>
          </div>
        </div>
      </FadeInView>

      {error && (
        <div
          style={{ backgroundColor: 'var(--hasp-danger-soft)', color: 'var(--hasp-danger)' }}
          className="mt-5 rounded-2xl p-3.5 text-xs font-medium"
        >
          {error}
        </div>
      )}

      {msg && (
        <div
          style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }}
          className="mt-5 rounded-2xl p-3.5 text-xs font-semibold"
        >
          {msg}
        </div>
      )}

      {/* Settlement Balance & Withdrawal Card */}
      <FadeInView delay={0.08} className="mt-6">
        <MotionSurface className="p-6">
          <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6">
              <div className="flex items-center gap-2 font-mono text-xs font-semibold" style={{ color: 'var(--hasp-locked)' }}>
                <Coins size={16} weight="duotone" />
                SETTLED FORFEITS AVAILABLE FOR WITHDRAWAL
              </div>
              <div className="mt-2 font-display text-3xl sm:text-4xl">
                {formatAssetAmount(payouts?.availableBalanceRaw ?? '0', 'CKB')}
              </div>
              <div className="mt-2 flex flex-wrap gap-4 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                <span>Total settled: {formatAssetAmount(payouts?.settledTotalRaw ?? '0', 'CKB')}</span>
                <span>Already withdrawn: {formatAssetAmount(payouts?.paidOutTotalRaw ?? '0', 'CKB')}</span>
              </div>
            </div>

            <div className="space-y-2.5 lg:col-span-6">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={destInvoice}
                  onChange={(e) => setDestInvoice(e.target.value)}
                  placeholder="Paste destination Fiber invoice (fibt1...)"
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="flex-1 rounded-2xl border px-3.5 py-2.5 font-mono text-xs outline-none"
                />
                <button
                  type="button"
                  disabled={busy !== null || !destInvoice.trim()}
                  onClick={() => handlePayout(false)}
                  style={{
                    backgroundColor: 'var(--hasp-primary)',
                    color: 'var(--hasp-primary-text)',
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-semibold disabled:opacity-45"
                >
                  <Wallet size={15} weight="duotone" />
                  Withdraw to Invoice
                </button>
              </div>
              <button
                type="button"
                disabled={busy !== null || BigInt(payouts?.availableBalanceRaw ?? '0') <= 0n}
                onClick={() => handlePayout(true)}
                style={{
                  backgroundColor: 'var(--hasp-locked-soft)',
                  color: 'var(--hasp-locked)',
                }}
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-45"
              >
                <Sparkle size={14} weight="duotone" />
                Execute Testnet Sandbox Withdrawal
              </button>
            </div>
          </div>

          {payouts && payouts.payouts.length > 0 && (
            <div className="mt-5 border-t pt-4" style={{ borderColor: 'var(--hasp-border)' }}>
              <div className="text-xs font-semibold">Recent Fiber Withdrawals</div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {payouts.payouts.slice(0, 4).map((p) => (
                  <div
                    key={p.id}
                    style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
                    className="flex items-center justify-between rounded-xl px-3 py-2 font-mono text-[11px]"
                  >
                    <span>
                      {formatAssetAmount(p.amount_raw, p.asset || 'CKB')} · {p.status}
                    </span>
                    <span style={{ color: 'var(--hasp-text-muted)' }}>
                      {shortHash(p.fiber_payment_hash)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </MotionSurface>
      </FadeInView>

      {/* Events Directory */}
      <section className="mt-8">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <h2 className="font-display text-2xl">Your Events &amp; Series ({filteredEvents.length})</h2>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <MagnifyingGlass size={14} weight="duotone" className="absolute left-3 top-1/2 -translate-y-1/2 opacity-60" />
              <input
                type="text"
                value={eventQuery}
                onChange={(e) => setEventQuery(e.target.value)}
                placeholder="Filter by title or asset..."
                style={{
                  backgroundColor: 'var(--hasp-surface)',
                  borderColor: 'var(--hasp-border)',
                }}
                className="rounded-xl border py-1.5 pl-8 pr-3 text-xs outline-none"
              />
            </div>
            <Link
              href="/organiser/staff"
              style={{ color: 'var(--hasp-locked)' }}
              className="text-xs font-semibold underline"
            >
              Open Door Staff Scanner
            </Link>
          </div>
        </div>

        <StaggerContainer className="mt-4 grid gap-4 md:grid-cols-2">
          {filteredEvents.map((ev) => (
            <StaggerItem key={ev.id}>
              <MotionSurface interactive className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        style={{
                          backgroundColor: 'var(--hasp-locked-soft)',
                          color: 'var(--hasp-locked)',
                        }}
                        className="rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase"
                      >
                        {ev.event_type} · {ev.status}
                      </span>
                      <span className="font-mono text-xs font-semibold">
                        {formatAssetAmount(ev.deposit_amount_shannons, ev.asset)}
                      </span>
                    </div>
                    <h3 className="mt-2 font-display text-xl leading-snug">{ev.title}</h3>
                    <div className="mt-1 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                      {formatDateRange(ev.starts_at, ev.ends_at)} · Policy: {ev.forfeit_policy}
                    </div>
                  </div>
                  <div className="text-right font-mono text-xs">
                    <div className="font-bold">
                      {ev.registered_count}/{ev.capacity}
                    </div>
                    <div style={{ color: 'var(--hasp-text-muted)' }}>committed</div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 border-t pt-4 text-xs" style={{ borderColor: 'var(--hasp-border)' }}>
                  <Link
                    href={`/organiser/${ev.slug}`}
                    style={{
                      backgroundColor: 'var(--hasp-primary)',
                      color: 'var(--hasp-primary-text)',
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-semibold"
                  >
                    Manage Event <ArrowRight size={13} weight="duotone" />
                  </Link>
                  <Link
                    href={`/organiser/${ev.slug}/qr`}
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-semibold"
                  >
                    <QrCode size={14} weight="duotone" /> Door QR
                  </Link>
                  <Link
                    href={`/organiser/${ev.slug}/report`}
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-semibold"
                  >
                    <FileText size={14} weight="duotone" /> Field Report
                  </Link>
                  <a
                    href={`${API_BASE}/api/events/${ev.slug}/export.csv`}
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-semibold"
                  >
                    <DownloadSimple size={14} weight="duotone" /> CSV
                  </a>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => handleCloneSeries(ev.slug)}
                    style={{
                      backgroundColor: 'var(--hasp-locked-soft)',
                      color: 'var(--hasp-locked)',
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 font-semibold"
                  >
                    <CopySimple size={14} weight="duotone" /> +7d Series
                  </button>
                </div>
              </MotionSurface>
            </StaggerItem>
          ))}
        </StaggerContainer>
      </section>

      {/* Multi-user Team & Organisation Branding (ORG-17 / ORG-08) */}
      {orgs[0] && (
        <section className="mt-8 grid gap-6 lg:grid-cols-2">
          <MotionSurface className="p-6">
            <div className="flex items-center gap-2 font-display text-xl">
              <PaintBrush size={19} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
              Organisation Branding
            </div>
            <p className="mt-1 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
              Customize your community profile shown across public event listings and widgets.
            </p>
            <form onSubmit={handleSaveBranding} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="font-semibold">Organisation Name</label>
                <input
                  type="text"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="mt-1 w-full rounded-xl border px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-1">
                  <label className="font-semibold">Accent Hex</label>
                  <input
                    type="text"
                    value={brandColor}
                    onChange={(e) => setBrandColor(e.target.value)}
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="mt-1 w-full rounded-xl border px-3 py-2 font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="font-semibold">Tagline</label>
                  <input
                    type="text"
                    value={brandDesc}
                    onChange={(e) => setBrandDesc(e.target.value)}
                    placeholder="Weekly Fiber builders meetup"
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="mt-1 w-full rounded-xl border px-3 py-2"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={busy !== null}
                style={{
                  backgroundColor: 'var(--hasp-primary)',
                  color: 'var(--hasp-primary-text)',
                }}
                className="rounded-xl px-4 py-2 font-semibold"
              >
                {busy === 'branding' ? 'Saving...' : 'Save Branding'}
              </button>
            </form>
          </MotionSurface>

          <MotionSurface className="p-6">
            <div className="flex items-center gap-2 font-display text-xl">
              <UsersThree size={19} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
              Team Roles ({members.length})
            </div>
            <p className="mt-1 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
              Invite event hosts or check-in-only door staff for your organisation.
            </p>
            <div className="mt-3 space-y-2">
              {members.map((m) => (
                <div
                  key={m.id}
                  style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
                  className="flex items-center justify-between rounded-xl px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold">{m.display_name}</span> ·{' '}
                    <span style={{ color: 'var(--hasp-text-muted)' }}>{m.email}</span>
                  </div>
                  <span className="font-mono text-[11px] uppercase" style={{ color: 'var(--hasp-locked)' }}>
                    {m.role}
                  </span>
                </div>
              ))}
            </div>
            <form onSubmit={handleInviteMember} className="mt-4 flex flex-col gap-2 sm:flex-row text-xs">
              <input
                type="email"
                required
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                placeholder="teammate@org.org"
                style={{
                  backgroundColor: 'var(--hasp-surface-muted)',
                  borderColor: 'var(--hasp-border)',
                }}
                className="flex-1 rounded-xl border px-3 py-2"
              />
              <select
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value as typeof memberRole)}
                style={{
                  backgroundColor: 'var(--hasp-surface-muted)',
                  borderColor: 'var(--hasp-border)',
                }}
                className="rounded-xl border px-3 py-2"
              >
                <option value="checkin_staff">checkin_staff</option>
                <option value="admin">admin</option>
                <option value="owner">owner</option>
              </select>
              <button
                type="submit"
                disabled={busy !== null}
                style={{
                  backgroundColor: 'var(--hasp-locked-soft)',
                  color: 'var(--hasp-locked)',
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 font-semibold"
              >
                <UserPlus size={14} weight="duotone" />
                Add
              </button>
            </form>
          </MotionSurface>
        </section>
      )}
    </main>
  );
}
