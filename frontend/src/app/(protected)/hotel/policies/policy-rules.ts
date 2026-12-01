// HTL-11 (HTL-09, HTL-10): the rules for the hotel policies form, the same as the backend's
// (UpdatePoliciesDto and HotelsService.findTierProblems). GEN-13: the backend still decides.

import type { FieldErrors } from "@/lib/api";

export interface CancellationTier {
  daysBeforeCheckIn: number;
  refundPercentage: number;
}

export interface HotelPolicies {
  checkInTime: string;
  checkOutTime: string;
  cancellationTiers: CancellationTier[];
}

/** One tier row as typed. `saved` rows came from the backend (removing one asks first, GEN-03). */
export interface TierRow {
  key: string;
  days: string;
  refund: string;
  saved: boolean;
}

export interface PoliciesValues {
  checkInTime: string;
  checkOutTime: string;
  tiers: TierRow[];
}

/** UpdatePoliciesDto: at most 20 tiers. */
export const MAX_TIERS = 20;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

let nextKey = 0;
export const newRowKey = () => `tier-${++nextKey}`;

export function valuesFromPolicies(policies: HotelPolicies): PoliciesValues {
  return {
    checkInTime: policies.checkInTime ?? "",
    checkOutTime: policies.checkOutTime ?? "",
    tiers: sortTiers(policies.cancellationTiers ?? []).map((tier) => ({
      key: newRowKey(),
      days: String(tier.daysBeforeCheckIn),
      refund: String(tier.refundPercentage),
      saved: true,
    })),
  };
}

export const tierField = (index: number, field: keyof CancellationTier) => `cancellationTiers.${index}.${field}`;

function isWholeAtLeastZero(value: string): boolean {
  return /^\d+$/.test(value.trim());
}

function isPercentage(value: string): boolean {
  const n = Number(value);
  return value.trim() !== "" && Number.isFinite(n) && n >= 0 && n <= 100;
}

/** HTL-09 times (HH:mm) and HTL-10 tiers (unique whole days ≥ 0, refund 0–100), per row. */
export function validatePolicies(values: PoliciesValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!TIME.test(values.checkInTime)) errors.checkInTime = ["Choose a check-in time."];
  if (!TIME.test(values.checkOutTime)) errors.checkOutTime = ["Choose a check-out time."];
  if (values.tiers.length > MAX_TIERS) errors.cancellationTiers = [`Use at most ${MAX_TIERS} tiers.`];

  const seen = new Set<number>();
  values.tiers.forEach((row, index) => {
    if (!isWholeAtLeastZero(row.days)) {
      errors[tierField(index, "daysBeforeCheckIn")] = ["Enter a whole number of days, 0 or more."];
    } else if (seen.has(Number(row.days))) {
      errors[tierField(index, "daysBeforeCheckIn")] = [`Another tier already uses ${Number(row.days)} days.`];
    } else {
      seen.add(Number(row.days));
    }
    if (!isPercentage(row.refund)) {
      errors[tierField(index, "refundPercentage")] = ["Enter a refund from 0 to 100."];
    }
  });
  return errors;
}

/** The body of PUT /hotels/:id/policies: both times and the complete tier list (it replaces the old one). */
export function toPoliciesBody(values: PoliciesValues): HotelPolicies {
  return {
    checkInTime: values.checkInTime,
    checkOutTime: values.checkOutTime,
    cancellationTiers: values.tiers.map((row) => ({
      daysBeforeCheckIn: Number(row.days),
      refundPercentage: Number(row.refund),
    })),
  };
}

export function sortTiers(tiers: CancellationTier[]): CancellationTier[] {
  return [...tiers].sort((a, b) => b.daysBeforeCheckIn - a.daysBeforeCheckIn);
}

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/**
 * FLT-09 selection rule, as guests will see it: a cancellation gets the tier with the
 * highest threshold not above the days left before check-in; with no such tier, 0%.
 */
export function describeTiers(tiers: CancellationTier[]): string[] {
  const sorted = sortTiers(tiers);
  if (sorted.length === 0) return ["No tiers: cancellations get no refund (0%)."];
  const lines = sorted.map((tier, index) => {
    const upper = index === 0 ? null : sorted[index - 1].daysBeforeCheckIn - 1;
    const range =
      upper === null
        ? `${days(tier.daysBeforeCheckIn)} or more before check-in`
        : upper === tier.daysBeforeCheckIn
          ? `${days(tier.daysBeforeCheckIn)} before check-in`
          : `${tier.daysBeforeCheckIn} to ${days(upper)} before check-in`;
    return `Cancel ${range}: ${tier.refundPercentage}% refund.`;
  });
  const lowest = sorted[sorted.length - 1].daysBeforeCheckIn;
  if (lowest > 0) {
    lines.push(`Cancel ${lowest === 1 ? "0 days" : `0 to ${days(lowest - 1)}`} before check-in: no refund (0%).`);
  }
  return lines;
}

/** The tiers that are complete and valid enough to preview. */
export function previewTiers(rows: TierRow[]): CancellationTier[] {
  const seen = new Set<number>();
  const tiers: CancellationTier[] = [];
  for (const row of rows) {
    if (!isWholeAtLeastZero(row.days) || !isPercentage(row.refund)) continue;
    const d = Number(row.days);
    if (seen.has(d)) continue;
    seen.add(d);
    tiers.push({ daysBeforeCheckIn: d, refundPercentage: Number(row.refund) });
  }
  return tiers;
}

const SHOWN_ERROR_KEY = /^(checkInTime|checkOutTime|cancellationTiers|policies|cancellationTiers\.\d+\.(daysBeforeCheckIn|refundPercentage))$/;

/** True when at least one backend field error has a place on the form. */
export function hasShownFieldError(errors: FieldErrors): boolean {
  return Object.keys(errors).some((key) => SHOWN_ERROR_KEY.test(key));
}
