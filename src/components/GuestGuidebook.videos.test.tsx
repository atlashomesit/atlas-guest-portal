import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import GuestGuidebook from "./GuestGuidebook";

describe("GUEST-141: GuestGuidebook video clips", () => {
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
});
