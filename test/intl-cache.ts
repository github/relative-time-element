import {assert} from '@open-wc/testing'
import {
  dateTimeFormat,
  relativeTimeFormat,
  numberFormat,
  getLocale,
  clearIntlCache,
  getLocaleDirection,
} from '../src/intl-cache.ts'

suite('intl-cache', function () {
  test('returns the same DateTimeFormat instance for identical locale + options', () => {
    const a = dateTimeFormat('en', {year: 'numeric', month: 'short'})
    const b = dateTimeFormat('en', {year: 'numeric', month: 'short'})
    assert.strictEqual(a, b)
  })

  test('returns different DateTimeFormat instances for different options', () => {
    const a = dateTimeFormat('en', {year: 'numeric'})
    const b = dateTimeFormat('en', {year: '2-digit'})
    assert.notStrictEqual(a, b)
  })

  test('returns different DateTimeFormat instances for different locales', () => {
    const a = dateTimeFormat('en', {year: 'numeric'})
    const b = dateTimeFormat('fr', {year: 'numeric'})
    assert.notStrictEqual(a, b)
  })

  test('treats undefined option values the same as absent ones', () => {
    const a = dateTimeFormat('en', {year: 'numeric', timeZone: undefined})
    const b = dateTimeFormat('en', {year: 'numeric'})
    assert.strictEqual(a, b)
  })

  test('caches RelativeTimeFormat, NumberFormat, and Locale instances', () => {
    assert.strictEqual(relativeTimeFormat('en', {numeric: 'auto'}), relativeTimeFormat('en', {numeric: 'auto'}))
    assert.strictEqual(numberFormat('en', {minimumIntegerDigits: 2}), numberFormat('en', {minimumIntegerDigits: 2}))
    assert.strictEqual(getLocale('en'), getLocale('en'))
    assert.notStrictEqual(getLocale('en'), getLocale('fr'))
  })

  test('uses a legacy Locale textInfo getter when getTextInfo is absent', () => {
    const prototype = Intl.Locale.prototype
    const method = Object.getOwnPropertyDescriptor(prototype, 'getTextInfo')
    const getter = Object.getOwnPropertyDescriptor(prototype, 'textInfo')
    let legacyCalled = false
    try {
      Object.defineProperty(prototype, 'getTextInfo', {configurable: true, value: undefined})
      Object.defineProperty(prototype, 'textInfo', {
        configurable: true,
        get() {
          legacyCalled = true
          return {direction: 'rtl'}
        },
      })
      clearIntlCache()
      assert.equal(getLocaleDirection('he'), 'rtl')
      assert.isTrue(legacyCalled)
    } finally {
      if (method) Object.defineProperty(prototype, 'getTextInfo', method)
      else Reflect.deleteProperty(prototype, 'getTextInfo')
      if (getter) Object.defineProperty(prototype, 'textInfo', getter)
      else Reflect.deleteProperty(prototype, 'textInfo')
      clearIntlCache()
    }
  })

  test('falls back to maximized script direction when both locale-info APIs are absent', () => {
    const prototype = Intl.Locale.prototype
    const method = Object.getOwnPropertyDescriptor(prototype, 'getTextInfo')
    const getter = Object.getOwnPropertyDescriptor(prototype, 'textInfo')
    try {
      Object.defineProperty(prototype, 'getTextInfo', {configurable: true, value: undefined})
      Object.defineProperty(prototype, 'textInfo', {configurable: true, value: undefined})
      clearIntlCache()
      for (const locale of ['ar', 'he', 'fa', 'ur', 'az-Arab']) {
        assert.equal(getLocaleDirection(locale), 'rtl', locale)
      }
      for (const locale of ['en', 'az-Latn']) {
        assert.equal(getLocaleDirection(locale), 'ltr', locale)
      }
    } finally {
      if (method) Object.defineProperty(prototype, 'getTextInfo', method)
      else Reflect.deleteProperty(prototype, 'getTextInfo')
      if (getter) Object.defineProperty(prototype, 'textInfo', getter)
      else Reflect.deleteProperty(prototype, 'textInfo')
      clearIntlCache()
    }
  })

  test('evicts the least-recently-used entry once capacity is exceeded', () => {
    clearIntlCache()
    const first = getLocale('en-x-a0')
    // The default capacity is 100; adding 100 further distinct entries pushes
    // the cache past capacity and evicts the least-recently-used entry (the first).
    for (let i = 1; i <= 100; i++) getLocale(`en-x-a${i}`)
    assert.notStrictEqual(getLocale('en-x-a0'), first)
  })

  test('clearIntlCache drops cached instances so fresh ones are constructed', () => {
    const before = dateTimeFormat('en', {year: 'numeric', month: 'short'})
    clearIntlCache()
    const after = dateTimeFormat('en', {year: 'numeric', month: 'short'})
    assert.notStrictEqual(before, after)
  })
})
