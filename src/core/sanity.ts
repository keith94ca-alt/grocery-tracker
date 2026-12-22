/**
 * "454 kg, is that right?" Catches slips (wrong unit, missing decimal) before
 * they become the usual price. It asks, it never blocks.
 */
import { type NormalizedPrice, type PackSize, type PriceInput, describeInput, formatUnitPrice, toKind } from "./prices";
import { type Kind, kindOf, toBase } from "./units";

const AMOUNT: Record<Kind, { min: number; max: number }> = {
  mass: { min: 5, max: 40_000 }, // g
  volume: { min: 5, max: 60_000 }, // mL
  count: { min: 0, max: 200 },
};
/** cents per kg / L: outside this, somebody mistyped */
const UNIT_PRICE: Partial<Record<Kind, { min: number; max: number }>> = {
  mass: { min: 25, max: 40_000 },
  volume: { min: 10, max: 60_000 },
};
const TIMES_USUAL = 5;

export function unusualPrice(input: PriceInput, price: NormalizedPrice, usual: NormalizedPrice | null, pack?: PackSize | null): string | null {
  const kind = kindOf(input.unit);
  const base = toBase(input.quantity, input.unit);
  const shown = formatUnitPrice(price).primary;
  if (base < AMOUNT[kind].min || base > AMOUNT[kind].max) return `${describeInput(input)}: is that amount right? It works out to ${shown}.`;
  const range = UNIT_PRICE[kind];
  if (range && (price.centsPerCanonical < range.min || price.centsPerCanonical > range.max)) return `That works out to ${shown}. Is the price and unit right?`;
  const comparable = usual ? toKind(price, usual.kind, pack) : null;
  if (usual && comparable && usual.centsPerCanonical > 0) {
    const ratio = comparable.centsPerCanonical / usual.centsPerCanonical;
    if (ratio >= TIMES_USUAL || ratio <= 1 / TIMES_USUAL) {
      return `That's ${shown}, but you usually pay ${formatUnitPrice(usual).primary}. Is it right?`;
    }
  }
  return null;
}
