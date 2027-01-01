/**
 * GCP-133: Formats a stay-package item's pricing basis suffix for guest-facing display.
 * Renders "(per night)", "(per guest)", or "(per stay)" so per_guest package items
 * are never mislabelled as "(per stay)".
 */
export function formatPackageItemBasis(basis: string | null | undefined): string {
  const normalized = (basis ?? '').trim().toLowerCase();
  if (normalized === 'per_night') return ' (per night)';
  if (normalized === 'per_guest') return ' (per guest)';
  return ' (per stay)';
}
