import {assert} from '@open-wc/testing'
import {
  applyDuration,
  Duration,
  elapsedTime,
  getRelativeTimeUnit,
  msUntilNextDay,
  roundToSingleUnit,
} from '../src/duration.ts'
import type {Unit} from '../src/duration.ts'
import type {DurationFormatOptions} from '../src/duration-format-ponyfill.ts'
import {Temporal} from '@js-temporal/polyfill'

suite('duration', function () {
  suite('Duration class', () => {
    const tests = new Set([
      {input: 'P4Y', years: 4},
      {input: '-P4Y', years: -4},
      {input: '-P3MT5M', months: -3, minutes: -5},
      {
        input: 'P1Y2M3DT4H5M6S',
        years: 1,
        months: 2,
        days: 3,
        hours: 4,
        minutes: 5,
        seconds: 6,
      },
      {input: 'P5W', weeks: 5},
      {input: '-P5W', weeks: -5},
    ])

    const extractValues = x => ({
      years: x.years || 0,
      months: x.months || 0,
      weeks: x.weeks || 0,
      days: x.days || 0,
      hours: x.hours || 0,
      minutes: x.minutes || 0,
      seconds: x.seconds || 0,
    })
    for (const {input, ...expected} of tests) {
      test(`${input} -> from(${JSON.stringify(expected)})`, () => {
        assert.deepEqual(extractValues(Temporal.Duration.from(input)), extractValues(expected))
        assert.deepEqual(extractValues(Duration.from(input)), extractValues(expected))
      })
    }
    for (const {input} of tests) {
      test(`${input} -> abs()`, () => {
        const temporalAbs = extractValues(Temporal.Duration.from(input).abs())
        const abs = extractValues(Duration.from(input).abs())
        assert.deepEqual(temporalAbs, abs)
      })
    }

    test('has `sign` property representing the sign of the duration', () => {
      assert.propertyVal(new Duration(-1), 'sign', -1)
      assert.propertyVal(new Duration(1), 'sign', 1)
      assert.propertyVal(new Duration(), 'sign', 0)
    })

    test('has `blank` property which is true when the duration is 0', () => {
      assert.propertyVal(Duration.from('PT0S'), 'blank', true)
      assert.propertyVal(Duration.from('PT1S'), 'blank', false)
    })

    suite('compare', () => {
      const compareTests = new Set([
        ['P1Y', 'P6M', -1],
        ['P1Y', 'P18M', 1],
        ['P2Y', 'P18M', -1],
        ['PT60S', 'PT60S', 0],
        ['PT1M', 'PT60S', 0],
        ['PT1M', 'PT61S', 1],
        ['PT1M1S', 'PT60S', -1],
        ['P31D', 'P30D', -1],
        ['-P31D', 'P30D', -1],
        ['P55Y', 'P30D', -1],
        ['-P55Y', 'P30D', -1],
        ['PT1S', 'PT0S', -1],
        ['PT0S', 'PT0S', 0],
      ])

      for (const [one, two, expected] of compareTests) {
        test(`Duraiton.compare("${one}", "${two}") === ${expected}`, () => {
          assert.equal(Duration.compare(one, two), expected)
        })
      }
    })
  })

  suite('applyDuration', function () {
    const tests = new Set([
      {referenceDate: '2022-10-21T16:48:44.104Z', input: 'P5W', expected: '2022-11-25T16:48:44.104Z'},
      {referenceDate: '2022-11-25T16:48:44.104Z', input: '-P5W', expected: '2022-10-21T16:48:44.104Z'},
      {referenceDate: '2022-07-21T16:43:44.104Z', input: 'P3MT5M', expected: '2022-10-21T16:48:44.104Z'},
      {referenceDate: '2022-10-21T16:48:44.104Z', input: '-P3MT5M', expected: '2022-07-21T16:43:44.104Z'},
      {referenceDate: '2022-10-21T16:48:44.104Z', input: 'P4Y', expected: '2026-10-21T16:48:44.104Z'},
      {referenceDate: '2026-10-21T16:48:44.104Z', input: '-P4Y', expected: '2022-10-21T16:48:44.104Z'},
      {referenceDate: '2022-10-21T16:48:44.104Z', input: 'P1Y2M3DT4H5M6S', expected: '2023-12-24T20:53:50.104Z'},
      {referenceDate: '2023-12-24T20:53:50.104Z', input: '-P1Y2M3DT4H5M6S', expected: '2022-10-21T16:48:44.104Z'},
      {referenceDate: '2023-08-15T00:00:00.000Z', input: 'P1Y3M25D', expected: '2024-12-10T00:00:00.000Z'},
      {referenceDate: '2024-12-10T00:00:00.000Z', input: '-P1Y3M25D', expected: '2023-08-15T00:00:00.000Z'},
    ])
    for (const {referenceDate, input, expected} of tests) {
      test(`${referenceDate} -> ${input} -> ${expected}`, () => {
        assert.equal(applyDuration(new Date(referenceDate), Duration.from(input))?.toISOString(), expected)
      })
    }
  })

  suite('elapsedTime', function () {
    const elapsed = new Set([
      {
        now: '2022-01-21T16:48:44.104Z',
        input: '2022-10-21T16:48:44.104Z',
        expected: 'P9M3D',
      },
      {
        now: '2022-01-21T16:48:44.104Z',
        input: '2022-10-21T16:48:45.104Z',
        expected: 'P9M3DT1S',
      },
      {
        now: '2022-01-21T16:48:44.104Z',
        input: '2022-10-21T16:48:45.104Z',
        precision: 'day',
        expected: 'P9M3D',
      },
      {
        now: '2022-10-21T16:44:44.104Z',
        input: '2022-10-21T16:48:44.104Z',
        expected: 'PT4M',
      },
      {
        now: '2022-09-22T16:48:44.104Z',
        input: '2022-10-21T16:48:44.104Z',
        expected: 'P29D',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2022-10-24T14:46:10.000Z',
        expected: 'PT10S',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2022-10-24T14:45:50.000Z',
        expected: '-PT10S',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2022-10-24T14:45:50.000Z',
        precision: 'minute',
        expected: 'PT0M',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2022-10-24T14:47:40.000Z',
        expected: 'PT1M40S',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2022-10-24T14:44:20.000Z',
        expected: '-PT1M40S',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2022-10-24T14:44:20.000Z',
        precision: 'minute',
        expected: '-PT1M',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2022-10-24T15:51:40.000Z',
        expected: 'PT1H5M40S',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2022-10-24T15:51:40.000Z',
        precision: 'minute',
        expected: 'PT1H5M',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2022-10-24T15:52:00.000Z',
        expected: 'PT1H6M',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2022-10-24T17:46:00.000Z',
        expected: 'PT3H',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2022-10-24T10:46:00.000Z',
        expected: '-PT4H',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2022-10-25T18:46:00.000Z',
        expected: 'P1DT4H',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2022-10-23T10:46:00.000Z',
        expected: '-P1DT4H',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2022-10-23T10:46:00.000Z',
        precision: 'day',
        expected: '-P1D',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2021-10-30T14:46:00.000Z',
        expected: '-P11M29D',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2021-10-30T14:46:00.000Z',
        precision: 'month',
        expected: '-P11M',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2021-10-29T14:46:00.000Z',
        expected: '-P1Y',
      },
      {
        now: '2023-03-23T12:03:00.000Z',
        input: '2023-03-21T16:03:00.000Z',
        expected: '-P1DT20H',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2024-10-24T14:46:00.000Z',
        precision: 'year',
        expected: 'P2Y',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2020-10-24T14:46:00.000Z',
        precision: 'year',
        expected: '-P2Y',
      },
      {
        now: '2022-10-24T14:46:00.000Z',
        input: '2024-10-24T14:46:00.000Z',
        precision: 'unknown' as Unit,
        expected: 'PT0S',
      },
    ])
    for (const {input, now, precision = 'millisecond', expected} of elapsed) {
      test(`${input} is ${expected} elapsed from ${now} (precision ${precision})`, () => {
        assert.deepEqual(elapsedTime(new Date(input), precision, new Date(now).getTime()), Duration.from(expected))
      })
    }
  })

  suite('roundToSingleUnit', function () {
    const roundTests = new Set([
      ['PT20S', 'PT20S'],
      ['PT31S', 'PT31S'],
      ['PT55S', 'PT1M'],
      ['PT1H', 'PT1H'],
      ['PT1H14M', 'PT1H'],
      ['PT1H29M', 'PT1H'],
      ['PT1H31M', 'PT1H'],
      ['PT1H55M', 'PT2H'],
      ['PT20H', 'PT20H'],
      ['PT21H', 'P1D'],
      ['P1DT20H', 'P2D', {relativeTo: new Date('2023-07-01T12:00:00')}],
      ['-P1DT20H', '-P2D', {relativeTo: new Date('2023-07-01T12:00:00')}],
      ['P1DT18H', 'P2D', {relativeTo: new Date('2023-07-01T12:00:00')}],
      ['-P1DT18H', '-P2D', {relativeTo: new Date('2023-07-01T12:00:00')}],
      ['-P1DT13H', '-P1D', {relativeTo: new Date('2025-04-30T13:53:00')}],
      ['-P1DT14H', '-P2D', {relativeTo: new Date('2025-04-30T13:53:00')}],
      ['P1DT13H', 'P1D', {relativeTo: new Date('2025-04-30T10:00:00')}],
      ['P1DT13H', 'P2D', {relativeTo: new Date('2025-04-30T13:53:00')}],
      ['-P2DT33M', '-P3D', {relativeTo: new Date('2025-04-30T00:30:00')}],
      ['P2DT33M', 'P3D', {relativeTo: new Date('2025-04-30T23:30:00')}],
      [
        'P1DT13H59M59S',
        'P2D',
        {relativeTo: new Date('2025-04-30T10:00:00.500'), date: new Date('2025-05-02T00:00:00')},
      ],
      ['-P1D', '-P2D', {relativeTo: new Date('2025-04-30T00:30:00'), date: new Date('2025-04-28T01:00:00')}],
      ['-P1D', '-PT24H', {relativeTo: new Date('2025-11-02T23:30:00'), date: new Date('2025-11-02T00:30:00')}],
      ['-P1DT2H', '-P2D', {relativeTo: new Date('2025-04-30T21:30:00Z'), date: new Date('2025-04-29T19:30:00Z')}],
      [
        '-P1DT2H',
        '-P1D',
        {
          relativeTo: new Date('2025-04-30T21:30:00Z'),
          date: new Date('2025-04-29T19:30:00Z'),
          timeZone: 'America/New_York',
        },
      ],
      ['-P1D', '-P2D', {relativeTo: new Date('1970-01-02T21:00:00Z'), date: 0}],
      [
        '-P1D',
        '-P1D',
        {relativeTo: new Date('0100-01-01T12:00:00Z'), date: new Date('0099-12-31T12:00:00Z'), timeZone: 'UTC'},
      ],
      [
        '-P1D',
        '-P1D',
        {relativeTo: new Date('0001-01-01T12:00:00Z'), date: new Date('0000-12-31T12:00:00Z'), timeZone: 'UTC'},
      ],
      [
        '-PT23H',
        '-P2D',
        {
          relativeTo: new Date('2025-03-10T04:00:00Z'),
          date: new Date('2025-03-09T04:59:00Z'),
          timeZone: 'America/New_York',
        },
      ],
      ['P4D', 'P4D', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['-P4D', '-P4D', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['P6D', 'P1W', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['-P6D', '-P1W', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['P2W', 'P2W', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['-P2W', '-P2W', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['P3W3D', 'P3W', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['-P3W3D', '-P3W', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['P3W6D', 'P1M', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['-P3W6D', '-P1M', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['P21D', 'P3W', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['-P21D', '-P3W', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['P24D', 'P3W', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['-P24D', '-P3W', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['P24DT25H', 'P1M', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['-P24DT25H', '-P1M', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['P25D', 'P1M', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['-P25D', '-P1M', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['P11MT23H', 'P1Y', {relativeTo: new Date('2023-12-31T12:00:00')}],
      ['-P11MT23H', '-P1Y', {relativeTo: new Date('2023-01-01T12:00:00')}],
      ['P1M1D', 'P1M', {relativeTo: new Date('2023-07-02T00:00:00')}],
      ['-P1M1D', '-P1M', {relativeTo: new Date('2023-07-02T00:00:00')}],
      ['P1M1D', 'P2M', {relativeTo: new Date('2023-07-31T00:00:00')}],
      ['-P1M1D', '-P2M', {relativeTo: new Date('2023-07-01T00:00:00')}],
      ['P1D', 'P1D', {relativeTo: new Date('2022-01-01T00:00:00Z')}],
      ['-P1D', '-P1D', {relativeTo: new Date('2022-01-01T00:00:00Z')}],
      ['P8M', 'P8M', {relativeTo: new Date('2022-01-01T00:00:00Z')}],
      ['-P8M', '-P8M', {relativeTo: new Date('2022-10-01T00:00:00Z')}],
      ['P9M', 'P9M', {relativeTo: new Date('2022-01-01T00:00:00Z')}],
      ['-P9M', '-P9M', {relativeTo: new Date('2022-11-01T00:00:00Z')}],
      ['P1M', 'P1M', {relativeTo: new Date('2023-12-01T00:00:00Z')}],
      ['-P1M', '-P1M', {relativeTo: new Date('2023-01-01T00:00:00Z')}],
      ['P1M15D', 'P1M', {relativeTo: new Date('2023-12-01T00:00:00Z')}],
      ['-P1M15D', '-P2M', {relativeTo: new Date('2023-01-01T00:00:00Z')}],
      ['P1M15D', 'P2M', {relativeTo: new Date('2023-01-18T00:00:00Z')}],
      ['-P1M15D', '-P2M', {relativeTo: new Date('2023-01-01T00:00:00Z')}],
      ['P1M15D', 'P2M', {relativeTo: new Date('2023-01-18T00:00:00Z')}],
      ['-P18M', '-P2Y', {relativeTo: new Date('2023-01-01T00:00:00Z')}],
      ['P18M', 'P2Y', {relativeTo: new Date('2023-12-01T00:00:00Z')}],
      ['-P18M', '-P1Y', {relativeTo: new Date('2023-07-01T00:00:00Z')}],
      ['P18M', 'P2Y', {relativeTo: new Date('2023-07-01T00:00:00Z')}],
      ['-P18M', '-P1Y', {relativeTo: new Date('2023-08-01T00:00:00Z')}],
      ['P18M', 'P1Y', {relativeTo: new Date('2023-03-01T00:00:00Z')}],
      [
        '-P9M20DT25H',
        '-P10M',
        {
          relativeTo: new Date('2023-11-12T00:00:00Z'),
        },
      ],
      ['P9M20DT25H', 'P10M', {relativeTo: new Date('2023-01-12T00:00:00Z')}],
      ['P11M', 'P11M', {relativeTo: new Date('2022-11-01T00:00:00Z')}],
      ['-P11M', '-P11M', {relativeTo: new Date('2022-11-01T00:00:00Z')}],
      ['-P11M15D', '-P1Y', {relativeTo: new Date('2024-01-06T00:00:00')}],
      ['P1Y4D', 'P1Y', {relativeTo: new Date('2022-11-01T00:00:00Z')}],
      ['P1Y5M13D', 'P1Y', {relativeTo: new Date('2023-01-01T00:00:00Z')}],
      ['P1Y5M15D', 'P1Y', {relativeTo: new Date('2023-01-01T00:00:00Z')}],
      ['P1Y5M20D', 'P1Y', {relativeTo: new Date('2023-01-01T00:00:00Z')}],
      ['P1Y10M', 'P2Y', {relativeTo: new Date('2022-11-01T00:00:00Z')}],
      ['-P1Y10M', '-P1Y', {relativeTo: new Date('2022-11-01T00:00:00Z')}],
      ['P1Y10M', 'P1Y', {relativeTo: new Date('2022-01-01T00:00:00Z')}],
      ['-P1Y10M', '-P1Y', {relativeTo: new Date('2022-12-01T00:00:00Z')}],
      [
        '-P1Y5M20D',
        '-P2Y',
        {
          relativeTo: new Date('2022-01-01T00:00:00Z'),
        },
      ],
      ['-P27D', '-P27D', {relativeTo: new Date('2023-02-28T00:00:00Z')}],
      ['-P27D', '-P1M', {relativeTo: new Date('2023-02-27T00:00:00Z')}],
      ['P1Y2M1D', 'P2Y', {relativeTo: new Date('2022-12-31T12:00:00.000Z')}],
      ['-P1Y8D', '-P1Y', {relativeTo: new Date('2024-01-11T12:00:00.000Z')}],
      ['-P1Y7DT19H43M19S', '-P1Y', {relativeTo: new Date('2024-01-11T12:00:00.000Z')}],
      ['-P1Y11D', '-P2Y', {relativeTo: new Date('2024-01-11T12:00:00.000Z')}],
    ])
    for (const [input, expected, opts] of roundTests) {
      test(`roundToSingleUnit(${input}) === ${expected}`, () => {
        assert.deepEqual(
          roundToSingleUnit(Duration.from(input), opts || {relativeTo: new Date('2023-07-01T00:00:00')}),
          Duration.from(expected),
        )
      })
      if (opts?.relativeTo) continue
      test(`roundToSingleUnit(-${input}) === -${expected}`, () => {
        assert.deepEqual(
          roundToSingleUnit(Duration.from(`-${input}`), opts || {relativeTo: new Date('2023-07-01T00:00:00')}),
          Duration.from(`-${expected}`),
        )
      })
    }
  })

  suite('msUntilNextDay', function () {
    test('counts to local midnight', () => {
      assert.equal(msUntilNextDay(new Date('2025-04-30T23:30:00')), 30 * 60 * 1000)
    })

    test('counts to midnight in the given time zone', () => {
      assert.equal(msUntilNextDay(new Date('2025-05-01T03:30:00Z'), 'America/New_York'), 30 * 60 * 1000)
    })

    test('follows a DST jump before midnight', () => {
      assert.equal(msUntilNextDay(new Date('2025-03-30T00:30:00Z'), 'America/Nuuk'), 30 * 60 * 1000)
    })

    test('follows a clock rollback to the previous date', () => {
      assert.equal(msUntilNextDay(new Date('2010-03-04T14:30:00Z'), 'Antarctica/Casey'), 30 * 60 * 1000)
    })

    test('follows a fall back within the same date', () => {
      assert.equal(msUntilNextDay(new Date('2025-11-02T05:30:00Z'), 'America/New_York'), 23.5 * 60 * 60 * 1000)
    })
  })

  suite('getRelativeTimeUnit', function () {
    const relativeTests = new Set([
      ['PT20S', [20, 'second']],
      ['PT31S', [31, 'second']],
      ['PT55S', [1, 'minute']],
      ['PT1H', [1, 'hour']],
      ['PT1H14M', [1, 'hour']],
      ['PT1H29M', [1, 'hour']],
      ['PT1H31M', [1, 'hour']],
      ['PT1H55M', [2, 'hour']],
      ['PT20H', [20, 'hour']],
      ['PT21H', [1, 'day'], {relativeTo: '2023-01-15T00:00:00Z'}],
      ['-PT21H', [-1, 'day'], {relativeTo: '2023-01-15T00:00:00Z'}],
      ['P4D', [4, 'day'], {relativeTo: '2023-01-15T00:00:00Z'}],
      ['-P4D', [-4, 'day'], {relativeTo: '2023-01-15T00:00:00Z'}],
      ['P6D', [1, 'week'], {relativeTo: '2023-01-15T00:00:00Z'}],
      ['-P6D', [-1, 'week'], {relativeTo: '2023-01-15T00:00:00Z'}],
      ['P2W', [2, 'week'], {relativeTo: '2023-01-15T00:00:00Z'}],
      ['-P2W', [-2, 'week'], {relativeTo: '2023-01-15T00:00:00Z'}],
      ['P3W3D', [3, 'week'], {relativeTo: '2023-01-15T00:00:00Z'}],
      ['-P3W3D', [-3, 'week'], {relativeTo: '2023-01-15T00:00:00Z'}],
      ['P3W6D', [1, 'month'], {relativeTo: '2023-01-15T00:00:00Z'}],
      ['-P3W6D', [-1, 'month'], {relativeTo: '2023-01-15T00:00:00Z'}],
      ['P21D', [3, 'week'], {relativeTo: '2023-01-01T00:00:00Z'}],
      ['-P21D', [-3, 'week'], {relativeTo: '2023-01-01T00:00:00Z'}],
      ['P24D', [3, 'week'], {relativeTo: '2023-01-01T00:00:00Z'}],
      ['-P24D', [-3, 'week'], {relativeTo: '2023-01-01T00:00:00Z'}],
      ['P24DT25H', [1, 'month'], {relativeTo: '2023-01-15T00:00:00Z'}],
      ['P25D', [1, 'month'], {relativeTo: '2023-01-15T00:00:00Z'}],
      ['-P35D', [-1, 'month'], {relativeTo: '2023-02-07T22:22:57Z'}],
      ['-P45D', [-1, 'month'], {relativeTo: '2023-02-17T22:22:57Z'}],
      ['-P55D', [-1, 'month'], {relativeTo: '2023-02-27T22:22:57Z'}],
      ['-P65D', [-3, 'month'], {relativeTo: '2023-02-28T22:22:57Z'}],
      ['-P75D', [-3, 'month'], {relativeTo: '2023-03-09T22:22:57Z'}],
      ['P1M', [1, 'month'], {relativeTo: '2024-05-31T00:00:00Z'}],
      ['-P1M', [-1, 'month'], {relativeTo: '2024-05-31T00:00:00Z'}],
      ['-P3M', [-3, 'month'], {relativeTo: '2023-05-30T00:00:00Z'}],
      [
        'P8M',
        [8, 'month'],
        {
          relativeTo: new Date('2022-01-01T00:00:00Z'),
        },
      ],
      [
        '-P8M',
        [-8, 'month'],
        {
          relativeTo: new Date('2022-12-01T00:00:00Z'),
        },
      ],
      [
        'P9M',
        [9, 'month'],
        {
          relativeTo: new Date('2022-01-01T00:00:00Z'),
        },
      ],
      [
        '-P9M',
        [-9, 'month'],
        {
          relativeTo: new Date('2022-12-01T00:00:00Z'),
        },
      ],
      ['P1M1D', [1, 'month'], {relativeTo: new Date('2022-12-01T00:00:00Z')}],
      ['P1M1D', [2, 'month'], {relativeTo: new Date('2023-01-31T00:00:00Z')}],
      ['P1M30D', [2, 'month'], {relativeTo: new Date('2023-01-31T00:00:00Z')}],
      [
        'P9M20DT25H',
        [9, 'month'],
        {
          relativeTo: new Date('2022-01-01T00:00:00Z'),
        },
      ],
      [
        '-P9M20DT25H',
        [-10, 'month'],
        {
          relativeTo: new Date('2022-12-01T00:00:00Z'),
        },
      ],
      [
        'P9M24DT25H',
        [9, 'month'],
        {
          relativeTo: new Date('2022-01-01T00:00:00Z'),
        },
      ],
      [
        '-P9M24DT25H',
        [-10, 'month'],
        {
          relativeTo: new Date('2022-12-01T00:00:00Z'),
        },
      ],
      ['P11M', [11, 'month']],
      ['P1Y4D', [1, 'year']],
      [
        'P1Y5M13D',
        [1, 'year'],
        {
          relativeTo: new Date('2022-01-01T00:00:00Z'),
        },
      ],
      [
        '-P1Y5M13D',
        [-1, 'year'],
        {
          relativeTo: new Date('2022-12-01T00:00:00Z'),
        },
      ],
      [
        'P1Y5M15D',
        [1, 'year'],
        {
          relativeTo: new Date('2022-01-01T00:00:00Z'),
        },
      ],
      [
        '-P1Y5M15D',
        [-1, 'year'],
        {
          relativeTo: new Date('2022-12-01T00:00:00Z'),
        },
      ],
      [
        'P1Y5M20D',
        [2, 'year'],
        {
          relativeTo: new Date('2022-12-01T00:00:00Z'),
        },
      ],
      [
        '-P1Y5M20D',
        [-2, 'year'],
        {
          relativeTo: new Date('2022-01-01T00:00:00Z'),
        },
      ],
      ['P1Y10M', [2, 'year'], {relativeTo: new Date('2022-12-01T00:00:00Z')}],
      [
        '-P1Y10M',
        [-2, 'year'],
        {
          relativeTo: new Date('2022-10-01T00:00:00Z'),
        },
      ],
    ])
    for (const [input, [val, unit], opts] of relativeTests) {
      test(`getRelativeTimeUnit(${input}${opts ? `, ${JSON.stringify(opts)}` : ''}) === [${val}, ${unit}]`, () => {
        assert.deepEqual(
          getRelativeTimeUnit(Duration.from(input), opts || {relativeTo: new Date('2023-07-01T00:00:00')}),
          [val, unit],
        )
      })
      if (opts?.relativeTo) continue
      test(`getRelativeTimeUnit(-${input}${opts ? `, ${JSON.stringify(opts)}` : ''}) === [-${val}, ${unit}]`, () => {
        assert.deepEqual(
          getRelativeTimeUnit(Duration.from(`-${input}`), opts || {relativeTo: new Date('2023-07-01T00:00:00')}),
          [-val, unit],
        )
      })
    }

    suite('calendar months', () => {
      // A month is a calendar month: a date that is still in the current month must not be
      // reported as "last month" just because it rounded up to four weeks. See issue #406.
      const now = Date.UTC(2026, 10, 28, 19, 29, 58)
      const cases: Array<[number, string, [number, string]]> = [
        [25, '2026-11-03T19:29:58Z', [-3, 'week']],
        [26, '2026-11-02T19:29:58Z', [-3, 'week']],
        [27, '2026-11-01T19:29:58Z', [-27, 'day']],
        [28, '2026-10-31T19:29:58Z', [-1, 'month']],
        [29, '2026-10-30T19:29:58Z', [-1, 'month']],
      ]
      for (const [days, iso, expected] of cases) {
        test(`${days} days before 2026-11-28 is ${expected.join(' ')}`, () => {
          const date = new Date(iso)
          assert.deepEqual(
            getRelativeTimeUnit(elapsedTime(date, 'second', now), {relativeTo: now, date, timeZone: 'UTC'}),
            expected,
          )
        })
      }

      test('keeps a bare duration without a date on the week approximation', () => {
        assert.deepEqual(
          roundToSingleUnit(Duration.from('P25D'), {relativeTo: new Date('2023-07-01T00:00:00')}),
          Duration.from('P1M'),
        )
      })

      test('still reports a month when those four weeks did cross into the previous month', () => {
        assert.deepEqual(
          roundToSingleUnit(Duration.from('-P4W'), {
            relativeTo: new Date('2026-11-28T19:29:58Z'),
            date: new Date('2026-10-31T19:29:58Z'),
            timeZone: 'UTC',
          }),
          Duration.from('-P1M'),
        )
      })

      test('preserves an exact four-week span within the same calendar month', () => {
        assert.deepEqual(
          roundToSingleUnit(Duration.from('-P4W'), {
            relativeTo: new Date('2026-11-29T12:00:00Z'),
            date: new Date('2026-11-01T12:00:00Z'),
            timeZone: 'UTC',
          }),
          Duration.from('-P4W'),
        )
      })
    })
  })

  suite('toLocaleString', () => {
    test('keys cached formatters by recognized options, ignoring caller-defined toJSON', () => {
      const duration = Duration.from('PT8S')
      // A caller-supplied `toJSON` must not influence the cache key; otherwise a
      // `long` formatter could be cached under the key used for `short` options.
      const long = duration.toLocaleString('en', {
        style: 'long',
        toJSON: () => ({style: 'short'}),
      } as unknown as DurationFormatOptions)
      const short = duration.toLocaleString('en', {style: 'short'})
      assert.equal(long, '8 seconds')
      assert.equal(short, '8 sec')
    })

    test('does not throw on circular option structures', () => {
      const duration = Duration.from('PT8S')
      const opts: Record<string, unknown> = {style: 'long'}
      opts.self = opts
      assert.doesNotThrow(() => duration.toLocaleString('en', opts as unknown as DurationFormatOptions))
    })
  })
})
