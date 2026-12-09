import { afterEach, describe, expect, it, vi } from "vitest";
import { getAppBaseUrl } from "@/lib/server/env";

describe("getAppBaseUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("prefers APP_BASE_URL and drops trailing slashes", () => {
    vi.stubEnv("APP_BASE_URL", "https://voice.example.com/");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://netcreators-voice.onrender.com");
    expect(getAppBaseUrl()).toBe("https://voice.example.com");
  });

  it("falls back to Render's RENDER_EXTERNAL_URL when APP_BASE_URL is unset or blank", () => {
    vi.stubEnv("APP_BASE_URL", "  ");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://netcreators-voice.onrender.com");
    expect(getAppBaseUrl()).toBe("https://netcreators-voice.onrender.com");
  });

  it("returns null when neither is set", () => {
    vi.stubEnv("APP_BASE_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "");
    expect(getAppBaseUrl()).toBeNull();
  });
});
