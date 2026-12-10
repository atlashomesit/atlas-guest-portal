import { describe, expect, it } from "vitest";
import { filterReviewsBySearch } from "./filterReviewsBySearch";

const rows = [{ body: "Fast Wi-Fi and parking" }, { body: "Lovely breakfast" }];

describe("filterReviewsBySearch", () => {
  it("matches wifi to Wi-Fi", () => expect(filterReviewsBySearch(rows, "", "wifi")).toEqual([rows[0]]));
  it("combines keyword and topic", () => expect(filterReviewsBySearch(rows, "breakfast", "wifi")).toEqual([]));
  it("returns all without a search", () => expect(filterReviewsBySearch(rows, " ", null)).toBe(rows));
});
