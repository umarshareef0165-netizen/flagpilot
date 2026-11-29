// Real Flagsmith REST client.
//
// Endpoints verified against the Flagsmith API contract (docs.flagsmith.com
// and the public API reference):
//   GET  /api/v1/projects/{projectId}/features/   — list flags
//   POST /api/v1/projects/{projectId}/features/   — create a flag
//        body: { name, description, type, default_enabled, multivariate_options }
//   DELETE /api/v1/projects/{projectId}/features/{featureId}/ — remove a flag
//   GET  /api/v1/environments/                    — list environments
//   GET  /api/v1/environments/{envKey}/featurestates/ — flag states in env
// Auth: Authorization: Token <API token> (create one in the Flagsmith
// dashboard: Settings → API tokens). Base URL defaults to Flagsmith Cloud:
// https://api.flagsmith.com/api/v1 — override FLAGSMITH_API_URL for
// self-hosted instances.
//
// This client is contract-tested with a mock fetch (see __tests__); it has
// NOT been run against a live Flagsmith account in this build because no
// account/token exists yet — that is the user's 2-minute step (README).

import type { FlagSummary } from "./types";

export interface FlagsmithConfig {
  apiUrl: string; // e.g. https://api.flagsmith.com/api/v1
  apiToken: string;
  projectId: string;
  environmentKey?: string;
}

export function configFromEnv(env: NodeJS.ProcessEnv): FlagsmithConfig | null {
  const apiToken = env.FLAGSMITH_API_TOKEN;
  const projectId = env.FLAGSMITH_PROJECT_ID;
  if (!apiToken || !projectId) return null;
  return {
    apiUrl: (env.FLAGSMITH_API_URL || "https://api.flagsmith.com/api/v1").replace(/\/$/, ""),
    apiToken,
    projectId,
    environmentKey: env.FLAGSMITH_ENVIRONMENT_KEY,
  };
}

export class FlagsmithError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "FlagsmithError";
  }
}

export class FlagsmithClient {
  constructor(
    private cfg: FlagsmithConfig,
    private fetchFn: typeof fetch = fetch,
  ) {}

  private async req<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await this.fetchFn(`${this.cfg.apiUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Token ${this.cfg.apiToken}`,
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new FlagsmithError(res.status, `Flagsmith ${res.status} on ${path}: ${body.slice(0, 300)}`);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  /** Flagsmith list endpoints are paginated ({ results: [...] }). */
  private unwrap<T>(data: T | { results?: T }): T {
    if (data && typeof data === "object" && "results" in data && Array.isArray((data as { results?: unknown }).results))
      return (data as { results: T }).results;
    return data as T;
  }

  async listFlags(): Promise<FlagSummary[]> {
    const data = await this.req<{ results?: unknown[] } | unknown[]>(`/projects/${this.cfg.projectId}/features/`);
    const rows = this.unwrap<Record<string, unknown>[]>(data as never) as Record<string, unknown>[];
    return (Array.isArray(rows) ? rows : []).map((f) => ({
      id: Number(f.id),
      name: String(f.name ?? ""),
      description: String(f.description ?? ""),
      type: String(f.type ?? "FLAG"),
      enabled: Boolean(f.default_enabled ?? false),
      createdDate: String(f.created_date ?? ""),
      multivariateOptions: Array.isArray(f.multivariate_options)
        ? (f.multivariate_options as { id: number; value: string; default_percentage_allocation?: number }[])
        : undefined,
    }));
  }

  async createFlag(input: {
    name: string;
    description: string;
    type: "FLAG" | "MULTIVARIATE";
    defaultEnabled: boolean;
    multivariateOptions?: { value: string; default_percentage_allocation: number }[];
  }): Promise<FlagSummary> {
    const body: Record<string, unknown> = {
      name: input.name,
      description: input.description,
      type: input.type,
      default_enabled: input.defaultEnabled,
    };
    if (input.multivariateOptions) body.multivariate_options = input.multivariateOptions;
    const f = (await this.req(`/projects/${this.cfg.projectId}/features/`, {
      method: "POST",
      body: JSON.stringify(body),
    })) as Record<string, unknown>;
    return {
      id: Number(f.id),
      name: String(f.name ?? input.name),
      description: String(f.description ?? ""),
      type: String(f.type ?? input.type),
      enabled: Boolean(f.default_enabled ?? input.defaultEnabled),
      createdDate: String(f.created_date ?? ""),
    };
  }

  async deleteFlag(featureId: number): Promise<void> {
    await this.req(`/projects/${this.cfg.projectId}/features/${featureId}/`, { method: "DELETE" });
  }

  async listEnvironments(): Promise<{ key: string; name: string }[]> {
    const data = await this.req<{ results?: unknown[] } | unknown[]>(`/environments/`);
    const rows = this.unwrap<Record<string, unknown>[]>(data as never) as Record<string, unknown>[];
    return (Array.isArray(rows) ? rows : []).map((e) => ({
      key: String(e.api_key ?? ""),
      name: String(e.name ?? ""),
    }));
  }
}
