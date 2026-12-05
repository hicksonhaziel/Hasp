import type { CommitmentState } from './types.js';

export type NodeInvoiceStatus = 'Open' | 'Cancelled' | 'Expired' | 'Received' | 'Paid' | 'MISSING';

export interface ReconciliationCandidate {
  commitmentId: string;
  dbState: CommitmentState;
  paymentHash: string | null;
  nodeInvoiceStatus: NodeInvoiceStatus;
  invoiceExpiresAtMs?: number;
  nowMs: number;
}

export interface ReconciliationDrift {
  commitmentId: string;
  paymentHash: string | null;
  dbState: CommitmentState;
  nodeInvoiceStatus: NodeInvoiceStatus;
  severity: 'WARN' | 'CRITICAL';
  reason: string;
}

/**
 * Compare Hasp DB commitment state against live Fiber node invoice truth (`P2-13` / `ENG-09`).
 */
export function detectCommitmentDrift(
  candidate: ReconciliationCandidate,
): ReconciliationDrift | null {
  const { commitmentId, dbState, paymentHash, nodeInvoiceStatus } = candidate;

  if (!paymentHash) {
    if (
      dbState === 'LOCKED' ||
      dbState === 'RELEASING' ||
      dbState === 'SETTLING' ||
      dbState === 'FORFEITED' ||
      dbState === 'PAID_OUT'
    ) {
      return {
        commitmentId,
        paymentHash: null,
        dbState,
        nodeInvoiceStatus,
        severity: 'CRITICAL',
        reason: `DB state is ${dbState} but commitment has no paymentHash`,
      };
    }
    return null;
  }

  if (nodeInvoiceStatus === 'MISSING') {
    return {
      commitmentId,
      paymentHash,
      dbState,
      nodeInvoiceStatus,
      severity: 'CRITICAL',
      reason: `Payment hash missing on Fiber node while DB state is ${dbState}`,
    };
  }

  if (dbState === 'LOCKED' && nodeInvoiceStatus !== 'Received') {
    return {
      commitmentId,
      paymentHash,
      dbState,
      nodeInvoiceStatus,
      severity: nodeInvoiceStatus === 'Paid' ? 'CRITICAL' : 'WARN',
      reason: `DB expects hold Received (LOCKED) but node reports ${nodeInvoiceStatus}`,
    };
  }

  if (dbState === 'RELEASED' && nodeInvoiceStatus === 'Received') {
    return {
      commitmentId,
      paymentHash,
      dbState,
      nodeInvoiceStatus,
      severity: 'CRITICAL',
      reason: 'DB shows RELEASED while Fiber node still holds Received TLC',
    };
  }

  if ((dbState === 'FORFEITED' || dbState === 'PAID_OUT') && nodeInvoiceStatus !== 'Paid') {
    return {
      commitmentId,
      paymentHash,
      dbState,
      nodeInvoiceStatus,
      severity: 'CRITICAL',
      reason: `DB expects settled Paid (${dbState}) but node reports ${nodeInvoiceStatus}`,
    };
  }

  if (dbState === 'LOCK_PENDING' && nodeInvoiceStatus === 'Received') {
    return {
      commitmentId,
      paymentHash,
      dbState,
      nodeInvoiceStatus,
      severity: 'WARN',
      reason: 'Hold already Received on node while DB is still LOCK_PENDING (sync needed)',
    };
  }

  return null;
}
