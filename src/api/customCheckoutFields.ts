import { buildApiUrl, getApiHeaders } from './client';

/**
 * PAY-1130: Host-configured custom checkout fields (max 3: text, number, dropdown)
 * matching Atlas.Api/Controllers/PaymentsEnhancementsController.cs.
 */
export type CustomCheckoutFieldType = 'text' | 'number' | 'dropdown';

export interface CustomCheckoutFieldDef {
  key: string;
  label: string;
  fieldType: CustomCheckoutFieldType;
  required: boolean;
  options?: string[] | null;
}

export type CustomCheckoutFieldValidationCode = 'required' | 'number' | 'dropdown';

export interface CustomCheckoutFieldsValidationResult {
  valid: boolean;
  errors: Record<string, CustomCheckoutFieldValidationCode>;
  sanitized: Record<string, string>;
}

export const MAX_CUSTOM_CHECKOUT_FIELDS = 3;
export const MAX_CUSTOM_CHECKOUT_FIELD_VALUE_LEN = 200;

const HTML_TAG_RE = /<[^>]*>/g;
const VALID_NUMBER_RE = /^-?\d+(\.\d+)?$/;

/**
 * XSS-safe plain-text sanitizer matching backend SanitizePlainText:
 * strips HTML tags, trims whitespace, and enforces a strict character length bound.
 */
export function sanitizePlainText(
  input: string | null | undefined,
  maxLen: number = MAX_CUSTOM_CHECKOUT_FIELD_VALUE_LEN,
): string {
  if (typeof input !== 'string' || input.trim().length === 0) return '';
  const clean = input.replace(HTML_TAG_RE, '').trim();
  return clean.length > maxLen ? clean.slice(0, maxLen) : clean;
}

/**
 * Normalizes and caps raw field definitions (camelCase or PascalCase) to at most 3 valid XSS-safe fields.
 */
export function normalizeCustomCheckoutFields(raw: unknown): CustomCheckoutFieldDef[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomCheckoutFieldDef[] = [];
  const seenKeys = new Set<string>();

  for (const item of raw) {
    if (out.length >= MAX_CUSTOM_CHECKOUT_FIELDS) break;
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const rawType = String(o.fieldType ?? o.FieldType ?? '').trim().toLowerCase();
    if (rawType !== 'text' && rawType !== 'number' && rawType !== 'dropdown') continue;

    const label = sanitizePlainText(String(o.label ?? o.Label ?? ''), 80);
    const rawKey = String(o.key ?? o.Key ?? '');
    const key = sanitizePlainText(
      rawKey.trim().length > 0 ? rawKey : label.toLowerCase().replace(/\s+/g, '_'),
      40,
    );
    if (!label || !key) continue;
    const loweredKey = key.toLowerCase();
    if (seenKeys.has(loweredKey)) continue;

    const rawOptions = o.options ?? o.Options;
    const options = Array.isArray(rawOptions)
      ? rawOptions
          .map((opt) => sanitizePlainText(typeof opt === 'string' ? opt : String(opt ?? ''), 60))
          .filter((opt) => opt.length > 0)
          .slice(0, 20)
      : undefined;

    if (rawType === 'dropdown' && (!options || options.length === 0)) continue;

    seenKeys.add(loweredKey);
    out.push({
      key,
      label,
      fieldType: rawType,
      required: Boolean(o.required ?? o.Required),
      ...(rawType === 'dropdown' ? { options } : {}),
    });
  }

  return out;
}

/**
 * Validates and XSS-sanitizes submitted guest values against host-configured custom field definitions.
 */
export function validateCustomCheckoutFieldValues(
  fields: readonly CustomCheckoutFieldDef[],
  values: Record<string, string | null | undefined>,
): CustomCheckoutFieldsValidationResult {
  const errors: Record<string, CustomCheckoutFieldValidationCode> = {};
  const sanitized: Record<string, string> = {};

  for (const field of fields.slice(0, MAX_CUSTOM_CHECKOUT_FIELDS)) {
    const cleanVal = sanitizePlainText(values[field.key], MAX_CUSTOM_CHECKOUT_FIELD_VALUE_LEN);
    if (field.required && cleanVal.length === 0) {
      errors[field.key] = 'required';
      continue;
    }
    if (cleanVal.length === 0) continue;

    if (field.fieldType === 'number') {
      if (!VALID_NUMBER_RE.test(cleanVal) || !Number.isFinite(Number(cleanVal))) {
        errors[field.key] = 'number';
        continue;
      }
      sanitized[field.key] = cleanVal;
      continue;
    }

    if (field.fieldType === 'dropdown') {
      const opts = field.options ?? [];
      const matched = opts.find((opt) => opt.toLowerCase() === cleanVal.toLowerCase());
      if (opts.length > 0 && !matched) {
        errors[field.key] = 'dropdown';
        continue;
      }
      sanitized[field.key] = matched ?? cleanVal;
      continue;
    }

    sanitized[field.key] = cleanVal;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    sanitized,
  };
}

/**
 * Fetches host-configured custom checkout fields from GET /api/payments/custom-fields?scopeKey=...
 * Returns an empty list on auth/not-found/network errors so checkout never fails closed when unconfigured.
 */
export async function fetchCustomCheckoutFields(
  scopeKey = 'default',
  tenantSlug?: string | null,
  signal?: AbortSignal,
): Promise<CustomCheckoutFieldDef[]> {
  try {
    const normalizedScope = sanitizePlainText(scopeKey, 80) || 'default';
    const url = buildApiUrl(`/api/payments/custom-fields?scopeKey=${encodeURIComponent(normalizedScope)}`);
    const res = await fetch(url, {
      headers: { Accept: 'application/json', ...getApiHeaders(tenantSlug) },
      signal,
    });
    if (!res.ok) return [];
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') return [];
    return normalizeCustomCheckoutFields(body.fields ?? body.Fields);
  } catch {
    return [];
  }
}

export type ValidateCustomFieldsApiResult =
  | { ok: true; referenceId: string; values: Record<string, string> }
  | { ok: false; status: number; error: string };

/**
 * Submits XSS-sanitized custom field answers to POST /api/payments/custom-fields/validate.
 * Surfaces 400 validation rejections cleanly while allowing callers to detect 401/403/404 gracefully.
 */
export async function validateAndStoreCustomCheckoutFields(
  scopeKey: string,
  referenceId: string,
  values: Record<string, string>,
  tenantSlug?: string | null,
): Promise<ValidateCustomFieldsApiResult> {
  const normalizedScope = sanitizePlainText(scopeKey, 80) || 'default';
  const normalizedRef = sanitizePlainText(referenceId, 120);
  const sanitizedValues: Record<string, string> = {};
  for (const [k, v] of Object.entries(values)) {
    const cleanKey = sanitizePlainText(k, 40);
    if (!cleanKey) continue;
    sanitizedValues[cleanKey] = sanitizePlainText(v, MAX_CUSTOM_CHECKOUT_FIELD_VALUE_LEN);
  }

  try {
    const res = await fetch(buildApiUrl('/api/payments/custom-fields/validate'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getApiHeaders(tenantSlug),
      },
      body: JSON.stringify({
        scopeKey: normalizedScope,
        referenceId: normalizedRef,
        values: sanitizedValues,
      }),
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const msg =
        (typeof body.error === 'string' && body.error) ||
        (typeof body.message === 'string' && body.message) ||
        'Custom checkout field validation failed.';
      return { ok: false, status: res.status, error: msg };
    }
    const returnedValues =
      body.values && typeof body.values === 'object'
        ? (body.values as Record<string, string>)
        : sanitizedValues;
    return {
      ok: true,
      referenceId: typeof body.referenceId === 'string' ? body.referenceId : normalizedRef,
      values: returnedValues,
    };
  } catch {
    return { ok: false, status: 0, error: 'Unable to reach custom checkout field validation.' };
  }
}
