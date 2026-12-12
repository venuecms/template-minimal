/**
 * The VenueCMS origin.
 *
 * Read once at module load, so each case re-imports it under a different
 * environment. What is worth pinning is the shape of what comes out rather than
 * the default itself: both callers append a path to it, and a stray slash from
 * whoever set the variable turns every client-side auth call into a 404 on the
 * one deployment — a staging site — the override exists for.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const readVenueAppUrl = async () => {
  vi.resetModules();
  const { VENUE_APP_URL } = await import("./venue");
  return VENUE_APP_URL;
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("VENUE_APP_URL", () => {
  it("serves the hosted app by default", async () => {
    vi.stubEnv("NEXT_PUBLIC_VENUE_APP_URL", undefined);

    expect(await readVenueAppUrl()).toBe("https://app.venuecms.com");
  });

  it("takes an override, for a site pointed at another VenueCMS", async () => {
    vi.stubEnv("NEXT_PUBLIC_VENUE_APP_URL", "https://staging.example.com");

    expect(await readVenueAppUrl()).toBe("https://staging.example.com");
  });

  it("drops a trailing slash rather than passing on a doubled one", async () => {
    vi.stubEnv("NEXT_PUBLIC_VENUE_APP_URL", "https://staging.example.com/");

    expect(await readVenueAppUrl()).toBe("https://staging.example.com");
  });

  it("falls back when the variable is set but empty", async () => {
    // An unset variable in a deploy config usually arrives as an empty string,
    // and an origin of "" would rewrite `/api/*` onto this site itself.
    vi.stubEnv("NEXT_PUBLIC_VENUE_APP_URL", "");

    expect(await readVenueAppUrl()).toBe("https://app.venuecms.com");
  });
});
