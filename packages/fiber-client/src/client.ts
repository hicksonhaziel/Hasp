import { sanitizeForEvidence, type EvidenceSink } from './evidence.js';
import type {
  AcceptChannelParams,
  AcceptChannelResult,
  CancelInvoiceParams,
  ConnectPeerParams,
  GetInvoiceParams,
  GetInvoiceResult,
  GetPaymentResult,
  GraphChannelsParams,
  GraphNodesParams,
  HexString,
  InvoiceResult,
  ListChannelsParams,
  ListChannelsResult,
  ListPeersResult,
  NewInvoiceParams,
  NodeInfo,
  OpenChannelParams,
  OpenChannelResult,
  SendPaymentParams,
  SettleInvoiceParams,
  ShutdownChannelParams,
} from './types.js';

export class FiberRpcError extends Error {
  constructor(
    public readonly method: string,
    public readonly code: number,
    message: string,
    public readonly data?: unknown,
  ) {
    super(`Fiber RPC error in ${method} (${code}): ${message}`);
    this.name = 'FiberRpcError';
  }
}

export interface FiberClientOptions {
  rpcUrl: string;
  nodeLabel: string;
  authToken?: string;
  evidenceSink?: EvidenceSink;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

interface JsonRpcResponse<T> {
  jsonrpc: '2.0';
  id: number;
  result?: T;
  error?: { code: number; message: string; data?: unknown };
}

/**
 * Typed JSON-RPC client for Fiber Network (`fnn`).
 * Every call is timed and optionally written to an evidence sink with preimages/keys redacted.
 */
export class FiberClient {
  private nextId = 1;
  private cachedVersion: string | undefined;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(private readonly options: FiberClientOptions) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? 15_000;
  }

  /** Perform a raw JSON-RPC call, timing execution and logging sanitized evidence. */
  async call<TResult>(method: string, params: unknown[] = []): Promise<TResult> {
    const id = this.nextId++;
    const payload = { jsonrpc: '2.0', id, method, params };
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.options.authToken) {
      headers['Authorization'] = `Bearer ${this.options.authToken}`;
    }

    const start = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    let ok = false;
    let parsedResult: TResult | undefined;
    let errorInfo: { code?: number; message: string; data?: unknown } | undefined;

    try {
      const res = await this.fetchImpl(this.options.rpcUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!res.ok) {
        const bodyText = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status} ${res.statusText}: ${bodyText}`);
      }

      const json = (await res.json()) as JsonRpcResponse<TResult>;
      if (json.error) {
        errorInfo = {
          code: json.error.code,
          message: json.error.message,
          data: json.error.data,
        };
        throw new FiberRpcError(method, json.error.code, json.error.message, json.error.data);
      }

      ok = true;
      parsedResult = json.result as TResult;

      if (method === 'node_info' && parsedResult && typeof parsedResult === 'object') {
        const maybeVersion = (parsedResult as { version?: unknown }).version;
        if (typeof maybeVersion === 'string') {
          this.cachedVersion = maybeVersion;
        }
      }

      return parsedResult;
    } catch (err) {
      if (!errorInfo) {
        errorInfo = {
          message: err instanceof Error ? err.message : String(err),
        };
      }
      throw err;
    } finally {
      clearTimeout(timer);
      const durationMs = Number((performance.now() - start).toFixed(3));
      if (this.options.evidenceSink) {
        await this.options.evidenceSink.write({
          timestamp: new Date().toISOString(),
          nodeLabel: this.options.nodeLabel,
          nodeVersion: this.cachedVersion,
          method,
          durationMs,
          ok,
          request: sanitizeForEvidence(params),
          ...(ok ? { response: sanitizeForEvidence(parsedResult) } : {}),
          ...(errorInfo ? { error: sanitizeForEvidence(errorInfo) as { code?: number; message: string; data?: unknown } } : {}),
        });
      }
    }
  }

  nodeInfo(): Promise<NodeInfo> {
    return this.call<NodeInfo>('node_info', []);
  }

  connectPeer(params: ConnectPeerParams): Promise<null> {
    return this.call<null>('connect_peer', [params]);
  }

  disconnectPeer(pubkey: string): Promise<null> {
    return this.call<null>('disconnect_peer', [{ pubkey }]);
  }

  listPeers(): Promise<ListPeersResult> {
    return this.call<ListPeersResult>('list_peers', []);
  }

  openChannel(params: OpenChannelParams): Promise<OpenChannelResult> {
    return this.call<OpenChannelResult>('open_channel', [params]);
  }

  acceptChannel(params: AcceptChannelParams): Promise<AcceptChannelResult> {
    return this.call<AcceptChannelResult>('accept_channel', [params]);
  }

  listChannels(params: ListChannelsParams = {}): Promise<ListChannelsResult> {
    return this.call<ListChannelsResult>('list_channels', [params]);
  }

  shutdownChannel(params: ShutdownChannelParams): Promise<null> {
    return this.call<null>('shutdown_channel', [params]);
  }

  abandonChannel(channelId: HexString): Promise<null> {
    return this.call<null>('abandon_channel', [{ channel_id: channelId }]);
  }

  newInvoice(params: NewInvoiceParams): Promise<InvoiceResult> {
    return this.call<InvoiceResult>('new_invoice', [params]);
  }

  parseInvoice(invoice: string): Promise<{ invoice: InvoiceResult['invoice'] }> {
    return this.call<{ invoice: InvoiceResult['invoice'] }>('parse_invoice', [{ invoice }]);
  }

  getInvoice(params: GetInvoiceParams): Promise<GetInvoiceResult> {
    return this.call<GetInvoiceResult>('get_invoice', [params]);
  }

  cancelInvoice(params: CancelInvoiceParams): Promise<GetInvoiceResult> {
    return this.call<GetInvoiceResult>('cancel_invoice', [params]);
  }

  settleInvoice(params: SettleInvoiceParams): Promise<null> {
    return this.call<null>('settle_invoice', [params]);
  }

  sendPayment(params: SendPaymentParams): Promise<GetPaymentResult> {
    return this.call<GetPaymentResult>('send_payment', [params]);
  }

  getPayment(paymentHash: HexString, tenantId?: string): Promise<GetPaymentResult> {
    const param = tenantId ? { payment_hash: paymentHash, tenant_id: tenantId } : { payment_hash: paymentHash };
    return this.call<GetPaymentResult>('get_payment', [param]);
  }

  graphNodes(params: GraphNodesParams = {}): Promise<{ nodes: unknown[]; last_cursor: HexString }> {
    return this.call('graph_nodes', [params]);
  }

  graphChannels(params: GraphChannelsParams = {}): Promise<{ channels: unknown[]; last_cursor: HexString }> {
    return this.call('graph_channels', [params]);
  }

  lspGetStatus(): Promise<unknown> {
    return this.call('lsp_get_status', []);
  }

  lspListTenants(): Promise<unknown> {
    return this.call('lsp_list_tenants', []);
  }
}
