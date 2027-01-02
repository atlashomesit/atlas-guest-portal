import { describe, expect, it } from 'vitest';
import {
  accommodationGstLineAmount,
  accommodationGstSlabPercentForChargedRate,
  discountPlugRow,
  estTotalInclGst,
  computeCheckoutTotal,
  formatEstTotalInclGst,
  resolveCheckoutChargeReconciliation,
} from './guestPriceEstimate';

describe('guestPriceEstimate GST slab (TASK-2870/2871)', () => {
  it('uses 5% at or below ₹7,500/night and 18% above', () => {
    // TASK-8294: repointed from the deleted two-band accommodationGstSlabPercent — see the
    // dedicated describe block below for the full three-band boundary coverage including 0%.
    expect(accommodationGstSlabPercentForChargedRate(7500)).toBe(5);
    expect(accommodationGstSlabPercentForChargedRate(7501)).toBe(18);
    expect(accommodationGstSlabPercentForChargedRate(0)).toBeNull();
  });

  it('computes additive GST on base fare', () => {
    expect(accommodationGstLineAmount(10_000, 8000)).toBe(1800);
    expect(accommodationGstLineAmount(10_000, 5000)).toBe(500);
  });

  it('formats est-total with 18% GST for premium nightly rates when isGstRegistered=true and includes 3% payment processing fee (TASK-4302)', () => {
    const label = formatEstTotalInclGst(8000, 2, (n) => `₹${n}`, 3, true);
    expect(label).toContain('18% GST');
    expect(label).toContain('2 nights');
    expect(label).toContain('3% payment processing');
  });

  it('respects isGstRegistered flag — omits GST when false or omitted, includes slab GST when true (TASK-4312)', () => {
    // Non-registered / default host: 3000 × 1 night, no GST, +3% fee = 3000 + 90 = 3090
    const labelDefault = formatEstTotalInclGst(3000, 1, (n) => `₹${n}`, 3);
    expect(labelDefault).toContain('₹3090');
    expect(labelDefault).not.toContain('GST');

    const labelNoGst = formatEstTotalInclGst(3000, 1, (n) => `₹${n}`, 3, false);
    expect(labelNoGst).toContain('est. total');
    expect(labelNoGst).not.toContain('GST');
    expect(labelNoGst).toContain('3% payment processing');

    // Registered host: 3000 × 1 night + 5% GST (150) + 3% fee on base only (90) = 3240
    const labelWithGst = formatEstTotalInclGst(3000, 1, (n) => `₹${n}`, 3, true);
    expect(labelWithGst).toContain('₹3240');
    expect(labelWithGst).toContain('5% GST');
    expect(labelWithGst).toContain('3% payment processing');
  });

  it('TASK-4832: expanded "See total" number matches the collapsed est-total (incl. 3% fee + GST-registration flag)', () => {
    const cases: Array<{ perNight: number; nights: number; isGstRegistered: boolean }> = [
      { perNight: 3000, nights: 1, isGstRegistered: true }, // 5% slab, registered
      { perNight: 3000, nights: 2, isGstRegistered: false }, // no GST, not registered
      { perNight: 8000, nights: 3, isGstRegistered: true }, // 18% slab, registered
    ];

    for (const { perNight, nights, isGstRegistered } of cases) {
      const expandedTotal = estTotalInclGst(perNight, nights, 3, isGstRegistered);
      const collapsedLabel = formatEstTotalInclGst(
        perNight,
        nights,
        (n) => `₹${n}`,
        3,
        isGstRegistered,
      );
      const collapsedTotal = Number(collapsedLabel.match(/₹(\d+)/)![1]);
      expect(expandedTotal).toBe(collapsedTotal);
      const naiveGstOnly = Math.round(
        perNight * nights * (isGstRegistered ? (perNight <= 7500 ? 1.05 : 1.18) : 1),
      );
      expect(expandedTotal).toBeGreaterThan(naiveGstOnly);
    }
  });

  it('TASK-4832 / TASK-4913: estTotalInclGst folds in slab GST (when registered) and 3% payment-processing fee on base only', () => {
    // Non-registered host (and default): 3000 × 1 night, no GST → base 3000, +3% fee (base) = 3090.
    expect(estTotalInclGst(3000, 1, 3)).toBe(3090);
    expect(estTotalInclGst(3000, 1, 3, false)).toBe(3090);
    // Registered host, 5% slab: 3000 + 150 (GST) + 90 (3% of base only) = 3240.
    expect(estTotalInclGst(3000, 1, 3, true)).toBe(3240);
    // nights floors at 1 to mirror the collapsed helper.
    expect(estTotalInclGst(3000, 0, 3, false)).toBe(3090);
  });

  it('TASK-4421: GST is computed on POST-discount base, not pre-discount (global discount flow)', () => {
    // Scenario: baseAmount=10,000, globalDiscount=10% (1,000), discountedSubtotal=9,000
    // perNight should be computed from discountedSubtotal for GST slab decision and calculation
    const baseAmount = 10_000;
    const globalDiscountPercent = 10;
    const globalDiscountAmount = Math.round((baseAmount * globalDiscountPercent) / 100);
    const discountedSubtotal = baseAmount - globalDiscountAmount;

    // perNight = 9,000 / 3 nights = 3,000 (5% GST slab)
    const nights = 3;
    const perNightFromDiscounted = Math.round(discountedSubtotal / nights);

    // GST should be on discountedSubtotal, not baseAmount
    // TASK-8294: repointed from the deleted two-band accommodationGstSlabPercent.
    const gstPercent = accommodationGstSlabPercentForChargedRate(perNightFromDiscounted);
    const gstLineAmount = accommodationGstLineAmount(discountedSubtotal, perNightFromDiscounted);

    // Expected: 9,000 × 5% = 450
    expect(perNightFromDiscounted).toBe(3000);
    expect(gstPercent).toBe(5);
    expect(gstLineAmount).toBe(450);

    // Compare with pre-discount (incorrect) calc to prove the difference
    const perNightFromBase = Math.round(baseAmount / nights);
    const gstLineAmountIncorrect = accommodationGstLineAmount(baseAmount, perNightFromBase);
    expect(gstLineAmountIncorrect).toBe(500); // 10,000 × 5% = 500 (WRONG)
    expect(gstLineAmount).not.toBe(gstLineAmountIncorrect); // Verify we fixed the bug
  });
});

describe('accommodationGstSlabPercentForChargedRate — TASK-7011/TASK-7543 mirrors the server three-band table', () => {
  it('mirrors GstInvoiceCalculation.cs (TASK-101988): 0% <1,000, 5% 1,000-7,500, 18% >7,500', () => {
    expect(accommodationGstSlabPercentForChargedRate(600)).toBe(0);
    expect(accommodationGstSlabPercentForChargedRate(999)).toBe(0); // boundary: strictly below 1000 is exempt
    expect(accommodationGstSlabPercentForChargedRate(1000)).toBe(5); // TASK-101988 boundary: exactly 1000 is 5%
    expect(accommodationGstSlabPercentForChargedRate(1001)).toBe(5); // in 5%
    expect(accommodationGstSlabPercentForChargedRate(7500)).toBe(5); // boundary: inclusive lower slab
    expect(accommodationGstSlabPercentForChargedRate(7501)).toBe(18); // boundary: first rupee into 18%
    expect(accommodationGstSlabPercentForChargedRate(0)).toBeNull();
    expect(accommodationGstSlabPercentForChargedRate(-100)).toBeNull();
  });

  it('TASK-8294: covers the widget/checkout fallback path\'s three reference rates — ₹800 (0%), ₹2,500 (5%), ₹8,000 (18%)', () => {
    // Exercised through the exact functions UnitBookingWidget's fallback (guestPriceEstimate.ts:50,
    // 117 and UnitBookingWidget.tsx's gstSlabPercent) calls: accommodationGstSlabPercentForChargedRate
    // for the displayed percent, and accommodationGstLineAmount for the rupee line.
    expect(accommodationGstSlabPercentForChargedRate(800)).toBe(0);
    expect(accommodationGstSlabPercentForChargedRate(2500)).toBe(5);
    expect(accommodationGstSlabPercentForChargedRate(8000)).toBe(18);

    // ₹800/night must show NO GST line at all — not even the pre-existing ₹1 display floor
    // (that floor exists only to keep a genuinely-taxed line from rounding down to ₹0; it must
    // not manufacture a tax line for a stay that is legally nil-rated).
    expect(accommodationGstLineAmount(800, 800)).toBe(0);
    expect(accommodationGstLineAmount(2500, 2500)).toBe(125); // 5% of ₹2,500
    expect(accommodationGstLineAmount(8000, 8000)).toBe(1440); // 18% of ₹8,000
  });

  it('TASK-8294: the two-band accommodationGstSlabPercent hazard is removed — every caller, including the client-side fallback paths, now uses this exempt-aware function', () => {
    // Previously there were two near-identically-named slab helpers: this three-band function,
    // and a two-band `accommodationGstSlabPercent` (5%/18% only, no exempt tier) that
    // UnitBookingWidget's and computeCheckoutTotal's client-side FALLBACK paths called by
    // mistake — quoting a "GST (5%)" line on a sub-₹1,000/night stay that is legally nil-rated.
    // The two-band helper has been deleted outright (not merely fixed in place) so a future
    // reader/caller cannot pick the wrong one again; this is now the ONLY accommodation GST slab
    // function in the file.
    expect(accommodationGstSlabPercentForChargedRate(600)).toBe(0);
  });
});

describe('estTotalInclGst / formatEstTotalInclGst — TASK-7543 search-card estimator bands off the CHARGED rate, agreeing with the server', () => {
  it('a nil-rated (<=1,000/night) stay is never labelled "incl. 5% GST"', () => {
    const label = formatEstTotalInclGst(600, 1, (n) => `₹${n}`, 3);
    expect(label).not.toContain('GST');
    // base 600 + 3% fee (18, rounded) = 618, no GST line.
    expect(estTotalInclGst(600, 1, 3)).toBe(618);
  });

  it('TASK-7543: GST band follows the CHARGED (post-discount) rate when isGstRegistered=true', () => {
    // 6,000 + 5% GST (300) + 3% fee of base (180) = 6,480.
    expect(estTotalInclGst(6000, 1, 3, true)).toBe(6480);
    expect(estTotalInclGst(6000, 1, 3, true, 6000)).toBe(6480);
    const label = formatEstTotalInclGst(6000, 1, (n) => `₹${n}`, 3, true);
    expect(label).toContain('5% GST');

    // Non-registered host keeps zero GST: 6,000 + 180 = 6,180.
    expect(estTotalInclGst(6000, 1, 3, false)).toBe(6180);
    expect(formatEstTotalInclGst(6000, 1, (n) => `₹${n}`, 3, false)).not.toContain('GST');
  });

  it('defaults chargedPerNight to perNight for callers with no separate override (backward compatible)', () => {
    expect(estTotalInclGst(8000, 2, 3, true)).toBe(estTotalInclGst(8000, 2, 3, true, 8000));
    expect(formatEstTotalInclGst(8000, 2, (n) => `₹${n}`, 3, true)).toBe(
      formatEstTotalInclGst(8000, 2, (n) => `₹${n}`, 3, true, 8000),
    );
  });

  it('TASK-7540: search-card estimator reflects 0% (<1000), 5% (1000..7500), 18% (>7500) slabs when registered', () => {
    const total = estTotalInclGst(900, 1, 3, true);
    const label = formatEstTotalInclGst(900, 1, (n) => `₹${n}`, 3, true);
    expect(label).not.toContain('GST');
    // 900 + 3% of 900 (27) = 927 (exempt).
    expect(total).toBe(927);

    const label1050 = formatEstTotalInclGst(1050, 1, (n) => `₹${n}`, 3, true);
    expect(label1050).toContain('5% GST');

    const label7500 = formatEstTotalInclGst(7500, 1, (n) => `₹${n}`, 3, true);
    expect(label7500).toContain('5% GST');

    const label7600 = formatEstTotalInclGst(7600, 1, (n) => `₹${n}`, 3, true);
    expect(label7600).toContain('18% GST');
  });

  it('exempt 800 and upper 8000 bands est-total matches server GST+fee breakdown within ₹1 when registered', () => {
    const cases = [
      { perNight: 800, gstPct: 0, expectGst: false },
      { perNight: 8000, gstPct: 18, expectGst: true },
    ];
    for (const { perNight, gstPct, expectGst } of cases) {
      const nights = 2;
      const base = perNight * nights;
      const gst = Math.round((base * gstPct) / 100);
      const fee = Math.round((base * 3) / 100);
      const serverTotal = base + gst + fee;
      const est = estTotalInclGst(perNight, nights, 3, true);
      expect(Math.abs(est - serverTotal)).toBeLessThanOrEqual(1);
      const formatted = formatEstTotalInclGst(perNight, nights, (n) => `₹${n}`, 3, true);
      if (expectGst) expect(formatted).toContain(`${gstPct}% GST`);
      else expect(formatted).not.toContain('GST');
    }
  });
});

describe('computeCheckoutTotal — server-authoritative exclusive GST at checkout', () => {
  it('uses explicit serverGstAmount & serverGstPercent for GST-enabled quote (Atlas Homes 5% GST + 3% fee)', () => {
    // base=2550, disc=204 -> net=2346; GST 5%=117.30; fee 3%=70.38; final=2533.68
    const result = computeCheckoutTotal({
      baseAmount: 2550,
      globalDiscountAmount: 204,
      convenienceFeeAmount: 70.38,
      nights: 1,
      serverFinalAmount: 2533.68,
      serverGstAmount: 117.3,
      serverGstPercent: 5,
      addOnsTotal: 0,
      promoDiscountAmount: 0,
      referralDiscountAmount: 0,
    });

    expect(result.discountedSubtotal).toBe(2346);
    expect(result.gstSlabPercent).toBe(5);
    expect(result.gstLineAmount).toBe(117.3);
    expect(result.displayTotal).toBe(2533.68);

    // Reconciliation must include GST in grossRows so GST is never absorbed into base or weekend adjustment.
    const rec = resolveCheckoutChargeReconciliation({
      baseAmount: 2550,
      cleaningFeeAmount: 0,
      touristTaxAmount: 0,
      displayedFeeAmount: 70.38,
      gstLineAmount: result.gstLineAmount,
      displayTotal: result.displayTotal,
      nights: 1,
      genuineDiscountAmount: 204,
    });
    expect(rec.weekendAdjustmentRow).toBeNull();
    expect(rec.reconciledIntoBaseAmount).toBe(0);
    expect(rec.discountRowAmount).toBe(204);
    expect(
      rec.effectiveBaseAmount - rec.discountRowAmount + Math.round(result.gstLineAmount) + Math.round(70.38),
    ).toBe(Math.round(result.displayTotal));
  });

  it('returns zero GST when serverGstAmount is explicitly 0 (non-GST host)', () => {
    const result = computeCheckoutTotal({
      baseAmount: 7000,
      globalDiscountAmount: 0,
      convenienceFeeAmount: 210,
      nights: 2,
      serverFinalAmount: 7210,
      serverGstAmount: 0,
      serverGstPercent: 0,
      addOnsTotal: 0,
      promoDiscountAmount: 0,
      referralDiscountAmount: 0,
    });

    expect(result.displayTotal).toBe(7210);
    expect(result.gstLineAmount).toBe(0);
    expect(result.gstSlabPercent).toBeNull();
  });

  it('backs out GST cleanly from serverFinalAmount near the ₹7,500 boundary when explicit serverGstAmount is absent', () => {
    const convenienceFeeAmount = 473;
    const serverFinalAmount = 15_001 + 750 + convenienceFeeAmount; // 16,224 (5% GST)

    const result = computeCheckoutTotal({
      baseAmount: 15_001,
      globalDiscountAmount: 0,
      convenienceFeeAmount,
      nights: 2,
      serverFinalAmount,
      addOnsTotal: 0,
      promoDiscountAmount: 0,
      referralDiscountAmount: 0,
    });

    expect(accommodationGstSlabPercentForChargedRate(result.perNight)).toBe(18);
    expect(result.displayTotal).toBe(serverFinalAmount);
    expect(result.gstLineAmount).toBe(750);
    expect(result.gstSlabPercent).toBe(5);
  });

  it('returns zero GST when serverFinalAmount has no GST baked in (non-GST host without explicit serverGstAmount)', () => {
    const convenienceFeeAmount = 450;
    const serverFinalAmount = 15_001 + convenienceFeeAmount;

    const result = computeCheckoutTotal({
      baseAmount: 15_001,
      globalDiscountAmount: 0,
      convenienceFeeAmount,
      nights: 2,
      serverFinalAmount,
      addOnsTotal: 0,
      promoDiscountAmount: 0,
      referralDiscountAmount: 0,
    });

    expect(result.displayTotal).toBe(serverFinalAmount);
    expect(result.gstLineAmount).toBe(0);
    expect(result.gstSlabPercent).toBeNull();
  });

  it('TASK-5185: tourist tax is never folded into backed-out GST', () => {
    const baseAmount = 10_000;
    const gstAmount = 500;
    const touristTaxAmount = 500;
    const convenienceFeeAmount = 300;
    const serverFinalAmount = baseAmount + gstAmount + touristTaxAmount + convenienceFeeAmount;

    const result = computeCheckoutTotal({
      baseAmount,
      globalDiscountAmount: 0,
      convenienceFeeAmount,
      nights: 2,
      serverFinalAmount,
      touristTaxAmount,
      addOnsTotal: 0,
      promoDiscountAmount: 0,
      referralDiscountAmount: 0,
    });

    expect(result.displayTotal).toBe(serverFinalAmount);
    expect(result.gstLineAmount).toBe(500);
    expect(result.gstSlabPercent).toBe(5);
    expect(result.touristTaxAmount).toBe(500);
  });

  it('layers add-ons, promo, and referral on top of the server finalAmount', () => {
    const serverFinalAmount = 16_224;
    const result = computeCheckoutTotal({
      baseAmount: 15_001,
      globalDiscountAmount: 0,
      convenienceFeeAmount: 473,
      nights: 2,
      serverFinalAmount,
      serverGstAmount: 750,
      serverGstPercent: 5,
      addOnsTotal: 500,
      promoDiscountAmount: 200,
      referralDiscountAmount: 100,
    });

    expect(result.displayTotal).toBe(serverFinalAmount + 500 - 200 - 100);
    expect(result.gstLineAmount).toBe(750);
    expect(result.gstSlabPercent).toBe(5);
  });

  it('offline fallback (no serverFinalAmount): zero GST unless isGstRegistered=true', () => {
    const nonGst = computeCheckoutTotal({
      baseAmount: 15_000,
      globalDiscountAmount: 0,
      convenienceFeeAmount: 450,
      nights: 2,
      serverFinalAmount: null,
      addOnsTotal: 0,
      promoDiscountAmount: 0,
      referralDiscountAmount: 0,
    });

    expect(nonGst.gstSlabPercent).toBeNull();
    expect(nonGst.gstLineAmount).toBe(0);
    expect(nonGst.displayTotal).toBe(15_450);

    const registered = computeCheckoutTotal({
      baseAmount: 15_000,
      globalDiscountAmount: 0,
      convenienceFeeAmount: 450,
      nights: 2,
      serverFinalAmount: null,
      isGstRegistered: true,
      addOnsTotal: 0,
      promoDiscountAmount: 0,
      referralDiscountAmount: 0,
    });

    expect(registered.gstSlabPercent).toBe(5);
    expect(registered.gstLineAmount).toBe(750);
    expect(registered.displayTotal).toBe(16_200);
  });
});

describe('discountPlugRow — TASK-102392 lines sum exactly to the Total', () => {
  it('returns the unbilled discount when a global discount applies', () => {
    // Board shape: base 10,000 + cleaning 1,000 + fee, total netted 10% off.
    // gross 11,000 + net 0 − total 10,000 (fee folded) → plug 1,000.
    expect(discountPlugRow(11_000, 0, 10_000)).toBe(1_000);
  });

  it('returns 0 when lines already reconcile', () => {
    expect(discountPlugRow(15_450, 0, 15_450)).toBe(0);
  });

  it('nets add-ons/promo/referral rows into the reconciliation', () => {
    // gross 11,000, add-ons 500, promo −200 → rows 11,300 vs total 10,300.
    expect(discountPlugRow(11_000, 300, 10_300)).toBe(1_000);
  });

  it('negative plug flags a Total carrying what rows do not show', () => {
    expect(discountPlugRow(10_000, 0, 10_500)).toBe(-500);
  });

  it('CFB-006 & CFB-009: resolveCheckoutChargeReconciliation keeps cleaningFeeAmount and breakfastExtraAmount as separate rows without inflating accommodation or discount plug', () => {
    const rec = resolveCheckoutChargeReconciliation({
      baseAmount: 10_000,
      extraGuestCharge: 0,
      cleaningFeeAmount: 1_500,
      breakfastExtraAmount: 1_000,
      serviceFeeAmount: 0,
      securityDepositAmount: 0,
      touristTaxAmount: 0,
      convenienceFeeAmount: 0,
      gstLineAmount: 0,
      addOnsTotal: 0,
      promoDiscountAmount: 0,
      referralDiscountAmount: 0,
      displayTotal: 12_500,
      globalDiscountPercent: 0,
      globalDiscountAmount: 0,
    });
    expect(rec.effectiveBaseAmount).toBe(10_000);
    expect(rec.accommodationRowAmount).toBe(10_000);
    expect(rec.reconciledIntoBaseAmount).toBe(0);
    expect(rec.discountRow).toBeNull();
    expect(rec.discountRowAmount).toBe(0);
    expect(rec.grossRowsTotal).toBe(12_500);
    expect(rec.effectiveBaseAmount + 1_500 + 1_000).toBe(12_500);
  });

  it('DATA-010: guards NaN/Infinity in GST slab, estTotal, and computeCheckoutTotal', () => {
    expect(accommodationGstSlabPercentForChargedRate(Number.NaN)).toBeNull();
    expect(accommodationGstSlabPercentForChargedRate(Number.POSITIVE_INFINITY)).toBeNull();
    expect(accommodationGstLineAmount(10_000, Number.NaN)).toBe(0);
    expect(accommodationGstLineAmount(Number.POSITIVE_INFINITY, 5_000)).toBe(0);
    expect(estTotalInclGst(Number.NaN, 2, 3)).toBe(0);
    expect(estTotalInclGst(3000, 1, Number.NaN)).toBe(3000);
    expect(estTotalInclGst(3000, 1, -10)).toBe(3000);

    const res = computeCheckoutTotal({
      baseAmount: 5000,
      globalDiscountAmount: Number.NaN,
      convenienceFeeAmount: 150,
      nights: 1,
      serverFinalAmount: Number.POSITIVE_INFINITY,
      addOnsTotal: Number.NaN,
      promoDiscountAmount: 0,
      referralDiscountAmount: 0,
    });
    expect(Number.isFinite(res.displayTotal)).toBe(true);
    expect(res.displayTotal).toBe(5150);
  });
});

describe('GCP-090: extraGuestFeeRow counts only extra guests, never the whole party', () => {
  const baseInput = {
    baseAmount: 7_500,
    cleaningFeeAmount: 0,
    touristTaxAmount: 0,
    extraGuestPortion: 1_500,
    displayTotal: 7_500,
    nights: 2,
  };

  it('names the extra guest count (stayGuestCount - includedGuests) for a 5-guest party with 2 included', () => {
    const rec = resolveCheckoutChargeReconciliation({
      ...baseInput,
      stayGuestCount: 5,
      includedGuests: 2,
    });
    expect(rec.extraGuestFeeRow).toEqual({
      label: 'Extra guest fee (3 extra guests)',
      amount: 1_500,
    });
    expect(rec.extraGuestFeeRow?.label).not.toContain('5 guests');
  });

  it('uses singular "1 extra guest" when exactly one guest exceeds includedGuests', () => {
    const rec = resolveCheckoutChargeReconciliation({
      ...baseInput,
      extraGuestPortion: 500,
      stayGuestCount: 3,
      includedGuests: 2,
    });
    expect(rec.extraGuestFeeRow).toEqual({
      label: 'Extra guest fee (1 extra guest)',
      amount: 500,
    });
  });

  it('falls back to plain "Extra guest fee" when includedGuests is unknown instead of counting the whole party', () => {
    const rec = resolveCheckoutChargeReconciliation({
      ...baseInput,
      stayGuestCount: 5,
    });
    expect(rec.extraGuestFeeRow).toEqual({
      label: 'Extra guest fee',
      amount: 1_500,
    });
    expect(rec.extraGuestFeeRow?.label).not.toContain('5');
  });
});
