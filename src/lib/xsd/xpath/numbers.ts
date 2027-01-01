import { scaled } from "@lib/xsd/utils/compareValues.js";

// An xs:decimal is a whole number of units of 10^-scale, because a number would round it

const fractionLength = (text: string): number => text.split(".")[1]?.length ?? 0;

const decimalText = (units: bigint, scale: number): string => {
  const digits = String(units < 0n ? -units : units).padStart(scale + 1, "0");
  const split = digits.length - scale;
  const fraction = digits.slice(split).replace(/0+$/, "");
  return `${units < 0n ? "-" : ""}${digits.slice(0, split)}${fraction && `.${fraction}`}`;
};

/** The shortest spelling of an xs:decimal. */
export const canonicalDecimal = (text: string): string => {
  const scale = fractionLength(text);
  return decimalText(scaled(text, scale), scale);
};

/** The digits of a finite number, without an exponent. */
export const decimalOf = (value: number): string => {
  const [mantissa, exponent = "0"] = String(value).split("e");
  const written = fractionLength(mantissa);
  const units = scaled(mantissa, written);
  const scale = written - Number(exponent);
  return scale < 0 ? decimalText(units * 10n ** BigInt(-scale), 0) : decimalText(units, scale);
};

/** An xs:double or xs:float as text that reads back as the same number. */
export const numberText = (value: number): string => {
  if (Object.is(value, -0)) return "-0";
  return String(value).replace("Infinity", "INF");
};

/** Functions and Operators 17.1.2: as a decimal when it is near 1, and with an exponent otherwise. */
export const canonicalDouble = (value: number): string => {
  const size = Math.abs(value);
  if (!Number.isFinite(value) || value === 0 || (size >= 1e-6 && size < 1e6))
    return numberText(value);
  const [mantissa, exponent] = value.toExponential().split("e");
  return `${mantissa.includes(".") ? mantissa : `${mantissa}.0`}E${Number(exponent)}`;
};

/** The shortest number that is the same xs:float. Nine digits are always enough. */
export const shortestFloat = (value: number): number => {
  for (let digits = 1; digits <= 9; digits++) {
    const shorter = Number(value.toPrecision(digits));
    if (Math.fround(shorter) === value) return shorter;
  }
  return value;
};

/** How many digits a quotient has after its decimal point, besides those of its operands. */
const QUOTIENT_DIGITS = 20;

/** Undefined for an operator that decimals do not have, or a division by zero. */
export const calculateDecimals = (operator: string, a: string, b: string): string | undefined => {
  const scale = Math.max(fractionLength(a), fractionLength(b));
  const [x, y] = [scaled(a, scale), scaled(b, scale)];
  if (operator === "+") return decimalText(x + y, scale);
  if (operator === "-") return decimalText(x - y, scale);
  if (operator === "*") return decimalText(x * y, 2 * scale);
  if (y === 0n) return undefined;
  if (operator === "idiv") return decimalText(x / y, 0);
  if (operator === "mod") return decimalText(x % y, scale);
  const digits = scale + QUOTIENT_DIGITS;
  return decimalText((x * 10n ** BigInt(digits)) / y, digits);
};

const divideDown = (units: bigint, unit: bigint): bigint =>
  units / unit - (units % unit < 0n ? 1n : 0n);

export type Rounding = "floor" | "ceiling" | "round";

const ROUND_UNITS: Record<Rounding, (units: bigint, unit: bigint) => bigint> = {
  floor: divideDown,
  ceiling: (units, unit) => -divideDown(-units, unit),
  // A half goes up, also below zero
  round: (units, unit) => divideDown(2n * units + unit, 2n * unit),
};

export const roundDecimal = (rounding: Rounding, text: string): string => {
  const scale = fractionLength(text);
  return decimalText(ROUND_UNITS[rounding](scaled(text, scale), 10n ** BigInt(scale)), 0);
};
