import { parseNumericValue } from "@lib/xsd/utils/numericValue.js";

/** Negative, zero or positive like a sort function; undefined when the two values have no order. */
type Order = number | undefined;

/** As a whole number of units of 10^-scale, because a number would round it. */
const scaled = (text: string, scale: number): bigint => {
  const [intPart, fracPart = ""] = text.replace(/^[+-]/, "").split(".");
  const units = BigInt(`0${intPart}${fracPart.padEnd(scale, "0")}`);
  return text.startsWith("-") ? -units : units;
};

const compareDecimals = (a: string, b: string): Order => {
  const scale = Math.max(a.length, b.length);
  const difference = scaled(a, scale) - scaled(b, scale);
  return difference === 0n ? 0 : difference < 0n ? -1 : 1;
};

const DAY = 86400;
const MAX_TIMEZONE = 14 * 3600;

/** The seconds from a fixed moment to the start of a day. `month` counts from 0, and may be outside the year. */
const startOfDay = (year: number, month: number, day: number): number => {
  const fullYear = year + Math.floor(month / 12);
  // The calendar repeats every 400 years, which are 146097 days. Date does not have every year of XSD
  const cycles = Math.floor(fullYear / 400);
  const milliseconds = Date.UTC(
    2000 + fullYear - cycles * 400,
    month - Math.floor(month / 12) * 12,
    day,
  );
  return milliseconds / 1000 + cycles * 146097 * DAY;
};

/** What makes a value of the other date and time types the start of an xs:dateTime. */
export const TO_DATE_TIME = new Map<string, (text: string) => string>([
  ["xs:dateTime", (text) => text],
  ["xs:date", (text) => text],
  ["xs:gYearMonth", (text) => text],
  ["xs:gYear", (text) => text],
  ["xs:time", (text) => `2000-01-01T${text}`],
  ["xs:gMonthDay", (text) => `2000${text.slice(1)}`],
  ["xs:gMonth", (text) => `2000${text.slice(1)}`],
  ["xs:gDay", (text) => `2000-01${text.slice(2)}`],
]);

const DATE_TIME =
  /^(-?\d+)(?:-(\d\d)(?:-(\d\d)(?:T(\d\d):(\d\d):([\d.]+))?)?)?(?:(Z)|([+-])(\d\d):(\d\d))?$/;

export const parseDateTime = (text: string): { seconds: number; hasTimezone: boolean } => {
  const [, year, month = 1, day = 1, hours = 0, minutes = 0, seconds = 0, utc, sign, ...zone] =
    DATE_TIME.exec(text) ?? [];
  const offset = sign ? Number(`${sign}1`) * (Number(zone[0]) * 3600 + Number(zone[1]) * 60) : 0;
  const time = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
  return {
    seconds: startOfDay(Number(year), Number(month) - 1, Number(day)) + time - offset,
    hasTimezone: Boolean(utc ?? sign),
  };
};

/** Datatypes 1.0, 3.2.7.4: a value without a timezone can be in any. */
const compareDateTimes = (a: string, b: string): Order => {
  const [first, second] = [parseDateTime(a), parseDateTime(b)];
  const difference = first.seconds - second.seconds;
  const isCertain = first.hasTimezone === second.hasTimezone || Math.abs(difference) > MAX_TIMEZONE;
  return isCertain ? difference : undefined;
};

const DURATION =
  /^(-)?P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?)?$/;

export const parseDuration = (text: string): { months: number; seconds: number } => {
  const [, minus, ...parts] = DURATION.exec(text) ?? [];
  const [years, months, days, hours, minutes, seconds] = parts.map((part) => Number(part ?? 0));
  const sign = minus ? -1 : 1;
  return {
    months: sign * (years * 12 + months),
    seconds: sign * (days * DAY + hours * 3600 + minutes * 60 + seconds),
  };
};

/** Datatypes 1.0, 3.2.6.2: months differ in length, so the order must be the same from each of these. */
const REFERENCE_MONTHS = [
  [1696, 8],
  [1697, 1],
  [1903, 2],
  [1903, 6],
];

const compareDurations = (a: string, b: string): Order => {
  const [first, second] = [parseDuration(a), parseDuration(b)];
  const signs = REFERENCE_MONTHS.map(([year, month]) => {
    const [endOfFirst, endOfSecond] = [first, second].map(
      ({ months, seconds }) => startOfDay(year, month + months, 1) + seconds,
    );
    return Math.sign(endOfFirst - endOfSecond);
  });
  return signs.every((sign) => sign === signs[0]) ? signs[0] : undefined;
};

const compareFloats = (a: string, b: string, round: (value: number) => number): Order => {
  const [first, second] = [a, b].map((text) => round(parseNumericValue(text)));
  if (first === second) return 0;
  return first < second ? -1 : first > second ? 1 : undefined;
};

const isTrue = (text: string): boolean => text === "true" || text === "1";

/** The order of two normalised, valid values of a primitive type (Datatypes 1.0, 3.2). */
export const compareValues = (a: string, b: string, primitive: string): Order => {
  if (a === b) return 0;
  switch (primitive) {
    case "xs:decimal":
      return compareDecimals(a, b);
    case "xs:boolean":
      return isTrue(a) === isTrue(b) ? 0 : undefined;
    case "xs:float":
      return compareFloats(a, b, Math.fround);
    case "xs:double":
      return compareFloats(a, b, Number);
    case "xs:duration":
      return compareDurations(a, b);
    case "xs:hexBinary":
      return a.toUpperCase() === b.toUpperCase() ? 0 : undefined;
    case "xs:base64Binary":
      return a.replace(/ /g, "") === b.replace(/ /g, "") ? 0 : undefined;
    case "xs:QName":
    case "xs:NOTATION":
      // The prefixes are not resolved: two of them can stand for one namespace
      return a.replace(/^.*:/, "") === b.replace(/^.*:/, "") ? 0 : undefined;
    default: {
      const toDateTime = TO_DATE_TIME.get(primitive);
      return toDateTime && compareDateTimes(toDateTime(a), toDateTime(b));
    }
  }
};
