import { describe, expect, it } from 'vitest';
import {
  calculateDiscountedPayback,
  calculateIrr,
  deriveCapexOpexAhead,
  deriveCapexOpexSplit,
  deriveCfoMetrics,
  portfolioCapexOpexAhead,
  totalProjectInvestment,
} from '../cfo-metrics';
import { costsAhead } from '../costs-ahead';
import { calculateEcvForGate } from '../financial-calculator';

describe('cfo-metrics', () => {
  it('computes exact analytical IRR and returns null when invalid', () => {
    expect(calculateIrr(100, [{ year: 1, amount: 110 }])).toBeCloseTo(0.1, 6);
    expect(calculateIrr(100, [{ year: 1, amount: 60 }, { year: 2, amount: 60 }])).toBeCloseTo(0.130662, 5);
    expect(calculateIrr(100, [{ year: 1, amount: 80 }])).toBeCloseTo(-0.2, 6);
    expect(calculateIrr(100, [{ year: 1, amount: -50 }])).toBeNull();
    expect(calculateIrr(0, [{ year: 1, amount: 100 }])).toBeNull();
    expect(calculateIrr(100, [])).toBeNull();
  });

  it('computes exact and interpolated discounted payback period', () => {
    expect(calculateDiscountedPayback(100, [{ year: 1, amount: 100 }], 0)).toBeCloseTo(1, 6);
    expect(calculateDiscountedPayback(100, [{ year: 1, amount: 50 }, { year: 2, amount: 100 }], 0)).toBeCloseTo(1.5, 6);
    // At 10%: Y1 PV = 110/1.1 = 100 -> payback at year 1.
    expect(calculateDiscountedPayback(100, [{ year: 1, amount: 110 }], 0.1)).toBeCloseTo(1, 6);
    expect(calculateDiscountedPayback(100, [{ year: 1, amount: 40 }], 0.05)).toBeNull();
    expect(calculateDiscountedPayback(0, [{ year: 1, amount: 40 }], 0.05)).toBeNull();
    expect(calculateDiscountedPayback(100, [{ year: 0, amount: 120 }], 0.05)).toBe(0);
  });

  it('derives unrisked metrics for Robo-Picker fixture costs and cash flows', () => {
    const robo = {
      feasibilityCost: 0,
      devCost: 1_000_000,
      validationCost: 500_000,
      commercializationCost: 1_500_000,
      discountRate: 0,
      cashFlows: [{ year: 1, amount: 8_000_000 }],
    };
    expect(totalProjectInvestment(robo)).toBe(3_000_000);
    const metrics = deriveCfoMetrics(robo);
    expect(metrics.unriskedNpv).toBe(5_000_000);
    expect(metrics.irr).toBeCloseTo((8_000_000 / 3_000_000) - 1, 5);
    expect(metrics.discountedPaybackYears).toBeCloseTo(3 / 8, 5);
  });

  it('derives full-project CapEx/OpEx split and flags over-estimate stages', () => {
    const base = {
      feasibilityCost: 100_000,
      devCost: 600_000,
      validationCost: 700_000,
      commercializationCost: 500_000,
    };
    expect(deriveCapexOpexSplit(base)).toEqual({
      hasCapex: false,
      totalCapex: 0,
      totalOpex: 1_900_000,
      overEstimateStages: [],
    });

    const withPartial = { ...base, capexByStage: { development: 200_000, launch: 150_000 } };
    expect(deriveCapexOpexSplit(withPartial)).toEqual({
      hasCapex: true,
      totalCapex: 350_000,
      totalOpex: 1_550_000,
      overEstimateStages: [],
    });

    const over = { ...base, capexByStage: { development: 750_000, launch: 600_000 } };
    expect(deriveCapexOpexSplit(over)).toEqual({
      hasCapex: true,
      totalCapex: 1_350_000,
      totalOpex: 550_000,
      overEstimateStages: ['development', 'launch'],
    });
  });

  it('keeps CapEx + OpEx still ahead equal to costsAhead across gates 2-5 and sums portfolios', () => {
    const financials = {
      feasibilityCost: 100_000,
      devCost: 600_000,
      validationCost: 700_000,
      commercializationCost: 500_000,
      actualCostByStage: { development: 450_000 },
      capexByStage: { 'business-case': 20_000, development: 300_000, testing: 100_000, launch: 250_000 },
    };
    for (const gate of [2, 3, 4, 5]) {
      const ahead = costsAhead(financials, gate);
      const split = deriveCapexOpexAhead(financials, gate);
      expect(split.hasCapex).toBe(true);
      expect(split.capexAhead + split.opexAhead).toBe(ahead.total);
    }
    // At Gate 3, development has $150K left (clamped from $300K CapEx -> $150K CapEx, $0 OpEx).
    expect(deriveCapexOpexAhead(financials, 3)).toEqual({
      hasCapex: true,
      capexAhead: 150_000 + 100_000 + 250_000,
      opexAhead: 600_000 + 250_000,
    });
    const plain = {
      feasibilityCost: 0,
      devCost: 200_000,
      validationCost: 0,
      commercializationCost: 0,
    };
    expect(portfolioCapexOpexAhead([{ financials, gate: 3 }, { financials: plain, gate: 3 }])).toEqual({
      hasCapex: true,
      capexAhead: 500_000,
      opexAhead: 1_050_000,
    });
    expect(portfolioCapexOpexAhead([{ financials: plain, gate: 3 }])).toEqual({
      hasCapex: false,
      capexAhead: 0,
      opexAhead: 200_000,
    });
  });

  it('leaves Robo-Picker Gate 3 ECV ($1,112,500) invariant when capexByStage is set', () => {
    const roboInputs = {
      s: 8_000_000,
      pc: 0.6,
      pd: 0.625,
      pv: 0.8,
      pf: 1,
      c: 500_000,
      v: 700_000,
      d: 600_000,
      f: 0,
    };
    const ecv = calculateEcvForGate(3, roboInputs);
    expect(ecv).toBeCloseTo(1_112_500, 2);
    // CapEx split is orthogonal metadata inside the same stage estimates.
    const split = deriveCapexOpexSplit({
      feasibilityCost: 0,
      devCost: 600_000,
      validationCost: 700_000,
      commercializationCost: 500_000,
      capexByStage: { development: 200_000, launch: 250_000 },
    });
    expect(split.totalCapex + split.totalOpex).toBe(1_800_000);
    expect(calculateEcvForGate(3, roboInputs)).toBe(ecv);
  });
});
