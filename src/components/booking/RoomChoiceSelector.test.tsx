import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { settle } from '@/test/settle';
import { afterEach, describe, expect, it, vi } from "vitest";
import RoomChoiceSelector from "./RoomChoiceSelector";

const body = { unitChoices: [{ label: "Garden Room" }, { label: "Attic Suite", note: "Top floor" }] };

describe("RoomChoiceSelector (BNB-105)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("offers the free rooms and reports the pick", async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(body))));
    vi.stubGlobal("fetch", fetchMock);
    const onChange = vi.fn();
    render(<RoomChoiceSelector listingId={5} checkIn="2027-01-10" checkOut="2027-01-12" value={null} onChange={onChange} />);
    await settle();
    fireEvent.click(screen.getByLabelText(/Attic Suite/));
    expect(onChange).toHaveBeenCalledWith("Attic Suite");
    expect(String(fetchMock.mock.calls[0][0])).toContain("checkIn=2027-01-10&checkOut=2027-01-12");
  });

  it("drops a pick that is no longer free", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(body)))));
    const onChange = vi.fn();
    render(<RoomChoiceSelector listingId={5} checkIn="2027-01-10" checkOut="2027-01-12" value="Veranda Cottage" onChange={onChange} />);
    await settle();
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("stays hidden without dates or choices", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<RoomChoiceSelector listingId={5} checkIn={null} checkOut={null} value={null} onChange={() => {}} />);
    expect(container).toBeEmptyDOMElement();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
