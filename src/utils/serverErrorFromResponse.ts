// Hardening for BUG-ONBOARD-1 (incident 2026-05-02). See atlas-e2e/docs/incidents/2026-05-02-property-registration-failure.md

import { translate } from "@/i18n/i18n";
import { getTenantContactEmail } from "@/tenant/displayBrand";
import { serverReasonFrom } from "@/utils/serverReason";

/**
 * What to show a guest when a call is refused: the server's own reason, else plain words of ours. Never a status number or the raw answer.
 * The response stays readable for the caller.
 */
export async function messageFromApiResponse(res: Response): Promise<string> {
  const reason = await serverReasonFrom(res);
  if (reason) return reason;
  if (res.status === 429) return "Too many tries in a short time. Please wait a minute and try again.";
  if (res.status >= 500) return `Something went wrong on our side. Please try again or contact ${getTenantContactEmail("support")}.`;
  return translate("sweep.somethingWentWrongPleaseTryAgain");
}
