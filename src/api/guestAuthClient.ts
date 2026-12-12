import { buildApiUrl, getApiHeaders } from './client';
import { isMarketplaceMode } from '@/tenant/tenantResolver';

/**
 * TASK-4017 / MKT-129: Guest OTP auth API client
 * Handles email/OTP login flow for guests, including cross-host marketplace scope on atlastays.com
 * while keeping white-label tenant sites strictly single-tenant isolated.
 */

export interface GuestSendOtpRequest {
  email: string;
}

export interface GuestSendOtpResponse {
  message: string;
  /** TASK-7429: support/reference id when delivery is uncertain or for recovery. */
  correlationId?: string;
  /** TASK-7429: optional hint about delivery status (e.g. delayed / check spam). */
  deliveryHint?: string;
}

export interface GuestVerifyOtpRequest {
  email: string;
  otp: string;
  scope?: 'marketplace' | 'tenant';
}

export interface GuestVerifyOtpResponse {
  token: string;
  email: string;
  guestId?: number;
  scope?: 'marketplace' | 'tenant';
}

function buildGuestAuthHeaders(marketplaceScope: boolean): Record<string, string> {
  // MKT-129: Always preserve getApiHeaders() so atlastays.com sends X-Tenant-Slug: atlas
  // (required by TenantResolutionMiddleware so VerifyOtp never returns 401 Tenant context not found),
  // while tagging marketplace requests with X-Atlas-Surface: marketplace.
  return {
    'Content-Type': 'application/json',
    ...getApiHeaders(),
    ...(marketplaceScope ? { 'X-Atlas-Surface': 'marketplace' } : {}),
  };
}

export const guestAuthClient = {
  async sendOtp(email: string): Promise<GuestSendOtpResponse> {
    const url = buildApiUrl('/api/guest/auth/send-otp');
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getApiHeaders(),
      },
      body: JSON.stringify({ email } as GuestSendOtpRequest),
    });

    if (!response.ok) {
      // TASK-7440: missing tenant (and similar misconfig) must surface — not look like success.
      let detail = response.statusText || `HTTP ${response.status}`;
      try {
        const body = (await response.json()) as { error?: string; message?: string };
        detail = body.error || body.message || detail;
      } catch {
        /* keep statusText */
      }
      throw new Error(`Failed to send OTP: ${detail}`);
    }

    return response.json() as Promise<GuestSendOtpResponse>;
  },

  async verifyOtp(email: string, otp: string): Promise<GuestVerifyOtpResponse> {
    const marketplaceScope = isMarketplaceMode();
    const url = buildApiUrl('/api/guest/auth/verify-otp');
    const body: GuestVerifyOtpRequest = marketplaceScope
      ? { email, otp, scope: 'marketplace' }
      : { email, otp };
    const response = await fetch(url, {
      method: 'POST',
      headers: buildGuestAuthHeaders(marketplaceScope),
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to verify OTP: ${errorText}`);
    }

    return response.json() as Promise<GuestVerifyOtpResponse>;
  },
};
