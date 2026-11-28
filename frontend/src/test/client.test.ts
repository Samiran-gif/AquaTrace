import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, buildQuery } from "../api/client";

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
});
