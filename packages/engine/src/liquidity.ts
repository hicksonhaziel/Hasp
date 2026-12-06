export interface ChannelLiquidityInput {
  channelId: string;
  nodeId: string;
  peerPubkey: string;
  enabled: boolean;
  localBalanceRaw: bigint;
  remoteBalanceRaw: bigint;
  pendingTlcCount: number;
}

export interface ChannelLiquidityAssessment {
  channelId: string;
  nodeId: string;
  hardTlcLimit: number;
  softRouteCap: number;
  tlcUtilizationPct: number;
  routeProbabilityEstimate: number;
  status: 'HEALTHY' | 'NEAR_ROUTE_CAP' | 'CONGESTED' | 'LOW_INBOUND' | 'DISABLED';
  canAcceptHold: boolean;
  canSendPayout: boolean;
}

const HARD_TLC_LIMIT = 125;
// Spike S6 finding: 0.95^n falls below 0.01 pathfinder probability around ~30 pending holds
const SOFT_ROUTE_CAP = 30;

/**
 * Evaluate a single channel against Spike S6 TLC / pathfinder routing bounds (`ENG-10`).
 */
export function assessChannelLiquidity(
  ch: ChannelLiquidityInput,
  minDepositRaw = 100_000_000n,
): ChannelLiquidityAssessment {
  const tlcUtilizationPct = Math.round((ch.pendingTlcCount / HARD_TLC_LIMIT) * 100);
  const routeProbabilityEstimate = Number(Math.pow(0.95, ch.pendingTlcCount).toFixed(4));

  let status: ChannelLiquidityAssessment['status'] = 'HEALTHY';
  if (!ch.enabled) {
    status = 'DISABLED';
  } else if (ch.pendingTlcCount >= SOFT_ROUTE_CAP) {
    status = 'CONGESTED';
  } else if (ch.pendingTlcCount >= Math.floor(SOFT_ROUTE_CAP * 0.75)) {
    status = 'NEAR_ROUTE_CAP';
  } else if (ch.remoteBalanceRaw < minDepositRaw) {
    status = 'LOW_INBOUND';
  }

  return {
    channelId: ch.channelId,
    nodeId: ch.nodeId,
    hardTlcLimit: HARD_TLC_LIMIT,
    softRouteCap: SOFT_ROUTE_CAP,
    tlcUtilizationPct,
    routeProbabilityEstimate,
    status,
    canAcceptHold: ch.enabled && ch.pendingTlcCount < SOFT_ROUTE_CAP,
    canSendPayout: ch.enabled && ch.localBalanceRaw >= minDepositRaw && ch.pendingTlcCount < SOFT_ROUTE_CAP,
  };
}

/**
 * Select the least-congested channel shard across available organiser/hub channels (`ENG-11`).
 */
export function selectShardedChannelPlan(params: {
  channels: ChannelLiquidityInput[];
  requiredAmountRaw: bigint;
}): {
  selectedChannelId: string | null;
  shardRequired: boolean;
  totalRemainingHoldSlots: number;
  recommendation: string;
} {
  const active = params.channels.filter((c) => c.enabled);
  const eligible = active
    .filter((c) => c.pendingTlcCount < SOFT_ROUTE_CAP && c.remoteBalanceRaw >= params.requiredAmountRaw)
    .sort((a, b) => a.pendingTlcCount - b.pendingTlcCount);

  const totalRemainingHoldSlots = active.reduce(
    (sum, c) => sum + Math.max(0, SOFT_ROUTE_CAP - c.pendingTlcCount),
    0,
  );

  if (eligible.length === 0) {
    return {
      selectedChannelId: null,
      shardRequired: true,
      totalRemainingHoldSlots,
      recommendation:
        'All existing channels exceed the 30-hold routing probability cap or lack inbound liquidity; open an additional sharded channel.',
    };
  }

  const chosen = eligible[0]!;
  const shardRequired = eligible.length > 1 || chosen.pendingTlcCount >= 24;
  return {
    selectedChannelId: chosen.channelId,
    shardRequired,
    totalRemainingHoldSlots,
    recommendation:
      shardRequired
        ? `Route via shard ${chosen.channelId.slice(0, 10)} (${chosen.pendingTlcCount}/${SOFT_ROUTE_CAP} soft route slots used); additional shard advisable above 30 holds.`
        : `Healthy single channel ${chosen.channelId.slice(0, 10)} (${chosen.pendingTlcCount}/${SOFT_ROUTE_CAP} soft slots used).`,
  };
}
