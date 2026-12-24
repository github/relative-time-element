import DurationFormat from './duration-format-ponyfill.js'
import type {DurationFormatOptions} from './duration-format-ponyfill.js'
import {createCache, dateTimeFormat} from './intl-cache.js'
const durationRe = /^[-+]?P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/

// `DurationFormat` normalizes its options on construction, so reuse one instance
// per (locale, options) combination rather than rebuilding it on every format.
const durationFormats = createCache<DurationFormat>()

// The option fields `DurationFormat` recognizes, in a fixed order. The cache key
// is built by reading only these fields so it is a faithful, semantic key: it
// ignores unrelated properties and never invokes caller-defined `toJSON`
// (unlike `JSON.stringify`), which would otherwise mis-key formatters or throw
// on circular structures for this public API.
const durationFormatOptionFields = [
  'style',
  'years',
  'yearsDisplay',
  'months',
  'monthsDisplay',
  'weeks',
  'weeksDisplay',
  'days',
  'daysDisplay',
  'hours',
  'hoursDisplay',
  'minutes',
  'minutesDisplay',
  'seconds',
  'secondsDisplay',
  'milliseconds',
  'millisecondsDisplay',
] as const

function durationFormatKey(locale: string, opts: DurationFormatOptions): string {
  let key = locale
  for (const field of durationFormatOptionFields) {
    key += `\u0000${opts[field] ?? ''}`
  }
  return key
}
export const unitNames = ['year', 'month', 'week', 'day', 'hour', 'minute', 'second', 'millisecond'] as const
export type Unit = (typeof unitNames)[number]

export const isDuration = (str: string) => durationRe.test(str)
type Sign = -1 | 0 | 1

// https://tc39.es/proposal-temporal/docs/duration.html
export class Duration {
  readonly sign: Sign
  readonly blank: boolean

  constructor(
    public readonly years = 0,
    public readonly months = 0,
    public readonly weeks = 0,
    public readonly days = 0,
    public readonly hours = 0,
    public readonly minutes = 0,
    public readonly seconds = 0,
    public readonly milliseconds = 0,
  ) {
    // Account for -0
    this.years ||= 0
    this.sign ||= Math.sign(this.years) as Sign
    this.months ||= 0
    this.sign ||= Math.sign(this.months) as Sign
    this.weeks ||= 0
    this.sign ||= Math.sign(this.weeks) as Sign
    this.days ||= 0
    this.sign ||= Math.sign(this.days) as Sign
    this.hours ||= 0
    this.sign ||= Math.sign(this.hours) as Sign
    this.minutes ||= 0
    this.sign ||= Math.sign(this.minutes) as Sign
    this.seconds ||= 0
    this.sign ||= Math.sign(this.seconds) as Sign
    this.milliseconds ||= 0
    this.sign ||= Math.sign(this.milliseconds) as Sign
    this.blank = this.sign === 0
  }

  abs() {
    return new Duration(
      Math.abs(this.years),
      Math.abs(this.months),
      Math.abs(this.weeks),
      Math.abs(this.days),
      Math.abs(this.hours),
      Math.abs(this.minutes),
      Math.abs(this.seconds),
      Math.abs(this.milliseconds),
    )
  }

  static from(durationLike: unknown): Duration {
    if (typeof durationLike === 'string') {
      const str = String(durationLike).trim()
      const factor = str.startsWith('-') ? -1 : 1
      const parsed = str
        .match(durationRe)
        ?.slice(1)
        .map(x => (Number(x) || 0) * factor)
      if (!parsed) return new Duration()
      return new Duration(...parsed)
    } else if (typeof durationLike === 'object') {
      const {years, months, weeks, days, hours, minutes, seconds, milliseconds} = durationLike as Record<string, number>
      return new Duration(years, months, weeks, days, hours, minutes, seconds, milliseconds)
    }
    throw new RangeError('invalid duration')
  }

  static compare(one: unknown, two: unknown): -1 | 0 | 1 {
    const now = Date.now()
    const oneApplied = Math.abs(applyDuration(now, Duration.from(one)).getTime() - now)
    const twoApplied = Math.abs(applyDuration(now, Duration.from(two)).getTime() - now)
    return oneApplied > twoApplied ? -1 : oneApplied < twoApplied ? 1 : 0
  }

  toLocaleString(locale: string, opts: DurationFormatOptions) {
    const key = durationFormatKey(locale, opts)
    let format = durationFormats.get(key)
    if (!format) durationFormats.set(key, (format = new DurationFormat(locale, opts)))
    return format.format(this)
  }
}

export function applyDuration(date: Date | number, duration: Duration): Date {
  const r = new Date(date)
  if (duration.sign < 0) {
    r.setUTCSeconds(r.getUTCSeconds() + duration.seconds)
    r.setUTCMinutes(r.getUTCMinutes() + duration.minutes)
    r.setUTCHours(r.getUTCHours() + duration.hours)
    r.setUTCDate(r.getUTCDate() + duration.weeks * 7 + duration.days)
    r.setUTCMonth(r.getUTCMonth() + duration.months)
    r.setUTCFullYear(r.getUTCFullYear() + duration.years)
  } else {
    r.setUTCFullYear(r.getUTCFullYear() + duration.years)
    r.setUTCMonth(r.getUTCMonth() + duration.months)
    r.setUTCDate(r.getUTCDate() + duration.weeks * 7 + duration.days)
    r.setUTCHours(r.getUTCHours() + duration.hours)
    r.setUTCMinutes(r.getUTCMinutes() + duration.minutes)
    r.setUTCSeconds(r.getUTCSeconds() + duration.seconds)
  }
  return r
}

export function elapsedTime(date: Date, precision: Unit = 'second', now = Date.now()): Duration {
  const delta = date.getTime() - now
  if (delta === 0) return new Duration()
  const sign = Math.sign(delta)
  // Months below are approximated as 30 days, so a year is 360 days long. Over many years that drift adds up to
  // whole extra years, so count the whole calendar years first and only approximate what is left over.
  const earlier = new Date(sign < 0 ? date : now)
  const later = new Date(sign < 0 ? now : date)
  let calendarYears = later.getUTCFullYear() - earlier.getUTCFullYear()
  while (calendarYears > 0 && applyDuration(earlier, new Duration(calendarYears)) > later) calendarYears -= 1
  const ms =
    calendarYears > 0
      ? later.getTime() - applyDuration(earlier, new Duration(calendarYears)).getTime()
      : Math.abs(delta)
  const sec = Math.floor(ms / 1000)
  const min = Math.floor(sec / 60)
  const hr = Math.floor(min / 60)
  const day = Math.floor(hr / 24)
  // What is left after the whole calendar years is shorter than a year, so it must not turn into another year when
  // it is split into 30 day months (a leftover of 360 to 365 days would otherwise count as one more year).
  const extraYears = calendarYears > 0 ? 0 : Math.floor(Math.floor(day / 30) / 12)
  let month = Math.floor(day / 30) - extraYears * 12
  let monthDays = (month + extraYears * 12) * 30
  if (month > 11) {
    // Only a leftover of 360 days or more gets here. Counting its days past the 11th month of 30 days would put
    // the result after the next anniversary, and rounding it would add a year. Count calendar months instead.
    const start = applyDuration(earlier, new Duration(calendarYears))
    month = 11
    monthDays = (applyDuration(start, new Duration(0, month)).getTime() - start.getTime()) / 86400000
  }
  const year = Math.max(calendarYears, 0) + extraYears
  const i = unitNames.indexOf(precision)
  return new Duration(
    i >= 0 ? year * sign : 0,
    i >= 1 ? month * sign : 0,
    0,
    i >= 3 ? (day - monthDays) * sign : 0,
    i >= 4 ? (hr - day * 24) * sign : 0,
    i >= 5 ? (min - hr * 60) * sign : 0,
    i >= 6 ? (sec - min * 60) * sign : 0,
    i >= 7 ? (ms - sec * 1000) * sign : 0,
  )
}

const msPerDay = 24 * 60 * 60 * 1000

// Wall-clock time of `date` in `timeZone` (or the local zone), read as if it were UTC
function wallClockTime(date: Date, timeZone?: string): number {
  if (!timeZone) return Number(date) - date.getTimezoneOffset() * 60 * 1000
  const parts = dateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    era: 'short',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(date)
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(part => part.type === type)?.value)
  // Era years count 1 BC, 2 BC, ... back from 1 AD, without a year zero
  const year = parts.find(part => part.type === 'era')?.value === 'BC' ? 1 - get('year') : get('year')
  // Not Date.UTC, which reads years 0-99 as 1900-1999
  const wallClock = new Date(0)
  wallClock.setUTCFullYear(year, get('month') - 1, get('day'))
  wallClock.setUTCHours(get('hour'), get('minute'), get('second'), date.getMilliseconds())
  return Number(wallClock)
}

function calendarDaysBetween(a: Date, b: Date, timeZone?: string): number {
  return Math.abs(Math.floor(wallClockTime(b, timeZone) / msPerDay) - Math.floor(wallClockTime(a, timeZone) / msPerDay))
}

function utcOffset(time: number, timeZone?: string): number {
  return wallClockTime(new Date(time), timeZone) - time
}

// Real time until the calendar date changes in either direction, following offset changes such as DST
export function msUntilNextDay(now: Date | number, timeZone?: string): number {
  const start = Number(now)
  let offset = utcOffset(start, timeZone)
  const today = Math.floor((start + offset) / msPerDay)
  const nextDay = (today + 1) * msPerDay
  let time = start
  for (let i = 0; i < 3; i++) {
    const midnight = nextDay - offset
    if (utcOffset(midnight, timeZone) === offset) return midnight - start
    // The offset changes before midnight: find when, as the jump itself may change the date
    let changed = midnight
    while (changed - time > 1) {
      const mid = Math.floor((time + changed) / 2)
      if (utcOffset(mid, timeZone) === offset) time = mid
      else changed = mid
    }
    time = changed
    offset = utcOffset(time, timeZone)
    if (Math.floor((time + offset) / msPerDay) !== today) return time - start
  }
  return time - start
}

export interface RoundingOpts {
  relativeTo: Date | number
  // Exact date, as durations from elapsedTime are truncated to their precision
  date: Date | number
  timeZone?: string
}

export function roundToSingleUnit(
  duration: Duration,
  {relativeTo = Date.now(), date, timeZone}: Partial<RoundingOpts> = {},
): Duration {
  relativeTo = new Date(relativeTo)
  if (duration.blank) return duration
  const sign = duration.sign
  let years = Math.abs(duration.years)
  let months = Math.abs(duration.months)
  let weeks = Math.abs(duration.weeks)
  let days = Math.abs(duration.days)
  let hours = Math.abs(duration.hours)
  let minutes = Math.abs(duration.minutes)
  let seconds = Math.abs(duration.seconds)
  let milliseconds = Math.abs(duration.milliseconds)

  if (milliseconds >= 900) seconds += Math.round(milliseconds / 1000)
  if (seconds || minutes || hours || days || weeks || months || years) {
    milliseconds = 0
  }

  if (seconds >= 55) minutes += Math.round(seconds / 60)
  if (minutes || hours || days || weeks || months || years) seconds = 0

  if (minutes >= 55) hours += Math.round(minutes / 60)
  if (hours || days || weeks || months || years) minutes = 0

  if ((days || hours >= 21) && !weeks && !months && !years) {
    // "yesterday" is a calendar day, not 24 hours, and a 23 hour DST day can span two dates
    const calendarDays = calendarDaysBetween(
      relativeTo,
      date === undefined ? applyDuration(relativeTo, duration) : new Date(date),
      timeZone,
    )
    if (calendarDays) {
      days = calendarDays
    } else if (days) {
      // Same calendar day, possible on a 25 hour DST day
      hours += days * 24
      days = 0
    } else {
      days += Math.round(hours / 24)
    }
  } else if (days && hours >= 12) {
    days += Math.round(hours / 24)
  } else if (!days && hours >= 21) {
    days += Math.round(hours / 24)
  }
  if (days || weeks || months || years) hours = 0

  // Resolve calendar dates
  const currentYear = relativeTo.getFullYear()
  const currentMonth = relativeTo.getMonth()
  const currentDate = relativeTo.getDate()
  if (days >= 27 || years + months + days) {
    const newMonthDate = new Date(relativeTo)
    newMonthDate.setDate(1)
    newMonthDate.setMonth(currentMonth + months * sign + 1)
    newMonthDate.setDate(0)
    const monthDateCorrection = Math.max(0, currentDate - newMonthDate.getDate())

    const newDate = new Date(relativeTo)
    newDate.setFullYear(currentYear + years * sign)
    newDate.setDate(currentDate - monthDateCorrection)
    newDate.setMonth(currentMonth + months * sign)
    newDate.setDate(currentDate - monthDateCorrection + days * sign)
    const yearDiff = newDate.getFullYear() - relativeTo.getFullYear()
    const monthDiff = newDate.getMonth() - relativeTo.getMonth()
    const daysDiff = Math.abs(Math.round((Number(newDate) - Number(relativeTo)) / 86400000)) + monthDateCorrection
    const monthsDiff = Math.abs(yearDiff * 12 + monthDiff)
    if (daysDiff < 27) {
      if (days >= 6) {
        weeks += Math.round(days / 7)
        days = 0
      } else {
        days = daysDiff
      }
      months = years = 0
    } else if (monthsDiff <= 11) {
      months = monthsDiff
      years = 0
    } else {
      months = 0
      years = yearDiff * sign
    }
    if (months || years) days = 0
  }
  if (years) months = 0

  if (weeks >= 4) months += Math.round(weeks / 4)
  if (months || years) weeks = 0
  if (days && weeks && !months && !years) {
    weeks += Math.round(days / 7)
    days = 0
  }

  return new Duration(
    years * sign,
    months * sign,
    weeks * sign,
    days * sign,
    hours * sign,
    minutes * sign,
    seconds * sign,
    milliseconds * sign,
  )
}

export function getRelativeTimeUnit(
  duration: Duration,
  opts?: Partial<RoundingOpts>,
): [number, Intl.RelativeTimeFormatUnit] {
  return getSingleUnit(roundToSingleUnit(duration, opts))
}

// Unit of a duration already rounded by roundToSingleUnit, which is not idempotent
export function getSingleUnit(rounded: Duration): [number, Intl.RelativeTimeFormatUnit] {
  if (rounded.blank) return [0, 'second']
  for (const unit of unitNames) {
    if (unit === 'millisecond') continue
    const val = rounded[`${unit}s` as keyof Duration] as number
    if (val) return [val, unit]
  }
  return [0, 'second']
}
