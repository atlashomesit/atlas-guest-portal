import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { settle } from '@/test/settle';
import { filterPlansForCollection, storedCollection, useCuratedCollection } from "./curatedCollection";

const link = { slug: "family", title: "Family weekend", listingIds: [10], ratePlanCodes: ["CP"] };
const plans = [{ id: 1, mealPlanCode: null }, { id: 2, mealPlanCode: "CP" }];

describe("curated collection (BNB-104)", () => {
  afterEach(() => {
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it("loads the shortlist and narrows meal plans for its rooms only", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(link)));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useCuratedCollection("family"));
    await settle();
    expect(result.current.collection?.title).toBe("Family weekend");
    expect(String(fetchMock.mock.calls[0][0])).toContain("/api/public/curated-links/family");
    expect(filterPlansForCollection(10, plans).map((p) => p.id)).toEqual([2]);
    expect(filterPlansForCollection(11, plans)).toHaveLength(2);
    expect(filterPlansForCollection(10, [plans[0]])).toHaveLength(1);
  });

  it("falls back to everything for an unknown slug", async () => {
    sessionStorage.setItem("atlas.curatedCollection", JSON.stringify(link));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 404 })));
    const { result } = renderHook(() => useCuratedCollection("gone"));
    await settle();
    expect(result.current.notFound).toBe(true);
    expect(result.current.collection).toBeNull();
    expect(storedCollection()).toBeNull();
  });
});
