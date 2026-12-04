export type HexString = `0x${string}`;

export type Currency = 'Fibb' | 'Fibt' | 'Fibd';

export type HashAlgorithm = 'sha256' | 'ckb_hash';

export type CkbInvoiceStatus = 'Open' | 'Cancelled' | 'Expired' | 'Received' | 'Paid';

export type PaymentStatus = 'Created' | 'Inflight' | 'Success' | 'Failed';

export interface Script {
  code_hash: HexString;
  hash_type: 'data' | 'type' | 'data1' | 'data2';
  args: HexString;
}

export interface NodeInfo {
  version: string;
  commit_hash: string;
  pubkey: string;
  features: string[];
  node_name?: string | null;
  addresses: string[];
  chain_hash: HexString;
  open_channel_auto_accept_min_ckb_funding_amount: HexString;
  auto_accept_channel_ckb_funding_amount: HexString;
  default_funding_lock_script: Script;
  tlc_expiry_delta: HexString;
  tlc_min_value: HexString;
  tlc_fee_proportional_millionths: HexString;
  channel_count: HexString;
  pending_channel_count: HexString;
  peers_count: HexString;
  udt_cfg_infos: unknown[];
}

export interface PeerInfo {
  pubkey: string;
  address: string;
}

export interface ListPeersResult {
  peers: PeerInfo[];
}

export interface ConnectPeerParams {
  address?: string;
  pubkey?: string;
  save?: boolean;
  addr_type?: 'tcp' | 'ws' | 'wss' | 'all';
}

export interface OpenChannelParams {
  pubkey: string;
  funding_amount: HexString;
  public?: boolean;
  one_way?: boolean;
  funding_udt_type_script?: Script;
  shutdown_script?: Script;
  commitment_delay_epoch?: HexString;
  commitment_fee_rate?: HexString;
  funding_fee_rate?: HexString;
  tlc_expiry_delta?: HexString;
  tlc_min_value?: HexString;
  tlc_fee_proportional_millionths?: HexString;
  max_tlc_value_in_flight?: HexString;
  max_tlc_number_in_flight?: HexString;
}

export interface OpenChannelResult {
  temporary_channel_id: HexString;
}

export interface AcceptChannelParams {
  temporary_channel_id: HexString;
  funding_amount: HexString;
  shutdown_script?: Script;
  max_tlc_value_in_flight?: HexString;
  max_tlc_number_in_flight?: HexString;
  tlc_min_value?: HexString;
  tlc_fee_proportional_millionths?: HexString;
  tlc_expiry_delta?: HexString;
}

export interface AcceptChannelResult {
  channel_id: HexString;
}

export interface Channel {
  channel_id: HexString;
  is_public: boolean;
  is_acceptor?: boolean;
  is_one_way: boolean;
  channel_outpoint?: string | null;
  pubkey?: string;
  peer_id?: string;
  channel_features?: string;
  funding_udt_type_script?: Script | null;
  state: { state_name: string; state_flags?: string[] | string } | string;
  local_balance: HexString;
  offered_tlc_balance: HexString;
  remote_balance: HexString;
  received_tlc_balance: HexString;
  pending_tlcs: unknown[];
  latest_commitment_transaction_hash?: HexString | null;
  created_at: HexString;
  enabled: boolean;
  tlc_expiry_delta: HexString;
  tlc_fee_proportional_millionths: HexString;
}

export interface ListChannelsParams {
  pubkey?: string;
  include_closed?: boolean;
}

export interface ListChannelsResult {
  channels: Channel[];
}

export interface ShutdownChannelParams {
  channel_id: HexString;
  close_script?: Script;
  force?: boolean;
  fee_rate?: HexString;
}

export interface NewInvoiceParams {
  amount: HexString;
  description?: string;
  currency: Currency;
  payment_preimage?: HexString;
  payment_hash?: HexString;
  expiry?: HexString;
  fallback_address?: string;
  final_expiry_delta?: HexString;
  udt_type_script?: Script;
  hash_algorithm?: HashAlgorithm;
  allow_mpp?: boolean;
  allow_trampoline_routing?: boolean;
}

export interface CkbInvoice {
  currency: Currency;
  amount?: HexString | null;
  data: {
    timestamp: HexString;
    payment_hash: HexString;
    attrs: unknown[];
  };
}

export interface InvoiceResult {
  invoice_address: string;
  invoice: CkbInvoice;
}

export interface GetInvoiceParams {
  payment_hash: HexString;
  tenant_id?: string;
}

export interface GetInvoiceResult {
  invoice_address: string;
  invoice: CkbInvoice;
  status: CkbInvoiceStatus;
}

export interface CancelInvoiceParams {
  payment_hash: HexString;
}

export interface SettleInvoiceParams {
  payment_hash: HexString;
  payment_preimage: HexString;
}

export interface SendPaymentParams {
  target_pubkey?: string;
  amount?: HexString;
  payment_hash?: HexString;
  final_tlc_expiry_delta?: HexString;
  tlc_expiry_limit?: HexString;
  invoice?: string;
  timeout?: HexString;
  max_fee_amount?: HexString;
  max_fee_rate?: HexString;
  max_parts?: HexString;
  trampoline_hops?: string[];
  keysend?: boolean;
  udt_type_script?: Script;
  allow_self_payment?: boolean;
  hop_hints?: unknown[];
  dry_run?: boolean;
}

export interface GetPaymentResult {
  payment_hash: HexString;
  status: PaymentStatus;
  created_at: HexString;
  last_updated_at: HexString;
  failed_error?: string | null;
  fee: HexString;
  custom_records?: Record<string, HexString> | null;
}

export interface GraphNodesParams {
  limit?: HexString;
  after?: HexString;
}

export interface GraphChannelsParams {
  limit?: HexString;
  after?: HexString;
}
