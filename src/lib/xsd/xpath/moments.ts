import { DAY, TO_DATE_TIME, momentOf, startOfDay } from "@lib/xsd/utils/compareValues.js";
import { fail } from "@lib/xsd/xpath/item.js";

/** The Gregorian calendar repeats after this many seconds, which are 400 years. */
const CYCLE = 146097 * DAY;

/** How far the time zone of a date or time is ahead of UTC, in seconds; undefined when it has none. */
export const zoneOf = (text: string): number | undefined => {
  if (text.endsWith("Z")) return 0;
  const [, sign, hours, minutes] = /([+-])(\d\d):(\d\d)$/.exec(text) ?? [];
  return sign ? Number(`${sign}1`) * (Number(hours) * 3600 + Number(minutes) * 60) : undefined;
};

const twoDigits = (value: number): string => String(value).padStart(2, "0");

const zoneText = (zone: number | undefined): string => {
  if (zone === undefined) return "";
  if (zone === 0) return "Z";
  const minutes = Math.abs(zone) / 60;
  return `${zone < 0 ? "-" : "+"}${twoDigits(Math.floor(minutes / 60))}:${twoDigits(minutes % 60)}`;
};

/** The value with the implicit time zone when it has none. */
export const withZone = (text: string, implicitZone: number): string =>
  zoneOf(text) === undefined ? text + zoneText(implicitZone) : text;

/** Apart from the whole seconds, because one number for both would round it. */
const fractionOf = (text: string): string => /\.\d+/.exec(text)?.[0].replace(/\.?0+$/, "") ?? "";

/** The whole seconds from a fixed moment to a value, in UTC. */
const wholeSeconds = (text: string, primitive: string): number =>
  momentOf(text.replace(/\.\d+/, ""), primitive, "1.1")!.seconds;

/** The same on the clock of the value itself. */
const localSeconds = (text: string, primitive: string): number =>
  wholeSeconds(text, primitive) + (zoneOf(text) ?? 0);

/** From `b` to `a`. */
export const secondsBetween = (a: string, b: string, primitive: string): number =>
  wholeSeconds(a, primitive) -
  wholeSeconds(b, primitive) +
  (Number(fractionOf(a)) - Number(fractionOf(b)));

/** To microseconds: more digits than that are noise of the calculation. */
const roundSeconds = (seconds: number): number => {
  const whole = Math.floor(seconds);
  return whole + Math.round((seconds - whole) * 1e6) / 1e6;
};

interface DateParts {
  year: string;
  month: string;
  day: string;
  hours: string;
  minutes: string;
  seconds: string;
}

/** Beyond this a number of seconds or months is not exact. */
const checkSize = (value: number): void => {
  if (!(Math.abs(value) <= Number.MAX_SAFE_INTEGER)) fail("A date or duration is too large");
};

const partsAt = (local: number, fraction = ""): DateParts => {
  checkSize(local);
  const cycles = Math.floor(local / CYCLE);
  const date = new Date((local - cycles * CYCLE) * 1000);
  // The year 0 of `startOfDay` is the year 2000 of Date
  const year = date.getUTCFullYear() - 2000 + cycles * 400;
  const [, month, day, hours, minutes, seconds] = date.toISOString().split(/[-T:.]/);
  return {
    year: `${year < 0 ? "-" : ""}${String(Math.abs(year)).padStart(4, "0")}`,
    ...{ month, day, hours, minutes },
    seconds: seconds + fraction,
  };
};

/** The parts of a date or time. Those that its type does not have are from the moment where it starts. */
export const partsOf = (text: string, primitive: string): DateParts =>
  partsAt(localSeconds(text, primitive), fractionOf(text));

const dateText = ({ year, month, day }: DateParts): string => `${year}-${month}-${day}`;
const timeText = ({ hours, minutes, seconds }: DateParts): string =>
  `${hours}:${minutes}:${seconds}`;

const FORMATS: Record<string, (parts: DateParts) => string> = {
  "xs:dateTime": (parts) => `${dateText(parts)}T${timeText(parts)}`,
  "xs:date": dateText,
  "xs:time": timeText,
  "xs:gYearMonth": ({ year, month }) => `${year}-${month}`,
  "xs:gYear": ({ year }) => year,
  "xs:gMonthDay": ({ month, day }) => `--${month}-${day}`,
  "xs:gMonth": ({ month }) => `--${month}`,
  "xs:gDay": ({ day }) => `---${day}`,
};

export const isDateOrTime = (primitive: string): boolean => TO_DATE_TIME.has(primitive);

/** The canonical text of a date or time, in another type when `to` is one: a dateTime has a date, a year and so on. */
export const convertMoment = (text: string, primitive: string, to = primitive): string =>
  FORMATS[to](partsOf(text, primitive)) + zoneText(zoneOf(text));

interface Duration {
  months: number;
  seconds: number;
}

/** The last day of the month when that is shorter (Functions and Operators, 10.8). */
const addMonths = (local: number, months: number): number => {
  const { year, month, day } = partsAt(local);
  const [fullYear, target] = [Number(year), Number(month) - 1 + months];
  const start = startOfDay(fullYear, target, 1);
  const days = (startOfDay(fullYear, target + 1, 1) - start) / DAY;
  const time = local - Math.floor(local / DAY) * DAY;
  return start + (Math.min(Number(day), days) - 1) * DAY + time;
};

export const addToMoment = (
  text: string,
  primitive: string,
  { months, seconds }: Duration,
): string => {
  const added = roundSeconds(Number(fractionOf(text)) + seconds);
  const whole = Math.floor(added);
  const moved = addMonths(localSeconds(text, primitive), months) + whole;
  const fraction = fractionOf((added - whole).toFixed(6));
  return FORMATS[primitive](partsAt(moved, fraction)) + zoneText(zoneOf(text));
};

/** Nothing for a part that is zero. */
const durationPart = (value: number, unit: string): string => (value === 0 ? "" : value + unit);

export const durationText = ({ months, seconds }: Duration, type: string): string => {
  const [allMonths, allSeconds] = [Math.abs(months), roundSeconds(Math.abs(seconds))];
  [allMonths, allSeconds].forEach(checkSize);
  const date =
    durationPart(Math.floor(allMonths / 12), "Y") +
    durationPart(allMonths % 12, "M") +
    durationPart(Math.floor(allSeconds / DAY), "D");
  const time =
    durationPart(Math.floor((allSeconds % DAY) / 3600), "H") +
    durationPart(Math.floor((allSeconds % 3600) / 60), "M") +
    durationPart(roundSeconds(allSeconds % 60), "S");
  if (!date && !time) return type === "xs:yearMonthDuration" ? "P0M" : "PT0S";
  return `${months < 0 || seconds < 0 ? "-" : ""}P${date}${time && `T${time}`}`;
};
