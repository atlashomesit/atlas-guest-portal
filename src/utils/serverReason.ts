/**
 * The reason a guest may read when the server refuses something (a booking, a payment, a cancellation).
 *
 * atlas-api sends that reason under `message`, `error`, `detail`, `reason` or as a list of field errors, so a page that reads only one of them
 * shows a generic failure. Some of those texts are written for developers, or name the platform behind the host's own site, so only a plain
 * sentence is passed on; for anything else this returns null and the page shows its own wording. The server's `details` (raw internal text) and
 * `title` (the HTTP name) are never read.
 */

const MAX_LENGTH = 300;

/** `MAX_ROOMS_EXCEEDED: At most 4 rooms…` and `… (Parameter 'checkOut')`: the sentence is fine, what is glued to it is not. */
const LEADING_CODE = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\s*[:\-–—]\s*/;
const TRAILING_PARAMETER = /\s*\(Parameter '[^']*'\)\s*$/;

const FIELD_SUFFIX = 'Ids?|Date|Time|Utc|Inr|Paise|Name|Count|Type|Number|Token|Url|Key|Code|Status|Email|Phone|Text|Value|Amount';
const IS_FIELD_CHECK = '(?:(?:is|are)\\s+(?:required|missing|invalid|empty|not valid)|must\\b|cannot\\b|exceeds\\b|array\\b|parameter\\b|query\\b)';

const NOT_FOR_GUESTS: RegExp[] = [
  // An HTTP name on its own, or a status number.
  /^(?:bad request|not found|conflict|forbidden|unauthori[sz]ed|method not allowed|unprocessable (?:entity|content)|too many requests|validation (?:error|failed)|(?:internal )?server error|bad gateway|service unavailable|gateway timeout|an error occurred|one or more validation errors occurred)[.!]?$/i,
  /\b(?:https?|status(?: code)?|error code|failed with)\s*:?\s*\(?[1-5]\d{2}\b|\((?:http\s*)?[45]\d{2}\)/i,
  // Markup, data, stack traces.
  /^[<{[]|<\/|[{}\r\n]|=>|::|\bat \S+\(|\w+Exception\b/,
  // What .NET says by itself.
  /value cannot be|same key has|sequence contains|object reference|correct format|out of the range of valid values|nullable object|^timeout expired|timeout period elapsed|index was (?:out of range|outside)/i,
  // ASP.NET's own validation sentences: `The GuestInfo field is required.`, `The field GuestInfo.Email must be ...`. A plain `The room is ...` passes.
  /^[Tt]he field\b|\bfield\s+(?:is|are)\s+(?:required|invalid|not valid)|^[Tt]he [A-Z][a-z0-9]+(?:[A-Z][a-z0-9]+)+(?:\.\w+)*\s+(?:field\s+)?(?:is|must)\b/,
  // An id label or number: `Booking ID 48213 not found.` (a guest's own "ID proof" is not one).
  /\b(?:[Bb]ooking|[Oo]rder|[Pp]ayment|[Tt]hread|[Ll]isting)\s+IDs?\b|\bID \d+/,
  // The vendors behind the host's own site.
  /\b(?:razorpay|channex|interakt|stripe|cloudflare)\b/i,
  // What the browser says by itself.
  /^(?:failed to fetch|load failed|network ?error\b.*|request aborted|script error\.?)$|\btimeout of \d+ ?ms\b|^unexpected token\b|is not valid json|cannot read propert|is not a function|\baborted\b/i,
  // Words only a developer uses.
  /\b(?:tenants?|tokens?|endpoints?|headers?|payloads?|idempotency|api|https?|json|xml|csv|sql|html|mime|smtp|oauth|jwt|uuid|guid|uri|url|webhooks?|boolean|integer|string|array|null|undefined|parameters?|arguments?|exceptions?|dictionary|database|context|rate limit|upstream|request (?:body|is required)|(?:payment|webhook) signature|payment capture|captured|unauthori[sz]ed)\b/i,
  /\byyyy\b|\bHH:mm\b/i,
  // Field names: checkoutDate, two_wheeler, BookingId; `file is required`; `ParkingNeed must be`. A name such as LakeView passes.
  /\b[a-z]{2,}[A-Z]\w*|\b\w+_\w+\b/,
  new RegExp(`\\b[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]+)*(?:${FIELD_SUFFIX})\\b`),
  new RegExp(`^[a-z]\\w*(?:(?:,\\s*|\\s+(?:and|or)\\s+)[a-z]\\w*)*\\s+${IS_FIELD_CHECK}`),
  new RegExp(`\\b[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]+)+\\s+${IS_FIELD_CHECK}`),
  // The platform. "Atlas Homes" is a host of that name.
  /atlas\s?pms|\batlas\b(?!\s+homes)/i,
];

/** The text as a guest may read it, or null when it is a code, developer wording, a status number or nothing at all. */
export function guestSentence(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim().replace(LEADING_CODE, '').replace(TRAILING_PARAMETER, '').trim();
  if (!/\s/.test(text) || text.length > MAX_LENGTH) return null;
  return NOT_FOR_GUESTS.some((pattern) => pattern.test(text)) ? null : text;
}

/** The reason in a refused answer's body, wherever the server put it, or null. */
export function serverReason(body: unknown): string | null {
  if (typeof body === 'string') return guestSentence(body);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const answer = body as Record<string, unknown>;
  for (const key of ['message', 'Message', 'error', 'Error', 'detail', 'Detail', 'reason', 'Reason']) {
    const value = answer[key];
    const reason = value && typeof value === 'object' ? serverReason(value) : guestSentence(value);
    if (reason) return reason;
  }
  const fieldErrors = answer.errors ?? answer.Errors;
  if (!fieldErrors || typeof fieldErrors !== 'object') return null;
  return Object.values(fieldErrors).flat().map(guestSentence).filter(Boolean).join(' ') || null;
}

/** The reason in a refused response. The response stays readable for the caller. */
export async function serverReasonFrom(res: Response): Promise<string | null> {
  const raw = await res.clone().text();
  try {
    return serverReason(JSON.parse(raw));
  } catch {
    return guestSentence(raw);
  }
}

/** What to show for a caught error: the server's reason or the sentence the code threw, else `fallback` (offline, a timeout, a bug in the page). */
export function guestErrorText(error: unknown, fallback: string): string {
  const refused = (error as { response?: { data?: unknown } } | null)?.response;
  if (refused) return serverReason(refused.data) ?? fallback;
  // A fault the browser raised (no connection, a timed-out call, a bug) is never a sentence written for a guest.
  if (!(error instanceof Error) || error instanceof DOMException || ['TypeError', 'SyntaxError', 'RangeError', 'ReferenceError'].includes(error.name)) return fallback;
  return guestSentence(error.message) ?? fallback;
}
