import { MCP_SERVER_URL } from "./constants";

type JsonRpcResult = {
  result?: {
    content?: Array<{ type: string; text?: string }>;
    tools?: unknown;
  };
  error?: { message?: string };
};

function parseSseOrJson(body: string): JsonRpcResult {
  for (const line of body.split(/\r?\n/)) {
    if (line.startsWith("data: ")) {
      return JSON.parse(line.slice(6)) as JsonRpcResult;
    }
  }
  return JSON.parse(body) as JsonRpcResult;
}

async function mcpPost(payload: unknown): Promise<JsonRpcResult> {
  const response = await fetch(MCP_SERVER_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`MCP HTTP ${response.status}`);
  }
  return parseSseOrJson(await response.text());
}

export class McpCache {
  private cache = new Map<string, unknown>();
  private inflight = new Map<string, Promise<unknown>>();
  private active = 0;
  private queue: Array<() => void> = [];

  constructor(
    private readonly concurrency = 2,
    private readonly ttlMs = 180_000,
    private readonly timestamps = new Map<string, number>(),
  ) {}

  async call(name: string, args: Record<string, unknown>): Promise<unknown> {
    const key = JSON.stringify({ name, args });
    const cachedAt = this.timestamps.get(key);
    if (cachedAt && Date.now() - cachedAt < this.ttlMs && this.cache.has(key)) {
      return this.cache.get(key);
    }
    const pending = this.inflight.get(key);
    if (pending) return pending;

    const task = this.enqueue(async () => {
      const parsed = await mcpPost({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      });
      if (parsed.error) {
        throw new Error(parsed.error.message ?? "MCP tool error");
      }
      const text = parsed.result?.content?.find((c) => c.type === "text")?.text;
      let value: unknown = text ?? parsed.result ?? null;
      if (typeof text === "string") {
        try {
          value = JSON.parse(text) as unknown;
        } catch {
          value = text;
        }
      }
      this.cache.set(key, value);
      this.timestamps.set(key, Date.now());
      return value;
    });

    this.inflight.set(key, task);
    try {
      return await task;
    } finally {
      this.inflight.delete(key);
    }
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const run = () => {
        this.active += 1;
        fn()
          .then(resolve, reject)
          .finally(() => {
            this.active -= 1;
            const next = this.queue.shift();
            if (next) next();
          });
      };
      if (this.active < this.concurrency) run();
      else this.queue.push(run);
    });
  }
}

export async function listMcpTools(): Promise<unknown> {
  const parsed = await mcpPost({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/list",
    params: {},
  });
  return parsed.result?.tools ?? [];
}
