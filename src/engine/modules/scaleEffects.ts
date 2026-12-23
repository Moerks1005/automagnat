import type { CompanyState, VehicleModel } from '../types/gameState';

/** Lowest share of the initial cost that practice alone can reach */
const LEARNING_FLOOR = 0.68;
/** Cars after which the first savings become noticeable */
const LEARNING_SCALE_UNITS = 400;
const LEARNING_EXPONENT = 0.32;

/** Cost factor from practice: the more cars of a model were built, the cheaper the next one */
export function computeLearningFactor(experienceUnits: number): number {
  const progress = Math.pow(1 + Math.max(0, experienceUnits) / LEARNING_SCALE_UNITS, -LEARNING_EXPONENT);
  return LEARNING_FLOOR + (1 - LEARNING_FLOOR) * progress;
}

/** Output from which suppliers start granting discounts */
const DISCOUNT_FROM_UNITS = 150;
const DISCOUNT_PER_TENFOLD = 0.055;
const MAX_DISCOUNT = 0.18;

/** Cost factor from purchasing in bulk, by the cars a company builds per quarter */
export function computePurchasingFactor(quarterlyOutput: number): number {
  if (quarterlyOutput <= DISCOUNT_FROM_UNITS) return 1;
  return 1 - Math.min(MAX_DISCOUNT, DISCOUNT_PER_TENFOLD * Math.log10(quarterlyOutput / DISCOUNT_FROM_UNITS));
}

export function computeQuarterlyOutput(company: CompanyState): number {
  return company.factories.reduce((sum, f) => sum + f.lastQuarterProducedUnits, 0);
}

/** A changed car has to be learned anew in part; new main components cost more of the practice */
export function computeRetainedExperience(
  model: Pick<VehicleModel, 'engineId' | 'transmissionId' | 'chassisId' | 'experienceUnits'>,
  next: Pick<VehicleModel, 'engineId' | 'transmissionId' | 'chassisId'>
): number {
  let retained = 0.9;
  if (next.engineId !== model.engineId) retained -= 0.2;
  if (next.chassisId !== model.chassisId) retained -= 0.2;
  if (next.transmissionId !== model.transmissionId) retained -= 0.1;
  return Math.round((model.experienceUnits ?? 0) * retained);
}

/** A variant shares most parts with the car it derives from */
export const VARIANT_EXPERIENCE_SHARE = 0.5;
