/** @vitest-environment jsdom */

import "@testing-library/jest-dom/vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import ReviewSubmitPage from "./ReviewSubmitPage";
import { settle } from "../test/settle";

vi.mock("../components/SEO", () => ({ default: () => null }));
vi.mock("../api/client", () => ({
  buildApiUrl: (path: string) => `https://api.example.test${path}`,
  getApiHeaders: () => ({}),
}));

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/review/:bookingId" element={<ReviewSubmitPage />} />
      </Routes>
    </MemoryRouter>,
  );

function stubFetch() {
  const calls: { url: string; method: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), method: init?.method ?? "GET" });
      return new Response("{}", { status: 404, headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
}

describe("REV-139: review page reports the guest's own link click", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("posts one invite-click carrying the token when the link has one", async () => {
    const calls = stubFetch();
    renderAt("/review/1042?t=abc%20123");
    await settle();
    const clicks = calls.filter((c) => c.url.includes("/api/public/reviews/invite-click/"));
    expect(clicks).toHaveLength(1);
    expect(clicks[0].method).toBe("POST");
    expect(clicks[0].url).toBe("https://api.example.test/api/public/reviews/invite-click/1042?t=abc%20123");
  });

  it("posts nothing when the link has no token", async () => {
    const calls = stubFetch();
    renderAt("/review/1042");
    await settle();
    expect(calls.filter((c) => c.url.includes("invite-click"))).toHaveLength(0);
  });
});
