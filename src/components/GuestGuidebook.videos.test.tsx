import { settle } from '@/test/settle';
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import GuestGuidebook from "./GuestGuidebook";

describe("GUEST-141: GuestGuidebook video clips", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders inline video controls playsInline cards for host-uploaded clips", () => {
    const { container } = render(
      <GuestGuidebook
        videoClips={[
          {
            id: 1,
            title: "How to switch on the geyser",
            category: "Geyser",
            blobUrl: "https://blob.example.com/geyser.mp4",
            mimeType: "video/mp4",
          },
        ]}
      />
    );

    expect(screen.getByTestId("guidebook-video-clips")).toBeInTheDocument();
    expect(screen.getByText("How to switch on the geyser")).toBeInTheDocument();
    expect(screen.getByText("Geyser")).toBeInTheDocument();
    const video = container.querySelector("video");
    expect(video).not.toBeNull();
    expect(video?.hasAttribute("controls")).toBe(true);
    expect(video?.hasAttribute("playsinline")).toBe(true);
  });

  it("fetches guidebook videos via buildApiUrl (never bare relative /api/...)", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => [
        {
          id: 2,
          title: "Wi-Fi router reset",
          category: "WiFi",
          blobUrl: "https://blob.example.com/wifi.mp4",
          mimeType: "video/mp4",
        },
      ],
    } as Response);

    render(<GuestGuidebook listingId={42} />);

    await settle();
      expect(screen.getByText("Wi-Fi router reset")).toBeInTheDocument();
    ;
    expect(String(fetchSpy.mock.calls[0][0])).toContain(
      "https://api.test/api/public/listings/42/guidebook-videos",
    );
  });
});
