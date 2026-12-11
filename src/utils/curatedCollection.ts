import { useEffect, useState } from "react";
import { buildApiUrl, getApiHeaders } from "../api/client";

/** BNB-104: a host's shortlist behind `?collection=<slug>`. It only narrows what is shown; the server still prices the stay. */
export interface CuratedCollection {
  slug: string;
  title: string;
  listingIds: number[];
  ratePlanCodes?: string[] | null;
  defaultCheckIn?: string | null;
  defaultCheckOut?: string | null;
}

const KEY = "atlas.curatedCollection";

/** The shortlist the guest arrived with, so the room page keeps showing the same meal plans. */
export function storedCollection(): CuratedCollection | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as CuratedCollection) : null;
  } catch {
    return null;
  }
}

function remember(value: CuratedCollection | null): void {
  try {
    if (value) sessionStorage.setItem(KEY, JSON.stringify(value));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Private mode: the search page still filters; only the room page cannot.
  }
}

/** Keeps the plans in the shortlist; a room that sells none of them keeps all its plans so it can still be booked. */
export function filterPlansForCollection<T extends { mealPlanCode: string | null }>(listingId: number, plans: T[]): T[] {
  const collection = storedCollection();
  const codes = collection?.ratePlanCodes?.map((c) => c.toUpperCase());
  if (!collection || !codes?.length || !collection.listingIds.includes(listingId)) return plans;
  const kept = plans.filter((p) => codes.includes((p.mealPlanCode || "EP").toUpperCase()));
  return kept.length > 0 ? kept : plans;
}

export function useCuratedCollection(slug: string | null): {
  collection: CuratedCollection | null;
  loading: boolean;
  notFound: boolean;
} {
  const [state, setState] = useState<{ slug: string | null; collection: CuratedCollection | null; done: boolean }>({
    slug: null,
    collection: null,
    done: false,
  });

  useEffect(() => {
    if (!slug) {
      remember(null);
      return;
    }
    let live = true;
    const finish = (collection: CuratedCollection | null) => {
      if (!live) return;
      remember(collection);
      setState({ slug, collection, done: true });
    };
    fetch(buildApiUrl(`/api/public/curated-links/${encodeURIComponent(slug)}`), { headers: getApiHeaders() })
      .then(async (res) => finish(res.ok ? ((await res.json()) as CuratedCollection) : null))
      .catch(() => finish(null));
    return () => {
      live = false;
    };
  }, [slug]);

  const current = slug !== null && state.slug === slug && state.done;
  return {
    collection: current ? state.collection : null,
    loading: Boolean(slug) && !current,
    notFound: current && !state.collection,
  };
}
