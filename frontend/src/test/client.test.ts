import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, buildQuery, setAuthToken, setOnUnauthorized } from "../api/client";

describe("buildQuery", () => {
  it("omits empty, null, and undefined values", () => {
    expect(buildQuery({ zone_id: "ZN-01", status: "", limit: 50, empty: undefined, n: null })).toBe(
      "?zone_id=ZN-01&limit=50",
    );
    expect(buildQuery({})).toBe("");
  });
});

describe("api client", () => {
  afterEach(() => {
    setAuthToken(null);
    setOnUnauthorized(null);
    vi.restoreAllMocks();
  });

  it("parses backend error envelope into ApiError", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "not_found",
            message: "Zone ZN-99 not found",
            details: null,
          },
        }),
        { status: 404, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(api.getZone("ZN-99")).rejects.toMatchObject({
      name: "ApiError",
      status: 404,
      code: "not_found",
      message: "Zone ZN-99 not found",
    });
  });

  it("falls back to HTTP status when error body is not JSON", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("Bad Gateway", { status: 502 }),
    );

    try {
      await api.health();
      expect.fail("Expected ApiError");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).status).toBe(502);
      expect((err as ApiError).code).toBe("http_502");
    }
  });

  it("attaches Bearer token and triggers onUnauthorized on 401 except for login", async () => {
    setAuthToken("tok-123");
    const onUnauth = vi.fn();
    setOnUnauthorized(onUnauth);

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ items: [], count: 0, data_source: "simulated" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await api.listZones();
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/zones"),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer tok-123" }),
      }),
    );

    // 401 on login should NOT invoke onUnauthorized
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: "unauthorized", message: "Invalid credentials", details: null } }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(api.login({ identifier: "u", password: "p" })).rejects.toBeInstanceOf(ApiError);
    expect(onUnauth).not.toHaveBeenCalled();

    // 401 on protected endpoint SHOULD invoke onUnauthorized
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: "unauthorized", message: "Expired", details: null } }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(api.me()).rejects.toBeInstanceOf(ApiError);
    expect(onUnauth).toHaveBeenCalledTimes(1);
  });
});
