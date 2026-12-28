import { describe, expect, test } from 'vitest';
import { extractListingDetailPolicyUpdates } from './mergeListingDetailPolicyFields';

describe('extractListingDetailPolicyUpdates', () => {
  test('applies updated house rules and cancellation tier from detail payload', () => {
    const updates = extractListingDetailPolicyUpdates(
      {
        houseRulesText: '  No loud music after 10 PM.  ',
        houseRulesStructured: '{"smoking":false,"pets":true}',
        houseRulesPdfUrl: 'https://example.com/rules.pdf',
        cancellationTier: 'Strict',
        googleMapsUrl: 'https://maps.google.com/?q=1,2',
        securityDepositAmount: 1000,
      },
      {
        houseRulesText: 'Old rules',
        houseRulesStructured: '{"smoking":false,"pets":false}',
        houseRulesPdfUrl: null,
        cancellationTier: 'Flexible',
        googleMapsUrl: null,
        securityDepositAmount: null,
      },
    );

    expect(updates).toEqual({
      houseRulesText: 'No loud music after 10 PM.',
      houseRulesStructured: '{"smoking":false,"pets":true}',
      houseRulesPdfUrl: 'https://example.com/rules.pdf',
      cancellationTier: 'Strict',
      googleMapsUrl: 'https://maps.google.com/?q=1,2',
      securityDepositAmount: 1000,
    });
  });

  test('clears fields when detail payload explicitly sends null or empty string', () => {
    const updates = extractListingDetailPolicyUpdates(
      {
        houseRulesText: '',
        cancellationTier: null,
        securityDepositAmount: 0,
      },
      {
        houseRulesText: 'Old rules',
        cancellationTier: 'Moderate',
        securityDepositAmount: 500,
      },
    );

    expect(updates).toEqual({
      houseRulesText: null,
      cancellationTier: null,
      securityDepositAmount: null,
    });
  });
});
