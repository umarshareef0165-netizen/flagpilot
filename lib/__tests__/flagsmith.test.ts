import { describe, expect, it } from "vitest";
import { FlagsmithClient, configFromEnv } from "../flagpilot/flagsmith";

// Mock fetch shaped on the REAL Flagsmith API responses:
// list returns a paginated { results: [...] } envelope; create returns the
// created feature. Auth header must be `Authorization: Token <token>`.
function mockFetch(expectedToken: string) {
  return (async (url: string | URL, init?: RequestInit) => {
    const headers = init?.headers as Record<string, string>;
    if (headers?.Authorization !== `Token ${expectedToken}`) {
      return new Response(JSON.stringify({ detail: "bad token" }), { status: 401 });
    }
    if (String(url).endsWith("/features/") && init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ id: 99, ...body, created_date: "2026-11-29T00:00:00Z" }), { status: 201 });
    }
    if (String(url).endsWith("/features/")) {
      return new Response(JSON.stringify({
        results: [
          { id: 1, name: "new_checkout", description: "", type: "MULTIVARIATE", default_enabled: true, created_date: "2026-10-01T00:00:00Z" },
        ],
      }), { status: 200 });
    }
    if (String(url).includes("/features/7/") && init?.method === "DELETE") {
      return new Response(null, { status: 204 });
    }
    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;
}

describe("FlagsmithClient (contract-tested against the real API shapes)", () => {
  const cfg = { apiUrl: "https://api.flagsmith.com/api/v1", apiToken: "tok123", projectId: "5" };

  it("lists flags, unwrapping the paginated envelope", async () => {
    const client = new FlagsmithClient(cfg, mockFetch("tok123"));
    const flags = await client.listFlags();
    expect(flags).toHaveLength(1);
    expect(flags[0].name).toBe("new_checkout");
    expect(flags[0].type).toBe("MULTIVARIATE");
  });

  it("creates a multivariate flag with allocations", async () => {
    const client = new FlagsmithClient(cfg, mockFetch("tok123"));
    const flag = await client.createFlag({
      name: "signup_ab", description: "d", type: "MULTIVARIATE", defaultEnabled: false,
      multivariateOptions: [
        { value: "control", default_percentage_allocation: 50 },
        { value: "treatment", default_percentage_allocation: 50 },
      ],
    });
    expect(flag.id).toBe(99);
    expect(flag.name).toBe("signup_ab");
  });

  it("surfaces a 401 as a FlagsmithError", async () => {
    const client = new FlagsmithClient(cfg, mockFetch("different-token"));
    await expect(client.listFlags()).rejects.toThrow("401");
  });

  it("deletes a flag (204)", async () => {
    const client = new FlagsmithClient(cfg, mockFetch("tok123"));
    await expect(client.deleteFlag(7)).resolves.toBeUndefined();
  });
});

describe("configFromEnv", () => {
  it("returns null without a token or project id (demo mode)", () => {
    expect(configFromEnv({})).toBeNull();
    expect(configFromEnv({ FLAGSMITH_API_TOKEN: "x" })).toBeNull();
  });
  it("builds a live config when both are set", () => {
    const cfg = configFromEnv({ FLAGSMITH_API_TOKEN: "x", FLAGSMITH_PROJECT_ID: "5" });
    expect(cfg?.apiUrl).toBe("https://api.flagsmith.com/api/v1");
    expect(cfg?.projectId).toBe("5");
  });
});
