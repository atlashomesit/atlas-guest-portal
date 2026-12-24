import { buildApiUrl, getApiHeaders } from "./client";

export type PlatformComplaint = {
    kind: "complaint" | "message";
    name: string;
    email: string;
    phone?: string;
    description: string;
    aboutHost?: string;
};

/** GUEST-206: to the Atlas team, never to a host. Returns the raw response so callers report refusals their own way. */
export const postPlatformComplaint = (body: PlatformComplaint): Promise<Response> =>
    fetch(buildApiUrl("/api/platform/complaints"), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getApiHeaders() },
        body: JSON.stringify({ ...body, aboutHost: body.aboutHost ?? new URLSearchParams(window.location.search).get("tenant") ?? undefined }),
    });
