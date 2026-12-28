import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearRuntimeConfig, setRuntimeConfig } from "@/runtime-config";
import {
  fetchListingById,
  fetchListingPhotos,
  fetchPropertyListingPhotos,
  fetchPublicListings,
  fetchSimilarListings,
  invalidatePublicListingsCache,
  listingPhotosToSortedUrls,
  normalizeListingPhotoResponse,
  parseListingPhotosResponse,
  parseMaxGuestsFromPayload,
  PUBLIC_LISTINGS_TTL_MS,
  resolveStaticMaxGuests,
} from "./listingClient";
import { _resetDedupedJsonFetchForTests } from "./dedupedJsonFetch";

const API_BASE = "https://api.example.com";

const fetchMock = vi.fn();

describe("listingClient", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    setRuntimeConfig({ apiBaseUrl: API_BASE });
    _resetDedupedJsonFetchForTests();
  });

  afterEach(() => {
    _resetDedupedJsonFetchForTests();
    clearRuntimeConfig();
    vi.unstubAllGlobals();
  });

  it("fetchPublicListings caches within the TTL and refetches after it expires", async () => {
    vi.useFakeTimers();
    try {
      invalidatePublicListingsCache();
      fetchMock.mockResolvedValue({ ok: true, json: async () => [] });

      await fetchPublicListings();
      await fetchPublicListings();
      expect(fetchMock).toHaveBeenCalledTimes(1); // second call served from cache

      vi.advanceTimersByTime(PUBLIC_LISTINGS_TTL_MS + 1);
      await fetchPublicListings();
      expect(fetchMock).toHaveBeenCalledTimes(2); // TTL expired -> network refetch
    } finally {
      invalidatePublicListingsCache();
      vi.useRealTimers();
    }
  });

  it("DATA-005: fetchPublicListings isolates cache entries by locale", async () => {
    invalidatePublicListingsCache();
    fetchMock
      .mockResolvedValueOnce({ ok: true, json: async () => [{ id: 1, name: "English Villa", maxGuests: 2 }] })
      .mockResolvedValueOnce({ ok: true, json: async () => [{ id: 1, name: "Hindi Villa", maxGuests: 2 }] });

    try {
      const en = await fetchPublicListings(undefined, { locale: "en" });
      const hi = await fetchPublicListings(undefined, { locale: "hi" });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(en[0].name).toBe("English Villa");
      expect(hi[0].name).toBe("Hindi Villa");

      // Subsequent call for same locale hits cache
      const hiCached = await fetchPublicListings(undefined, { locale: "hi" });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(hiCached[0].name).toBe("Hindi Villa");
    } finally {
      invalidatePublicListingsCache();
    }
  });

  it("TASK-101640: fetchPublicListings threads displayName through normalize", async () => {
    invalidatePublicListingsCache();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => [
        { id: 601, name: "Atlas601", displayName: "Lake View 601", maxGuests: 2 },
        { id: 501, name: "Atlas501_PH", maxGuests: 4 },
      ],
    });

    try {
      const rows = await fetchPublicListings();
      expect(rows).toHaveLength(2);
      expect(rows[0].displayName).toBe("Lake View 601");
      expect(rows[1].displayName).toBeUndefined();
    } finally {
      invalidatePublicListingsCache();
    }
  });

  it("HSL-011: fetchPublicListings threads accommodationType + dormGenderPolicy from the API, never from the name", async () => {
    invalidatePublicListingsCache();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => [
        { id: 701, name: "6-Bed Male Dorm", accommodationType: "HostelDorm", dormGenderPolicy: "FemaleOnly", maxGuests: 6 },
        { id: 702, name: "6-Bed Female-Only Dorm", maxGuests: 6 },
      ],
    });

    try {
      const rows = await fetchPublicListings();
      expect(rows[0].accommodationType).toBe("HostelDorm");
      expect(rows[0].dormGenderPolicy).toBe("FemaleOnly");
      // No API field -> no guess, whatever the name says.
      expect(rows[1].accommodationType).toBeNull();
      expect(rows[1].dormGenderPolicy).toBeNull();
    } finally {
      invalidatePublicListingsCache();
    }
  });

  it("TASK-7824: concurrent fetchListingById(2) share one network GET", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ id: 2, name: "Atlas102", propertyId: 1 }),
    });

    const [a, b] = await Promise.all([fetchListingById(2), fetchListingById(2)]);

    expect(a).toMatchObject({ id: 2, name: "Atlas102" });
    expect(b).toMatchObject({ id: 2, name: "Atlas102" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("TASK-7824: fetchSimilarListings hits /listings/{id}/similar", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => [{ id: 9, name: "Near" }],
    });

    const rows = await fetchSimilarListings(2, 6);
    expect(rows).toEqual([{ id: 9, name: "Near" }]);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${API_BASE}/listings/2/similar?limit=6`);
  });

  it("fetchListingById(2) calls /listings/2", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ id: 2, name: "Atlas102", propertyId: 1 }),
    });

    await fetchListingById(2);

    expect(fetchMock).toHaveBeenCalledWith(
      `${API_BASE}/listings/2`,
      expect.objectContaining({ headers: expect.any(Object) })
    );
  });

  it("TRAP FIXTURE: id=2 name=Atlas102 must call /listings/2 not /listings/102", async () => {
    const listing = { id: 2, name: "Atlas102", propertyId: 1 };
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => listing,
    });

    await fetchListingById(listing.id);

    const calledUrl = fetchMock.mock.calls[0]?.[0];
    expect(calledUrl).toBe(`${API_BASE}/listings/2`);
    expect(calledUrl).not.toContain("/listings/102");
  });

  it("fetchListingPhotos(9) calls GET /listings/9/photos (property id)", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => [
        "https://atlashomestorage.blob.core.windows.net/listing-images/9/cover.jpg",
      ],
    });

    const urls = await fetchListingPhotos(9);

    expect(fetchMock).toHaveBeenCalledWith(
      `${API_BASE}/listings/9/photos`,
      expect.objectContaining({ headers: expect.any(Object) }),
    );
    expect(urls).toEqual([
      "https://atlashomestorage.blob.core.windows.net/listing-images/9/cover.jpg",
    ]);
  });

  it("fetchListingPhotos with listingId filters rows by listingId", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => [
        { listingId: 1, url: "https://x/a.jpg", sortOrder: 2 },
        { listingId: 2, url: "https://x/b.jpg", sortOrder: 1 },
        { listingId: 2, url: "https://x/c.jpg", sortOrder: 2 },
      ],
    });

    const urls = await fetchListingPhotos(100, undefined, { listingId: 2 });

    expect(fetchMock).toHaveBeenCalledWith(
      `${API_BASE}/listings/100/photos`,
      expect.objectContaining({ headers: expect.any(Object) }),
    );
    expect(urls).toEqual(["https://x/b.jpg", "https://x/c.jpg"]);
  });

  it("fetchListingPhotos returns [] on 404", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404 });

    await expect(fetchListingPhotos(99)).resolves.toEqual([]);
  });

  it("fetchPropertyListingPhotos returns typed rows from DTO array", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => [
        {
          id: 10,
          listingId: 2,
          url: "https://x/b.jpg",
          originalFileName: "b.jpg",
          sortOrder: 1,
          caption: null,
          isCover: true,
        },
        {
          id: 11,
          listingId: 1,
          url: "https://x/a.jpg",
          originalFileName: "a.jpg",
          sortOrder: 1,
          caption: null,
          isCover: true,
        },
      ],
    });

    const rows = await fetchPropertyListingPhotos(55);
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_BASE}/listings/55/photos`,
      expect.objectContaining({ headers: expect.any(Object) }),
    );
    expect(rows.map((r) => r.listingId)).toEqual([1, 2]);
    expect(rows[0].url).toBe("https://x/a.jpg");
  });
});

describe("parseListingPhotosResponse / listingPhotosToSortedUrls", () => {
  it("parseListingPhotosResponse maps API-shaped rows", () => {
    const rows = parseListingPhotosResponse([
      { id: 1, listingId: 9, url: "https://u/1", originalFileName: "a.jpg", sortOrder: 2, caption: "x", isCover: false },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 1, listingId: 9, url: "https://u/1", sortOrder: 2 });
  });

  it("listingPhotosToSortedUrls filters by listingId", () => {
    const urls = listingPhotosToSortedUrls(
      [
        { id: 1, listingId: 2, url: "https://b", originalFileName: null, sortOrder: 2, caption: null, isCover: false },
        { id: 2, listingId: 2, url: "https://a", originalFileName: null, sortOrder: 1, caption: null, isCover: true },
      ],
      2,
    );
    expect(urls).toEqual(["https://a", "https://b"]);
  });
});

describe("normalizeListingPhotoResponse", () => {
  it("accepts string[]", () => {
    expect(normalizeListingPhotoResponse(["a", " b "])).toEqual(["a", "b"]);
  });

  it("accepts { items: [{ url }] }", () => {
    expect(
      normalizeListingPhotoResponse({
        items: [{ url: "https://example.com/1.jpg" }, { photoUrl: "https://example.com/2.jpg" }],
      }),
    ).toEqual(["https://example.com/1.jpg", "https://example.com/2.jpg"]);
  });
});

describe("R11-P14 Row 8: parseMaxGuestsFromPayload & resolveStaticMaxGuests support up to 100 guests", () => {
  it("preserves large villa and multi-bed dorm capacities >16 up to 100", () => {
    expect(parseMaxGuestsFromPayload({ maxGuests: 20 })).toBe(20);
    expect(parseMaxGuestsFromPayload({ MaxGuests: 32 })).toBe(32);
    expect(parseMaxGuestsFromPayload({ maxGuests: 100 })).toBe(100);
    expect(parseMaxGuestsFromPayload({ maxGuests: 150 })).toBe(100);
    expect(resolveStaticMaxGuests({ maxCapacity: 24 })).toBe(24);
    expect(resolveStaticMaxGuests({ maxCapacity: 120 })).toBe(100);
  });
});
