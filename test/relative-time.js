import {assert} from '@open-wc/testing'
import {RelativeTimeElement, RelativeTimeUpdatedEvent} from '../src/index.ts'

suite('relative-time', function () {
  let dateNow

  function freezeTime(expected) {
    dateNow = Date

    function MockDate(...args) {
      if (args.length) {
        return new dateNow(...args)
      }
      return new dateNow(expected)
    }

    MockDate.UTC = dateNow.UTC
    MockDate.parse = dateNow.parse
    MockDate.now = () => expected.getTime()
    MockDate.prototype = dateNow.prototype

    // eslint-disable-next-line no-global-assign, no-implicit-globals
    Date = MockDate
  }

  let fixture
  suiteSetup(() => {
    fixture = document.createElement('div')
    document.body.appendChild(fixture)
    document.documentElement.lang = 'en'
  })

  teardown(() => {
    document.body.removeAttribute('data-prefers-absolute-time')
    fixture.innerHTML = ''
    if (dateNow) {
      // eslint-disable-next-line no-global-assign, no-implicit-globals
      Date = dateNow
      dateNow = null
    }
  })

  test('keeps duration updates scheduled for the Unix epoch', async () => {
    freezeTime(new Date(5000))
    const originalSetTimeout = window.setTimeout
    const time = document.createElement('relative-time')
    let tick
    globalThis.setTimeout = window.setTimeout = function (callback) {
      tick = callback
      return 0
    }
    try {
      fixture.append(time)
      time.setAttribute('format', 'duration')
      time.setAttribute('datetime', '1970-01-01T00:00:00.000Z')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, '5 seconds')
      assert.isFunction(tick)
      Date.now = () => 6000
      tick()
      assert.equal(time.shadowRoot.textContent, '6 seconds')
    } finally {
      globalThis.setTimeout = window.setTimeout = originalSetTimeout
      time.disconnectedCallback()
    }
  })

  test('displays now for a recent timestamp at minute precision', async () => {
    freezeTime(new Date('2022-10-24T14:46:50.000Z'))
    const time = document.createElement('relative-time')
    time.setAttribute('format', 'relative')
    time.setAttribute('precision', 'minute')
    time.setAttribute('datetime', '2022-10-24T14:46:00.000Z')
    fixture.append(time)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, 'now')

    time.setAttribute('datetime', '2022-10-24T14:44:50.000Z')
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, '2 minutes ago')
  })

  test('keeps a left-to-right relative time in reading order inside a right-to-left parent', async () => {
    freezeTime(new Date('2022-10-24T14:46:00.000Z'))
    fixture.innerHTML =
      '<div dir="rtl" lang="ar"><relative-time lang="en" datetime="2022-10-24T11:46:00.000Z"></relative-time></div>'
    await Promise.resolve()

    const span = fixture.querySelector('relative-time').shadowRoot.querySelector('[part="root"]')
    assert.equal(span.textContent, '3 hours ago')
    const range = document.createRange()
    range.setStart(span.firstChild, 0)
    range.setEnd(span.firstChild, 1)
    const digit = range.getBoundingClientRect()
    range.setStart(span.firstChild, 2)
    range.setEnd(span.firstChild, 7)
    const word = range.getBoundingClientRect()
    assert.isBelow(digit.left, word.left, 'the digit is visually before the word hours')
  })

  test('uses the rendered text direction independently of the surrounding page and updates with language', async () => {
    freezeTime(new Date('2022-10-24T14:46:00.000Z'))
    fixture.innerHTML =
      '<div dir="ltr" lang="en"><relative-time lang="ar" datetime="2022-10-24T11:46:00.000Z"></relative-time></div>'
    const time = fixture.querySelector('relative-time')
    await Promise.resolve()

    const span = time.shadowRoot.querySelector('[part="root"]')
    assert.equal(span.textContent, new Intl.RelativeTimeFormat('ar').format(-3, 'hour'))
    assert.equal(getComputedStyle(span).direction, 'rtl')

    time.lang = 'en'
    await Promise.resolve()
    assert.strictEqual(time.shadowRoot.querySelector('[part="root"]'), span)
    assert.equal(span.textContent, '3 hours ago')
    assert.equal(getComputedStyle(span).direction, 'ltr')
  })

  test('keeps past-threshold Arabic date fields in reading order with the default English prefix', async () => {
    freezeTime(new Date('2027-01-01T12:00:00.000Z'))
    fixture.innerHTML = '<div dir="rtl" lang="ar"><relative-time datetime="2025-11-27T12:00:00Z"></relative-time></div>'
    await Promise.resolve()

    const span = fixture.querySelector('relative-time').shadowRoot.querySelector('[part="root"]')
    const parts = new Intl.DateTimeFormat('ar', {day: 'numeric', month: 'short', year: 'numeric'}).formatToParts(
      new Date('2025-11-27T12:00:00Z'),
    )
    assert.equal(span.textContent, `on ${parts.map(part => part.value).join('')}`)
    const range = document.createRange()
    let offset = 3
    const positions = {}
    for (const part of parts) {
      range.setStart(span.firstChild, offset)
      offset += part.value.length
      range.setEnd(span.firstChild, offset)
      positions[part.type] = range.getBoundingClientRect().left
    }
    assert.isAbove(positions.day, positions.month, 'day is to the right of the month')
    assert.isAbove(positions.month, positions.year, 'month is to the right of the year')
  })

  for (const lang of ['ar', 'he', 'fa', 'ur']) {
    test(`uses the absolute date formatter direction for ${lang} even with an English prefix`, async () => {
      freezeTime(new Date('2027-01-01T12:00:00.000Z'))
      for (const dir of ['rtl', 'ltr']) {
        fixture.innerHTML = `<div dir="${dir}"><relative-time lang="${lang}" datetime="2025-11-27T12:00:00Z"></relative-time></div>`
        await Promise.resolve()

        const time = fixture.querySelector('relative-time')
        const span = time.shadowRoot.querySelector('[part="root"]')
        const formatter = new Intl.DateTimeFormat(lang, {day: 'numeric', month: 'short', year: 'numeric'})
        if (lang === 'fa') {
          // Persian calendar years do not necessarily change on January 1.
          time.year = 'numeric'
          await Promise.resolve()
        }
        assert.equal(span.textContent, `on ${formatter.format(new Date('2025-11-27T12:00:00Z'))}`)
        assert.equal(getComputedStyle(span).direction, 'rtl')

        time.lang = 'en'
        await Promise.resolve()
        assert.strictEqual(time.shadowRoot.querySelector('[part="root"]'), span)
        assert.equal(getComputedStyle(span).direction, 'ltr')
      }
    })
  }

  test('uses the resolved formatter locale instead of an unsupported requested script', async () => {
    freezeTime(new Date('2027-01-01T12:00:00.000Z'))
    fixture.innerHTML = '<div dir="rtl"><relative-time lang="ar" datetime="2025-11-27T12:00:00Z"></relative-time></div>'
    const time = fixture.querySelector('relative-time')
    await Promise.resolve()
    const span = time.shadowRoot.querySelector('[part="root"]')
    assert.equal(getComputedStyle(span).direction, 'rtl')

    // The browser falls back to supported English, not the requested Arabic script.
    time.lang = 'en-Arab'
    await Promise.resolve()
    assert.strictEqual(time.shadowRoot.querySelector('[part="root"]'), span)
    assert.equal(getComputedStyle(span).direction, 'ltr')
  })

  test('preserves formatter direction in relative, duration, micro, and compact absolute formats', async () => {
    freezeTime(new Date('2027-01-01T12:00:00.000Z'))
    for (const format of ['relative', 'duration', 'micro', 'datetime']) {
      fixture.innerHTML =
        '<div dir="ltr"><relative-time lang="ar" datetime="2027-01-01T09:00:00Z"></relative-time></div>'
      const time = fixture.querySelector('relative-time')
      time.format = format
      if (format === 'micro') time.tense = 'past'
      if (format === 'datetime') time.absoluteFormat = 'compact'
      await Promise.resolve()
      const span = time.shadowRoot.querySelector('[part="root"]')
      assert.equal(getComputedStyle(span).direction, 'rtl', format)
      time.lang = 'en-Arab'
      await Promise.resolve()
      assert.equal(getComputedStyle(span).direction, 'ltr', format)
    }
  })

  test('renders duration and elapsed formats with tabular numerals', async () => {
    freezeTime(new Date(5000))
    for (const format of ['duration', 'elapsed']) {
      const time = document.createElement('relative-time')
      time.setAttribute('format', format)
      time.setAttribute('datetime', '1970-01-01T00:00:00.000Z')
      await Promise.resolve()
      assert.equal(
        time.shadowRoot.firstElementChild.style.fontVariantNumeric,
        'tabular-nums',
        `${format} keeps each tick's digits the same width`,
      )
      time.disconnectedCallback()
    }
  })

  test('renders other formats without inline numeric styling', async () => {
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', '2026-10-30T00:00:00.000Z')
    await Promise.resolve()
    assert.equal(time.shadowRoot.firstElementChild.style.fontVariantNumeric, '')
    time.disconnectedCallback()
  })

  test('clears tabular numerals when the format changes away from duration', async () => {
    freezeTime(new Date(5000))
    const time = document.createElement('relative-time')
    time.setAttribute('format', 'duration')
    time.setAttribute('datetime', '1970-01-01T00:00:00.000Z')
    await Promise.resolve()
    assert.equal(time.shadowRoot.firstElementChild.style.fontVariantNumeric, 'tabular-nums')
    time.setAttribute('format', 'auto')
    await Promise.resolve()
    assert.equal(
      time.shadowRoot.firstElementChild.style.fontVariantNumeric,
      '',
      'the reused span does not keep tabular-nums after the format change',
    )
    time.disconnectedCallback()
  })

  test('reschedules future micro datetime updates at the explicit threshold boundary', async () => {
    const originalSetTimeout = window.setTimeout
    const delays = []
    const time = document.createElement('relative-time')
    globalThis.setTimeout = window.setTimeout = function (_, ms) {
      delays.push(ms)
      return 1
    }
    try {
      fixture.append(time)
      time.setAttribute('format', 'micro')
      time.setAttribute('datetime', new Date(Date.now() + 65 * 1000).toISOString())
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, '1m')
      assert.isAtLeast(delays[0], 59000)

      delays.length = 0
      time.setAttribute('threshold', 'PT1M')
      await Promise.resolve()
      assert.match(time.shadowRoot.textContent, /on [A-Z][a-z]{2} \d{1,2}/)
      assert.isAbove(delays[0], 0)
      assert.isBelow(delays[0], 6000)

      delays.length = 0
      const pastTime = document.createElement('relative-time')
      fixture.append(pastTime)
      pastTime.setAttribute('format', 'micro')
      pastTime.setAttribute('threshold', 'PT1H')
      pastTime.setAttribute('datetime', new Date(Date.now() - 59 * 60 * 1000 - 58 * 1000).toISOString())
      await Promise.resolve()
      assert.equal(pastTime.shadowRoot.textContent, '1h')
      assert.isAbove(delays[0], 0)
      assert.isBelow(delays[0], 6000)
      pastTime.disconnectedCallback()
    } finally {
      globalThis.setTimeout = window.setTimeout = originalSetTimeout
      time.disconnectedCallback()
    }
  })

  test('does not call update() frequently with attributeChangedCallback', async () => {
    let counter = 0
    const el = document.createElement('relative-time')
    el.update = function () {
      counter += 1
      return RelativeTimeElement.prototype.update.call(this)
    }
    assert.equal(counter, 0)
    el.setAttribute('datetime', new Date().toISOString())
    await Promise.resolve()
    assert.equal(counter, 1)
    el.setAttribute('datetime', el.getAttribute('datetime'))
    assert.equal(counter, 1)
    el.disconnectedCallback()
    assert.equal(counter, 1)
    el.setAttribute('title', 'custom')
    assert.equal(counter, 1)
    el.setAttribute('title', 'another custom')
    assert.equal(counter, 1)
    el.removeAttribute('title')
    await Promise.resolve()
    assert.equal(counter, 2)

    counter = 0
    el.setAttribute('second', '2-digit')
    el.setAttribute('hour', '2-digit')
    el.setAttribute('minute', '2-digit')
    await Promise.resolve()
    assert.equal(counter, 1)
  })

  test('does not rebuild the render root when the displayed text is unchanged', async () => {
    const el = document.createElement('relative-time')
    el.setAttribute('datetime', new Date(Date.now() - 3 * 60 * 1000).toISOString())
    fixture.append(el)
    await Promise.resolve()
    const root = el.shadowRoot.querySelector('[part="root"]')
    assert.ok(root, 'expected a rendered [part="root"] element')
    const text = root.textContent

    // A subsequent update that produces the same text must not replace the node.
    el.update()
    await Promise.resolve()
    const rootAfter = el.shadowRoot.querySelector('[part="root"]')
    assert.equal(rootAfter, root, 'render root node should be reused when text is unchanged')
    assert.equal(rootAfter.textContent, text)
  })

  test('reuses the render root node and updates text in place when the display changes', async () => {
    const el = document.createElement('relative-time')
    el.setAttribute('datetime', new Date(Date.now() - 3 * 60 * 1000).toISOString())
    fixture.append(el)
    await Promise.resolve()
    const root = el.shadowRoot.querySelector('[part="root"]')
    const text = root.textContent

    el.setAttribute('datetime', new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString())
    await Promise.resolve()
    const rootAfter = el.shadowRoot.querySelector('[part="root"]')
    assert.equal(rootAfter, root, 'render root node should be reused across a text change')
    assert.notEqual(rootAfter.textContent, text, 'text should have changed')
  })

  test('emits no shadow-root mutations on a no-op update', async () => {
    const el = document.createElement('relative-time')
    el.setAttribute('datetime', new Date(Date.now() - 3 * 60 * 1000).toISOString())
    fixture.append(el)
    await Promise.resolve()

    const records = []
    const observer = new MutationObserver(mutations => records.push(...mutations))
    observer.observe(el.shadowRoot, {subtree: true, childList: true, characterData: true, attributes: true})
    try {
      el.update()
      await Promise.resolve()
    } finally {
      observer.disconnect()
    }
    assert.deepEqual(records, [], 'a no-op update must not mutate the shadow root')
  })

  test('emits no shadow-root mutations on a no-op update when aria-hidden', async () => {
    const el = document.createElement('relative-time')
    el.setAttribute('aria-hidden', 'true')
    el.setAttribute('datetime', new Date(Date.now() - 3 * 60 * 1000).toISOString())
    fixture.append(el)
    await Promise.resolve()
    const span = el.shadowRoot.querySelector('[part="root"]')
    assert.equal(span.getAttribute('aria-hidden'), 'true', 'aria-hidden should be mirrored onto the span')

    const records = []
    const observer = new MutationObserver(mutations => records.push(...mutations))
    observer.observe(el.shadowRoot, {subtree: true, childList: true, characterData: true, attributes: true})
    try {
      el.update()
      await Promise.resolve()
    } finally {
      observer.disconnect()
    }
    assert.deepEqual(records, [], 'a no-op update must not rewrite aria-hidden or text')
  })

  test('does not rewrite the title attribute on a no-op update', async () => {
    const el = document.createElement('relative-time')
    el.setAttribute('datetime', new Date(Date.now() - 3 * 60 * 1000).toISOString())
    fixture.append(el)
    await Promise.resolve()
    const title = el.getAttribute('title')
    assert.ok(title, 'expected a formatted title to be set')

    const records = []
    const observer = new MutationObserver(mutations => records.push(...mutations))
    observer.observe(el, {attributes: true, attributeFilter: ['title']})
    try {
      el.update()
      await Promise.resolve()
    } finally {
      observer.disconnect()
    }
    assert.deepEqual(records, [], 'an unchanged formatted title must not be written again')
    assert.equal(el.getAttribute('title'), title)
  })

  test('calls update even after nullish datetime', async () => {
    const el = document.createElement('relative-time')
    el.setAttribute('datetime', '')
    await new Promise(resolve => setTimeout(resolve, 10))
    el.setAttribute('datetime', new Date().toISOString())
    await Promise.resolve()
    assert(el.shadowRoot.textContent.length > 0, 'should have set time, but textContent is empty')
  })

  test('sets title back to default if removed', async () => {
    const el = document.createElement('relative-time')
    el.setAttribute('datetime', new Date().toISOString())
    await Promise.resolve()
    assert.ok(el.getAttribute('title'))
    const text = el.getAttribute('title')
    el.setAttribute('title', 'custom')
    assert.equal(el.getAttribute('title'), 'custom')
    el.removeAttribute('title')
    await Promise.resolve()
    assert.equal(el.getAttribute('title'), text)
  })

  test('does not set title if no-title attribute is present', async () => {
    const el = document.createElement('relative-time')
    el.setAttribute('datetime', new Date().toISOString())
    el.setAttribute('no-title', '')
    await Promise.resolve()
    assert.equal(el.getAttribute('title'), null)
  })

  test('removes the title when no-title is added after rendering', async () => {
    const el = document.createElement('relative-time')
    el.setAttribute('datetime', new Date().toISOString())
    await Promise.resolve()
    assert.ok(el.getAttribute('title'))
    el.setAttribute('no-title', '')
    await Promise.resolve()
    assert.equal(el.getAttribute('title'), null)
  })

  test('keeps a custom title when no-title is added', async () => {
    const el = document.createElement('relative-time')
    el.setAttribute('datetime', new Date().toISOString())
    el.setAttribute('title', 'custom')
    await Promise.resolve()
    el.setAttribute('no-title', '')
    await Promise.resolve()
    assert.equal(el.getAttribute('title'), 'custom')
  })

  test('sets the title again when no-title is removed', async () => {
    const el = document.createElement('relative-time')
    el.setAttribute('datetime', new Date().toISOString())
    await Promise.resolve()
    const title = el.getAttribute('title')
    el.setAttribute('no-title', '')
    await Promise.resolve()
    el.removeAttribute('no-title')
    await Promise.resolve()
    assert.equal(el.getAttribute('title'), title)
  })

  test('shadowDOM reflects textContent with invalid date', async () => {
    const el = document.createElement('relative-time')
    el.textContent = 'A date string'
    el.setAttribute('datetime', 'Invalid')
    await Promise.resolve()
    if (el.shadowRoot) assert.equal(el.shadowRoot.textContent, el.textContent)
  })

  test('updates the time automatically when it is a few seconds ago', async function () {
    // eslint-disable-next-line @typescript-eslint/no-invalid-this
    this.timeout(3000)
    const el = document.createElement('relative-time')
    fixture.append(el)
    el.setAttribute('datetime', new Date(Date.now() + 25000).toISOString())
    await Promise.resolve()
    const display = el.shadowRoot?.textContent || el.textContent
    assert.match(display, /in \d+ seconds/)
    await new Promise(resolve => setTimeout(resolve, 2000))
    const nextDisplay = el.shadowRoot.textContent || el.textContent
    assert.match(nextDisplay, /in \d+ seconds/)
    assert.notEqual(nextDisplay, display)
  })

  test('all observedAttributes have getters', async () => {
    const members = [
      ...Object.getOwnPropertyNames(RelativeTimeElement.prototype).map(n =>
        n.replace(/([A-Z])/g, c => `-${c.toLowerCase()}`),
      ),
      ...Object.getOwnPropertyNames(HTMLElement.prototype),
    ]
    const observedAttributes = new Set(RelativeTimeElement.observedAttributes)
    observedAttributes.delete('aria-hidden') // Standard HTML attribute, no need for custom getter
    for (const member of members) observedAttributes.delete(member)
    assert.empty([...observedAttributes], 'observedAttributes that arent class members')
  })

  test("doesn't error when no date is provided", async () => {
    const element = document.createElement('relative-time')
    assert.doesNotThrow(() => element.attributeChangedCallback('datetime', null, null))
  })

  test('rewrites from now past datetime to days ago', async () => {
    const now = new Date(Date.now() - 3 * 60 * 60 * 24 * 1000).toISOString()
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', now)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, '3 days ago')
  })

  test('rewrites from now future datetime to days from now', async () => {
    const now = new Date(Date.now() + 3 * 60 * 60 * 24 * 1000).toISOString()
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', now)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, 'in 3 days')
  })

  test('rewrites from now past datetime to yesterday', async () => {
    const now = new Date(Date.now() - 1 * 60 * 60 * 24 * 1000).toISOString()
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', now)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, 'yesterday')
  })

  test('rewrites from now past datetime to hours ago', async () => {
    const now = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString()
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', now)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, '3 hours ago')
  })

  test('rewrites from now future datetime to minutes from now', async () => {
    const now = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString()
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', now)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, 'in 3 hours')
  })

  test('rewrites from now past datetime to an hour ago', async () => {
    const now = new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString()
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', now)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, '1 hour ago')
  })

  test('rewrites from now past datetime to minutes ago', async () => {
    const now = new Date(Date.now() - 3 * 60 * 1000).toISOString()
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', now)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, '3 minutes ago')
  })

  test('rewrites from now future datetime to minutes from now', async () => {
    const now = new Date(Date.now() + 3 * 60 * 1000).toISOString()
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', now)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, 'in 3 minutes')
  })

  test('rewrites from now past datetime to a minute ago', async () => {
    const now = new Date(Date.now() - 1 * 60 * 1000).toISOString()
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', now)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, '1 minute ago')
  })

  test('rewrites a few seconds ago to now', async () => {
    const now = new Date().toISOString()
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', now)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, 'now')
  })

  test('rewrites a few seconds from now to now', async () => {
    const now = new Date().toISOString()
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', now)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, 'now')
  })

  test('displays future times as now', async () => {
    const now = new Date(Date.now() + 3 * 1000).toISOString()
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', now)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, 'now')
  })

  test('displays yesterday', async () => {
    const now = new Date(Date.now() - 60 * 60 * 24 * 1000).toISOString()
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', now)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, 'yesterday')
  })

  test('displays a day from now', async () => {
    const now = new Date(Date.now() + 60 * 60 * 24 * 1000).toISOString()
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', now)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, 'tomorrow')
  })

  test('displays 2 days ago', async () => {
    const now = new Date(Date.now() - 2 * 60 * 60 * 24 * 1000).toISOString()
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', now)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, '2 days ago')
  })

  test('displays 2 days from now', async () => {
    const now = new Date(Date.now() + 2 * 60 * 60 * 24 * 1000).toISOString()
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', now)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, 'in 2 days')
  })

  test('uses html lang if given lang is invalid', async () => {
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', new Date())
    time.setAttribute('lang', '')
    document.documentElement.lang = 'es'
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, 'ahora')
  })

  test('ignores empty lang attributes', async () => {
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', new Date())
    time.setAttribute('lang', '')
    document.documentElement.lang = ''
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, 'now')
  })

  suite('[threshold]', function () {
    test('switches to dates after 30 past days with default threshold', async () => {
      const now = new Date(Date.now() - 32 * 60 * 60 * 24 * 1000).toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('lang', 'en-US')
      time.setAttribute('datetime', now)
      await Promise.resolve()
      assert.match(time.shadowRoot.textContent, /on [A-Z][a-z]{2} \d{1,2}/)
    })

    test('switches to dates after 30 future days with default threshold', async () => {
      freezeTime(new Date('2023-01-01T00:00:00Z'))
      const time = document.createElement('relative-time')
      time.setAttribute('lang', 'en-US')
      time.setAttribute('datetime', '2023-02-10T00:00:00Z')
      await Promise.resolve()
      assert.match(time.shadowRoot.textContent, /on [A-Z][a-z]{2} \d{1,2}/)
    })

    test('switches to dates after 1 day with P1D threshold', async () => {
      const now = new Date(Date.now() - 2 * 60 * 60 * 24 * 1000).toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('lang', 'en-US')
      time.setAttribute('threshold', 'P1D')
      time.setAttribute('datetime', now)
      await Promise.resolve()
      assert.match(time.shadowRoot.textContent, /on [A-Z][a-z]{2} \d{1,2}/)
    })

    test('switches to dates after 30 future days with default threshold', async () => {
      freezeTime(new Date('2023-01-01T00:00:00Z'))
      const time = document.createElement('relative-time')
      time.setAttribute('lang', 'en-US')
      time.setAttribute('datetime', '2023-02-10T00:00:00Z')
      await Promise.resolve()
      assert.match(time.shadowRoot.textContent, /on [A-Z][a-z]{2} \d{1,2}/)
    })

    test('switches to dates after 30 future days with P1D threshold', async () => {
      freezeTime(new Date('2023-01-01T00:00:00Z'))
      const time = document.createElement('relative-time')
      time.setAttribute('lang', 'en-US')
      time.setAttribute('threshold', 'P1D')
      time.setAttribute('datetime', '2023-01-03T00:00:00Z')
      await Promise.resolve()
      assert.match(time.shadowRoot.textContent, /on [A-Z][a-z]{2} \d{1,2}/)
    })

    test('micro switches to dates after explicit P30D threshold', async () => {
      freezeTime(new Date('2023-01-01T00:00:00Z'))
      const time = document.createElement('relative-time')
      time.setAttribute('format', 'micro')
      time.setAttribute('lang', 'en-US')
      time.setAttribute('threshold', 'P30D')
      time.setAttribute('datetime', '2022-11-15T00:00:00Z')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'on Nov 15, 2022')
    })

    test('micro threshold datetime output does not include tense phrasing', async () => {
      freezeTime(new Date('2023-01-01T00:00:00Z'))
      const time = document.createElement('relative-time')
      time.setAttribute('format', 'micro')
      time.setAttribute('lang', 'en-US')
      time.setAttribute('tense', 'past')
      time.setAttribute('threshold', 'P30D')
      time.setAttribute('datetime', '2022-11-15T00:00:00Z')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'on Nov 15, 2022')
    })

    test('micro uses duration within explicit P30D threshold', async () => {
      freezeTime(new Date('2023-01-15T00:00:00Z'))
      const time = document.createElement('relative-time')
      time.setAttribute('format', 'micro')
      time.setAttribute('lang', 'en-US')
      time.setAttribute('threshold', 'P30D')
      time.setAttribute('datetime', '2023-01-01T00:00:00Z')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, '2w')
    })

    test('micro ignores default P30D threshold unless threshold attribute is set', async () => {
      freezeTime(new Date('2023-01-01T00:00:00Z'))
      const time = document.createElement('relative-time')
      time.setAttribute('format', 'micro')
      time.setAttribute('lang', 'en-US')
      time.setAttribute('datetime', '2022-11-15T00:00:00Z')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, '2mo')
    })

    test('micro with auto tense remains compact', async () => {
      freezeTime(new Date('2023-01-15T00:00:00Z'))
      const time = document.createElement('relative-time')
      time.setAttribute('format', 'micro')
      time.setAttribute('lang', 'en-US')
      time.setAttribute('tense', 'auto')
      time.setAttribute('datetime', '2023-01-01T00:00:00Z')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, '2w')
    })

    test('uses `prefix` attribute to customise prefix', async () => {
      freezeTime(new Date('2023-01-01T00:00:00Z'))
      const time = document.createElement('relative-time')
      time.setAttribute('prefix', 'will happen by')
      time.setAttribute('lang', 'en-US')
      time.setAttribute('datetime', '2023-02-01T00:00:00.000Z')
      await Promise.resolve()
      assert.match(time.shadowRoot.textContent, /will happen by [A-Z][a-z]{2} \d{1,2}/)
    })

    test('uses `prefix` attribute to customise prefix as empty string', async () => {
      freezeTime(new Date('2023-01-01T00:00:00Z'))
      const time = document.createElement('relative-time')
      time.setAttribute('prefix', '')
      time.setAttribute('lang', 'en-US')
      time.setAttribute('datetime', '2023-02-01T00:00:00.000Z')
      await Promise.resolve()
      assert.match(time.shadowRoot.textContent, /[A-Z][a-z]{2} \d{1,2}/)
    })
  })

  test('warns for and ignores malformed dates', async () => {
    const originalWarn = globalThis.console.warn
    let warning
    globalThis.console.warn = message => {
      warning = message
    }
    const time = document.createElement('relative-time')
    try {
      time.shadowRoot.textContent = 'Jun 30'
      time.setAttribute('datetime', 'bogus')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'Jun 30')
      assert.equal(warning, 'The datetime attribute must use the ECMAScript date-time string format: bogus')

      for (const datetime of ['2024T03:04', '2024-01T03:04']) {
        time.setAttribute('datetime', datetime)
        assert.equal(warning, `The datetime attribute must use the ECMAScript date-time string format: ${datetime}`)
      }
    } finally {
      globalThis.console.warn = originalWarn
    }
  })

  test('warns for implementation-dependent date strings without changing parsing', () => {
    const originalWarn = globalThis.console.warn
    let warning
    globalThis.console.warn = message => {
      warning = message
    }
    const time = document.createElement('relative-time')
    const datetime = '2009-11-10 23:00:00+00:00 UTC'
    try {
      time.setAttribute('datetime', datetime)
      const parsed = Date.parse(datetime)
      assert.equal(time.date?.getTime() ?? null, Number.isNaN(parsed) ? null : parsed)
      assert.equal(warning, `The datetime attribute must use the ECMAScript date-time string format: ${datetime}`)
    } finally {
      globalThis.console.warn = originalWarn
    }
  })

  test('does not warn for ECMAScript date-time strings', () => {
    const originalWarn = globalThis.console.warn
    let warned = false
    globalThis.console.warn = () => {
      warned = true
    }
    const time = document.createElement('relative-time')
    try {
      for (const datetime of [
        '2024',
        '2024-01',
        '2024-01-02',
        '2024-01-02T03:04',
        '2024-01-02T03:04:05.006Z',
        '2024-01-02T03:04:05+02:30',
        '+001970-01-01T00:00:00Z',
        '1995-02-04T24:00',
      ]) {
        time.setAttribute('datetime', datetime)
      }
      assert.isFalse(warned)
    } finally {
      globalThis.console.warn = originalWarn
    }
  })

  test('ignores blank dates', async () => {
    const time = document.createElement('relative-time')
    time.shadowRoot.textContent = 'Jun 30'
    time.setAttribute('datetime', '')
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, 'Jun 30')
  })

  test('ignores removed dates', async () => {
    const time = document.createElement('relative-time')
    const now = new Date().toISOString()

    time.setAttribute('datetime', now)
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, 'now')

    time.removeAttribute('datetime')
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, 'now')
  })

  test('sets relative contents when parsed element is upgraded', async () => {
    const now = new Date().toISOString()
    const root = document.createElement('div')
    root.innerHTML = `<relative-time datetime="${now}"></relative-time>`
    if ('CustomElements' in window) {
      window.CustomElements.upgradeSubtree(root)
    }
    await Promise.resolve()
    assert.equal(root.children[0].shadowRoot.textContent, 'now')
  })

  test('ignores blank formats', async () => {
    const time = document.createElement('relative-time')
    time.shadowRoot.textContent = 'Jun 30'
    time.setAttribute('datetime', '2022-01-10T12:00:00')
    time.setAttribute('lang', 'en-US')
    time.setAttribute('format', '')
    await Promise.resolve()
    assert.equal(time.shadowRoot.textContent, 'on Jan 10, 2022')
  })

  const esLangSupport = (function () {
    try {
      return new Intl.RelativeTimeFormat('es').format(1, 'minute') === 'dentro de 1 minuto'
    } catch {
      return false
    }
  })()

  if (esLangSupport) {
    test('rewrites given lang attribute', async () => {
      const now = new Date(Date.now() - 3 * 60 * 60 * 24 * 1000).toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('datetime', now)
      time.setAttribute('lang', 'es')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'hace 3 días')
    })

    test('rewrites given parent lang attribute', async () => {
      const container = document.createElement('span')
      container.setAttribute('lang', 'es')
      const now = new Date(Date.now() - 3 * 60 * 60 * 24 * 1000).toISOString()
      const time = document.createElement('relative-time')
      container.appendChild(time)
      time.setAttribute('datetime', now)
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'hace 3 días')
    })

    test('micro tense phrasing respects lang attribute', async () => {
      const now = new Date(Date.now() + 3 * 60 * 60 * 24 * 1000).toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('datetime', now)
      time.setAttribute('format', 'micro')
      time.setAttribute('lang', 'es')
      time.setAttribute('tense', 'future')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'dentro de 3 d')
    })
  }

  test('renders correctly when given an invalid lang', async () => {
    const now = new Date().toISOString()

    const element = document.createElement('relative-time')
    element.setAttribute('datetime', now)
    element.setAttribute('lang', 'does-not-exist')

    await Promise.resolve()
    assert.equal(element.shadowRoot.textContent, 'now')
  })

  suite('[tense=past]', function () {
    test('always uses relative dates', async () => {
      freezeTime(new Date(2033, 1, 1))
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'past')
      time.setAttribute('datetime', '2023-01-01T00:00:00Z')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, '11 years ago')
    })

    test('rewrites from now past datetime to minutes ago', async () => {
      const now = new Date(Date.now() - 3 * 60 * 1000).toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'past')
      time.setAttribute('datetime', now)
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, '3 minutes ago')
    })

    test('rewrites a few seconds ago to now', async () => {
      const now = new Date().toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'past')
      time.setAttribute('datetime', now)
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'now')
    })

    test('displays future times as now', async () => {
      const now = new Date(Date.now() + 3 * 1000).toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'past')
      time.setAttribute('datetime', now)
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'now')
    })

    test('sets relative contents when parsed element is upgraded', async () => {
      const now = new Date().toISOString()
      const root = document.createElement('div')
      root.innerHTML = `<relative-time tense="past" datetime="${now}"></relative-time>`
      if ('CustomElements' in window) {
        window.CustomElements.upgradeSubtree(root)
      }
      await Promise.resolve()
      assert.equal(root.children[0].shadowRoot.textContent, 'now')
    })

    test('rewrites from now past datetime to months ago', async () => {
      freezeTime(new Date(2023, 8, 1))
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'past')
      time.setAttribute('datetime', '2023-06-01T00:00:00Z')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, '4 months ago')
    })

    test('rewrites from last few days of month to smaller last month', async () => {
      freezeTime(new Date(2024, 4, 31))
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'past')
      time.setAttribute('datetime', '2024-04-30T00:00:00Z')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'last month')
    })

    test('rewrites from last few days of month to smaller previous month', async () => {
      freezeTime(new Date(2024, 4, 31))
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'past')
      time.setAttribute('datetime', '2024-02-29T00:00:00Z')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, '3 months ago')
    })

    test('micro formats years', async () => {
      // FIXME: there is still a bug, if the duration is long enough (say, 10 or 100 years)
      // then the `month = Math.floor(day / 30)` in elapsedTime causes errors, then "10 years" would output "11y"
      const now = new Date(Date.now() - 2 * 365 * 24 * 60 * 60 * 1000).toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'past')
      time.setAttribute('datetime', now)
      time.setAttribute('format', 'micro')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, '2y ago')
    })

    test('micro formats future times', async () => {
      const now = new Date(Date.now() + 3 * 1000).toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'past')
      time.setAttribute('datetime', now)
      time.setAttribute('format', 'micro')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, '1m ago')
    })

    test('micro formats hours', async () => {
      const now = new Date(Date.now() - 60 * 60 * 1000).toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'past')
      time.setAttribute('datetime', now)
      time.setAttribute('format', 'micro')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, '1h ago')
    })

    test('micro formats days', async () => {
      freezeTime(new Date(2024, 0, 15, 12))
      const now = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'past')
      time.setAttribute('datetime', now)
      time.setAttribute('format', 'micro')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, '1d ago')
    })

    test('micro formats months', async () => {
      freezeTime(new Date(2024, 0, 15))
      const datetime = new Date()
      datetime.setMonth(datetime.getMonth() - 2)
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'past')
      time.setAttribute('datetime', datetime)
      time.setAttribute('format', 'micro')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, '2mo ago')
    })
  })

  suite('[tense=future]', function () {
    test('always uses relative dates', async () => {
      freezeTime(new Date(2023, 1, 1))
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'future')
      time.setAttribute('datetime', '2033-01-01T00:00:00Z')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'in 10 years')
    })

    test('rewrites from now future datetime to minutes ago', async () => {
      const now = new Date(Date.now() + 3 * 60 * 1000).toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'future')
      time.setAttribute('datetime', now)
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'in 3 minutes')
    })

    test('rewrites a few seconds from now to now', async () => {
      const now = new Date().toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'future')
      time.setAttribute('datetime', now)
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'now')
    })

    test('displays past times as now', async () => {
      const now = new Date(Date.now() + 3 * 1000).toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'future')
      time.setAttribute('datetime', now)
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'now')
    })

    test('sets relative contents when parsed element is upgraded', async () => {
      const now = new Date().toISOString()
      const root = document.createElement('div')
      root.innerHTML = `<relative-time tense="future" datetime="${now}"></relative-time>`
      if ('CustomElements' in window) {
        window.CustomElements.upgradeSubtree(root)
      }
      await Promise.resolve()
      assert.equal(root.children[0].shadowRoot.textContent, 'now')
    })

    test('micro formats years', async () => {
      // FIXME: there is still a bug, if the duration is long enough (say, 10 or 100 years)
      // then the `month = Math.floor(day / 30)` in elapsedTime causes errors, then "10 years" would output "11y"
      const now = new Date(Date.now() + 2 * 365 * 24 * 60 * 60 * 1000).toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'future')
      time.setAttribute('datetime', now)
      time.setAttribute('format', 'micro')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'in 2y')
    })

    test('micro formats near-future times', async () => {
      const now = new Date(Date.now() + 3 * 1000).toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'future')
      time.setAttribute('datetime', now)
      time.setAttribute('format', 'micro')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'in 1m')
    })

    test('micro formats hours', async () => {
      const now = new Date(Date.now() + 60 * 60 * 1000).toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'future')
      time.setAttribute('datetime', now)
      time.setAttribute('format', 'micro')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'in 1h')
    })

    test('micro formats same-day hours rounded to a day', async () => {
      freezeTime(new Date(2024, 0, 15, 0, 30))
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'future')
      time.setAttribute('datetime', new Date(2024, 0, 15, 22, 30).toISOString())
      time.setAttribute('format', 'micro')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'in 1d')
    })

    test('micro formats days', async () => {
      freezeTime(new Date(2024, 0, 15, 12))
      const now = new Date(Date.now() + 25 * 60 * 60 * 1000).toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('tense', 'future')
      time.setAttribute('datetime', now)
      time.setAttribute('format', 'micro')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'in 1d')
    })
  })

  suite('[threshold=0][prefix=""]', () => {
    test('with only date attributes', async () => {
      const time = document.createElement('relative-time')
      time.setAttribute('datetime', '1970-01-01T00:00:00.000Z')
      time.setAttribute('threshold', '0')
      time.setAttribute('prefix', '')
      time.setAttribute('day', 'numeric')
      time.setAttribute('month', 'short')
      time.setAttribute('year', 'numeric')

      await Promise.resolve()
      assert.include(['Dec 31, 1969', '31 Dec 1969', 'Jan 1, 1970', '1 Jan 1970'], time.shadowRoot.textContent)
    })

    test('with empty year attribute', async () => {
      const time = document.createElement('relative-time')
      time.setAttribute('datetime', '1970-01-01T00:00:00.000Z')
      time.setAttribute('threshold', '0')
      time.setAttribute('prefix', '')
      time.setAttribute('year', '')
      time.setAttribute('day', 'numeric')
      time.setAttribute('month', 'short')

      await Promise.resolve()
      assert.include(['Dec 31', '31 Dec', 'Jan 1', '1 Jan'], time.shadowRoot.textContent)
    })

    test('with only time attributes', async () => {
      const time = document.createElement('relative-time')
      time.setAttribute('lang', 'en-US')
      time.setAttribute('datetime', '1970-01-01T00:00:00.000Z')
      time.setAttribute('threshold', '0')
      time.setAttribute('prefix', '')
      time.setAttribute('year', '')
      time.setAttribute('month', '')
      time.setAttribute('day', '')
      time.setAttribute('hour', 'numeric')
      time.setAttribute('minute', '2-digit')
      await Promise.resolve()

      if ('Intl' in window) {
        assert.match(time.shadowRoot.textContent, /^\d{1,2}:\d\d (AM|PM)$/)
      } else {
        assert.match(time.shadowRoot.textContent, /^\d{2}:\d{2}$/)
      }
    })

    test('ignores contents if datetime attribute is missing', async () => {
      const time = document.createElement('relative-time')
      time.setAttribute('year', 'numeric')
      time.setAttribute('threshold', '0')
      time.setAttribute('prefix', '')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, '')
    })

    test('can provide just year', async () => {
      const time = document.createElement('relative-time')
      time.setAttribute('datetime', '1970-01-01T00:00:00.000Z')
      time.setAttribute('day', '')
      time.setAttribute('month', '')
      time.setAttribute('year', 'numeric')
      time.setAttribute('threshold', '0')
      time.setAttribute('prefix', '')
      await Promise.resolve()
      assert.include(['1969', '1970'], time.shadowRoot.textContent)
    })

    test('updates format when attributes change', async () => {
      const time = document.createElement('relative-time')
      time.setAttribute('datetime', '1970-01-01T00:00:00.000Z')
      time.setAttribute('threshold', '0')
      time.setAttribute('prefix', '')
      time.setAttribute('day', '')
      time.setAttribute('month', '')

      time.setAttribute('year', 'numeric')
      await Promise.resolve()
      assert.include(['1969', '1970'], time.shadowRoot.textContent)

      time.setAttribute('year', '2-digit')
      await Promise.resolve()
      assert.include(['69', '70'], time.shadowRoot.textContent)
    })

    test('sets formatted contents when parsed element is upgraded', async () => {
      const root = document.createElement('div')
      root.innerHTML =
        '<relative-time datetime="1970-01-01T00:00:00.000Z" day="" month="" year="numeric" prefix="" threshold="0"></relative-time>'
      if ('CustomElements' in window) {
        window.CustomElements.upgradeSubtree(root)
      }
      await Promise.resolve()
      assert.include(['1969', '1970'], root.children[0].shadowRoot.textContent)
    })
    ;('Intl' in window ? test : test.skip)('displays time zone name', async () => {
      const root = document.createElement('div')
      root.innerHTML =
        '<relative-time datetime="1970-01-01T00:00:00.000Z" day="" month="" year="" minute="2-digit" time-zone-name="short" prefix="" threshold="0"></relative-time>'
      if ('CustomElements' in window) {
        window.CustomElements.upgradeSubtree(root)
      }

      await Promise.resolve()
      assert.match(root.children[0].shadowRoot.textContent, /^\d{1,2} (\w+([+-]\d+)?)$/)
      assert.equal(root.children[0].shadowRoot.textContent, '0 GMT+4')
    })

    test('updates time zone when the `time-zone-name` attribute changes', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('lang', 'en-US')
      el.setAttribute('datetime', '1970-01-01T00:00:00.000-08:00')
      el.setAttribute('day', 'numeric')
      el.setAttribute('month', 'numeric')
      el.setAttribute('time-zone-name', 'short')
      el.setAttribute('threshold', '0')
      el.setAttribute('prefix', '')

      fixture.appendChild(el)
      await Promise.resolve()
      assert.equal(el.shadowRoot.textContent, '1/1/1970, GMT+4')

      el.setAttribute('time-zone-name', 'long')

      await Promise.resolve()
      assert.equal(el.shadowRoot.textContent, '1/1/1970, Gulf Standard Time')
    })
  })

  suite('relative-time-updated event', () => {
    test('dispatches a bubbling+composed relative-time-updated event on each update', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '1970-01-01T00:00:00.000-08:00')
      let event
      el.addEventListener('relative-time-updated', e => (event = e))
      await Promise.resolve()
      assert.instanceOf(event, RelativeTimeUpdatedEvent)
      assert.propertyVal(event, 'composed', true)
      assert.propertyVal(event, 'bubbles', true)
    })

    test('event contains oldText, newText, oldTitle, newTitle properties', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '1970-01-01T00:00:00.000-08:00')
      let event
      el.addEventListener('relative-time-updated', e => (event = e))
      await Promise.resolve()
      assert.propertyVal(event, 'oldText', '')
      assert.propertyVal(event, 'newText', 'on Jan 1, 1970')
      assert.propertyVal(event, 'oldTitle', '')
      assert.propertyVal(event, 'newTitle', 'Jan 1, 1970, 12:00 PM GMT+4')
      el.setAttribute('datetime', '1970-01-01T01:00:00.000-08:00')
      await Promise.resolve()
      assert.propertyVal(event, 'oldText', 'on Jan 1, 1970')
      assert.propertyVal(event, 'newText', 'on Jan 1, 1970')
      assert.propertyVal(event, 'oldTitle', 'Jan 1, 1970, 12:00 PM GMT+4')
      assert.propertyVal(event, 'newTitle', 'Jan 1, 1970, 1:00 PM GMT+4')
    })

    test('allows binding of `onrelativetimeupdated` property', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '1970-01-01T00:00:00.000-08:00')
      let event
      el.onRelativeTimeUpdated = e => (event = e)
      await Promise.resolve()
      assert.instanceOf(event, RelativeTimeUpdatedEvent)
    })

    test('unbinds old `onRelativeTimeUpdated` property values', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '1970-01-01T00:00:00.000-08:00')
      let called = false
      const fn = () => (called = true)
      el.onRelativeTimeUpdated = fn
      assert.equal(el.onRelativeTimeUpdated, fn)
      el.onRelativeTimeUpdated = null
      assert.equal(el.onRelativeTimeUpdated, null)
      await Promise.resolve()
      assert.equal(called, false, 'onRelativeTimeUpdated was called but should not have been')
    })

    test('only binds function event listeners on `onRelativeTimeUpdated`', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '1970-01-01T00:00:00.000-08:00')
      let called = false
      const listenerObject = {
        handleEvent() {
          called = true
        },
      }
      el.onRelativeTimeUpdated = listenerObject
      assert.equal(el.onRelativeTimeUpdated, listenerObject)
      await Promise.resolve()
      assert.equal(called, false, 'onRelativeTimeUpdated was called but should not have been')
    })

    test('calling stopImmediatePropagation() effects onRelativeTimeUpdated property', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '1970-01-01T00:00:00.000-08:00')
      let called = false
      el.addEventListener('relative-time-updated', e => {
        e.stopImmediatePropagation()
      })
      el.onRelativeTimeUpdated = () => (called = true)
      await Promise.resolve()
      assert.equal(called, false, 'onRelativeTimeUpdated was called but should not have been')
    })
  })

  suite('table tests', function () {
    const referenceDate = '2022-10-24T14:46:00.000Z'
    const tests = new Set([
      // Same as the current time
      {
        datetime: '2022-10-24T14:46:00.000Z',
        tense: 'future',
        format: 'relative',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:46:00.000Z',
        tense: 'past',
        format: 'relative',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:46:00.000Z',
        format: 'relative',
        formatStyle: 'narrow',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:46:00.000Z',
        format: 'relative',
        precision: 'hour',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:46:00.000Z',
        format: 'relative',
        threshold: 'PT0S',
        expected: 'on Oct 24',
      },
      {
        datetime: '2022-10-24T14:46:00.000Z',
        format: 'datetime',
        expected: 'Mon, Oct 24',
      },
      {
        datetime: '2022-10-24T14:46:00.000Z',
        format: 'datetime',
        weekday: '',
        month: '',
        expected: '24',
      },
      {
        datetime: '2022-10-24T14:46:00.000Z',
        format: 'duration',
        expected: '0 seconds',
      },
      {
        datetime: '2022-10-24T14:46:00.000Z',
        format: 'duration',
        precision: 'minute',
        expected: '0 minutes',
      },
      {
        datetime: '2022-10-24T14:46:00.000Z',
        format: 'duration',
        precision: 'day',
        expected: '0 days',
      },

      // A few seconds in the future
      {
        datetime: '2022-10-24T14:46:08.000Z',
        tense: 'future',
        format: 'relative',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:46:08.000Z',
        tense: 'past',
        format: 'relative',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:46:08.000Z',
        format: 'relative',
        formatStyle: 'narrow',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:46:08.000Z',
        format: 'relative',
        precision: 'hour',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:46:08.000Z',
        format: 'relative',
        threshold: 'PT0S',
        expected: 'on Oct 24',
      },
      {
        datetime: '2022-10-24T14:46:08.000Z',
        format: 'datetime',
        expected: 'Mon, Oct 24',
      },
      {
        datetime: '2022-10-24T14:46:00.000Z',
        format: 'datetime',
        weekday: '',
        month: '',
        expected: '24',
      },
      {
        datetime: '2022-10-24T14:46:08.000Z',
        format: 'duration',
        expected: '8 seconds',
      },
      {
        datetime: '2022-10-24T14:46:08.000Z',
        format: 'duration',
        precision: 'minute',
        expected: '0 minutes',
      },
      {
        datetime: '2022-10-24T14:46:08.000Z',
        format: 'duration',
        precision: 'day',
        expected: '0 days',
      },
      {
        datetime: '2022-10-24T14:46:08.000Z',
        format: 'duration',
        tense: 'future',
        expected: '8 seconds',
      },
      {
        datetime: '2022-10-24T14:46:08.000Z',
        format: 'duration',
        tense: 'past',
        expected: '0 seconds',
      },

      // 50 seconds in the future
      {
        datetime: '2022-10-24T14:46:50.000Z',
        tense: 'future',
        format: 'relative',
        expected: 'in 50 seconds',
      },
      {
        datetime: '2022-10-24T14:46:50.000Z',
        tense: 'past',
        format: 'relative',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:46:50.000Z',
        format: 'relative',
        formatStyle: 'narrow',
        expected: 'in 50s',
      },
      {
        datetime: '2022-10-24T14:46:50.000Z',
        format: 'relative',
        precision: 'minute',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:46:50.000Z',
        format: 'relative',
        precision: 'day',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:46:50.000Z',
        format: 'relative',
        threshold: 'PT0S',
        expected: 'on Oct 24',
      },
      {
        datetime: '2022-10-24T14:46:50.000Z',
        format: 'datetime',
        expected: 'Mon, Oct 24',
      },
      {
        datetime: '2022-10-24T14:46:50.000Z',
        format: 'datetime',
        weekday: '',
        month: '',
        expected: '24',
      },
      {
        datetime: '2022-10-24T14:46:50.000Z',
        format: 'duration',
        expected: '50 seconds',
      },
      {
        datetime: '2022-10-24T14:46:50.000Z',
        format: 'duration',
        precision: 'minute',
        expected: '0 minutes',
      },
      {
        datetime: '2022-10-24T14:46:50.000Z',
        format: 'duration',
        precision: 'day',
        expected: '0 days',
      },
      {
        datetime: '2022-10-24T14:46:50.000Z',
        format: 'duration',
        tense: 'future',
        expected: '50 seconds',
      },
      {
        datetime: '2022-10-24T14:46:50.000Z',
        format: 'duration',
        tense: 'past',
        expected: '0 seconds',
      },

      // 90 seconds in the future
      {
        datetime: '2022-10-24T14:47:30.000Z',
        tense: 'future',
        format: 'relative',
        expected: 'in 1 minute',
      },
      {
        datetime: '2022-10-24T14:47:30.000Z',
        tense: 'past',
        format: 'relative',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:47:30.000Z',
        format: 'relative',
        formatStyle: 'narrow',
        expected: 'in 1m',
      },
      {
        datetime: '2022-10-24T14:47:30.000Z',
        format: 'relative',
        precision: 'hour',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:47:30.000Z',
        format: 'relative',
        threshold: 'PT0S',
        expected: 'on Oct 24',
      },
      {
        datetime: '2022-10-24T14:47:30.000Z',
        format: 'datetime',
        expected: 'Mon, Oct 24',
      },
      {
        datetime: '2022-10-24T14:47:30.000Z',
        format: 'datetime',
        weekday: '',
        month: '',
        expected: '24',
      },
      {
        datetime: '2022-10-24T14:47:30.000Z',
        format: 'duration',
        expected: '1 minute, 30 seconds',
      },
      {
        datetime: '2022-10-24T14:47:30.000Z',
        format: 'duration',
        precision: 'minute',
        expected: '1 minute',
      },
      {
        datetime: '2022-10-24T14:47:30.000Z',
        format: 'duration',
        precision: 'day',
        expected: '0 days',
      },
      {
        datetime: '2022-10-24T14:47:30.000Z',
        format: 'duration',
        tense: 'future',
        expected: '1 minute, 30 seconds',
      },
      {
        datetime: '2022-10-24T14:47:30.000Z',
        format: 'duration',
        tense: 'past',
        expected: '0 seconds',
      },

      // 20 days in the future
      {
        datetime: '2022-11-13T15:46:00.000Z',
        tense: 'future',
        format: 'relative',
        expected: 'in 3 weeks',
      },
      {
        datetime: '2022-11-13T15:46:00.000Z',
        tense: 'past',
        format: 'relative',
        expected: 'now',
      },
      {
        datetime: '2022-11-13T15:46:00.000Z',
        format: 'relative',
        formatStyle: 'narrow',
        expected: 'in 3w',
      },
      {
        datetime: '2022-11-13T15:46:00.000Z',
        format: 'relative',
        precision: 'hour',
        expected: 'in 3 weeks',
      },
      {
        datetime: '2022-11-13T15:46:00.000Z',
        format: 'relative',
        precision: 'month',
        expected: 'now',
      },
      {
        datetime: '2022-11-13T15:46:00.000Z',
        format: 'relative',
        threshold: 'PT0S',
        expected: 'on Nov 13',
      },
      {
        datetime: '2022-11-13T15:46:00.000Z',
        format: 'datetime',
        expected: 'Sun, Nov 13',
      },
      {
        datetime: '2022-11-13T15:46:00.000Z',
        format: 'datetime',
        weekday: '',
        month: '',
        expected: '13',
      },
      {
        datetime: '2022-11-13T15:46:00.000Z',
        format: 'duration',
        expected: '20 days, 1 hour',
      },
      {
        datetime: '2022-11-13T15:46:00.000Z',
        format: 'duration',
        precision: 'minute',
        expected: '20 days, 1 hour',
      },
      {
        datetime: '2022-11-13T15:46:00.000Z',
        format: 'duration',
        precision: 'day',
        expected: '20 days',
      },
      {
        datetime: '2022-11-13T15:46:00.000Z',
        format: 'duration',
        tense: 'future',
        expected: '20 days, 1 hour',
      },
      {
        datetime: '2022-11-13T15:46:00.000Z',
        format: 'duration',
        tense: 'past',
        expected: '0 seconds',
      },

      // 40 days in the future
      {
        datetime: '2022-12-03T15:46:00.000Z',
        tense: 'future',
        format: 'relative',
        expected: 'in 2 months',
      },
      {
        datetime: '2022-12-03T15:46:00.000Z',
        tense: 'past',
        format: 'relative',
        expected: 'now',
      },
      {
        datetime: '2022-12-03T15:46:00.000Z',
        format: 'relative',
        formatStyle: 'narrow',
        expected: 'on Dec 3',
      },
      {
        datetime: '2022-12-03T15:46:00.000Z',
        format: 'relative',
        precision: 'hour',
        expected: 'on Dec 3',
      },
      {
        datetime: '2022-12-03T15:46:00.000Z',
        format: 'relative',
        threshold: 'PT0S',
        expected: 'on Dec 3',
      },
      {
        datetime: '2022-12-03T15:46:00.000Z',
        format: 'datetime',
        expected: 'Sat, Dec 3',
      },
      {
        datetime: '2022-12-03T15:46:00.000Z',
        format: 'datetime',
        weekday: '',
        month: '',
        expected: '3',
      },
      {
        datetime: '2022-12-03T15:46:00.000Z',
        format: 'duration',
        expected: '1 month, 10 days, 1 hour',
      },
      {
        datetime: '2022-12-03T15:46:00.000Z',
        format: 'duration',
        precision: 'minute',
        expected: '1 month, 10 days, 1 hour',
      },
      {
        datetime: '2022-12-03T15:46:00.000Z',
        format: 'duration',
        precision: 'day',
        expected: '1 month, 10 days',
      },
      {
        datetime: '2022-12-03T15:46:00.000Z',
        format: 'duration',
        tense: 'future',
        expected: '1 month, 10 days, 1 hour',
      },
      {
        datetime: '2022-12-03T15:46:00.000Z',
        format: 'duration',
        tense: 'past',
        expected: '0 seconds',
      },

      // 2 years in the future
      {
        datetime: '2024-10-24T14:46:00.000Z',
        tense: 'future',
        format: 'relative',
        expected: 'in 2 years',
      },
      {
        datetime: '2024-10-24T14:46:00.000Z',
        tense: 'past',
        format: 'relative',
        expected: 'now',
      },
      {
        datetime: '2024-10-24T14:46:00.000Z',
        format: 'relative',
        formatStyle: 'narrow',
        expected: 'on Oct 24, 2024',
      },
      {
        datetime: '2024-10-24T14:46:00.000Z',
        format: 'relative',
        precision: 'hour',
        expected: 'on Oct 24, 2024',
      },
      {
        datetime: '2024-10-24T14:46:00.000Z',
        format: 'relative',
        threshold: 'PT0S',
        expected: 'on Oct 24, 2024',
      },
      {
        datetime: '2024-10-24T14:46:00.000Z',
        format: 'datetime',
        expected: 'Thu, Oct 24, 2024',
      },
      {
        datetime: '2024-10-24T14:46:00.000Z',
        format: 'datetime',
        weekday: '',
        month: '',
        expected: '2024 (day: 24)',
      },
      {
        datetime: '2024-10-24T14:46:00.000Z',
        format: 'duration',
        expected: '2 years, 11 days',
      },
      {
        datetime: '2024-10-24T14:46:00.000Z',
        format: 'duration',
        precision: 'year',
        expected: '2 years',
      },
      {
        datetime: '2024-10-24T14:46:00.000Z',
        format: 'duration',
        precision: 'minute',
        expected: '2 years, 11 days',
      },
      {
        datetime: '2024-10-24T14:46:00.000Z',
        format: 'duration',
        precision: 'day',
        expected: '2 years, 11 days',
      },
      {
        datetime: '2024-10-24T14:46:00.000Z',
        format: 'duration',
        tense: 'future',
        expected: '2 years, 11 days',
      },
      {
        datetime: '2024-10-24T14:46:00.000Z',
        format: 'duration',
        tense: 'past',
        expected: '0 seconds',
      },

      // A few seconds in the past
      {
        datetime: '2022-10-24T14:45:52.000Z',
        tense: 'future',
        format: 'relative',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:45:52.000Z',
        tense: 'past',
        format: 'relative',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:45:52.000Z',
        format: 'relative',
        formatStyle: 'narrow',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:45:52.000Z',
        format: 'relative',
        precision: 'hour',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:45:52.000Z',
        format: 'relative',
        threshold: 'PT0S',
        expected: 'on Oct 24',
      },
      {
        datetime: '2022-10-24T14:45:52.000Z',
        format: 'datetime',
        expected: 'Mon, Oct 24',
      },
      {
        datetime: '2022-10-24T14:45:52.000Z',
        format: 'datetime',
        weekday: '',
        month: '',
        expected: '24',
      },
      {
        datetime: '2022-10-24T14:45:52.000Z',
        format: 'duration',
        expected: '8 seconds',
      },
      {
        datetime: '2022-10-24T14:45:52.000Z',
        format: 'duration',
        precision: 'minute',
        expected: '0 minutes',
      },
      {
        datetime: '2022-10-24T14:45:52.000Z',
        format: 'duration',
        precision: 'day',
        expected: '0 days',
      },
      {
        datetime: '2022-10-24T14:45:52.000Z',
        format: 'duration',
        tense: 'future',
        expected: '0 seconds',
      },
      {
        datetime: '2022-10-24T14:45:52.000Z',
        format: 'duration',
        tense: 'past',
        expected: '8 seconds',
      },

      // 50 seconds in the past
      {
        datetime: '2022-10-24T14:45:10.000Z',
        tense: 'future',
        format: 'relative',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:45:10.000Z',
        tense: 'past',
        format: 'relative',
        expected: '50 seconds ago',
      },
      {
        datetime: '2022-10-24T14:45:10.000Z',
        format: 'relative',
        formatStyle: 'narrow',
        expected: '50s ago',
      },
      {
        datetime: '2022-10-24T14:45:10.000Z',
        format: 'relative',
        precision: 'hour',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:45:10.000Z',
        format: 'relative',
        precision: 'day',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:45:10.000Z',
        format: 'relative',
        threshold: 'PT0S',
        expected: 'on Oct 24',
      },
      {
        datetime: '2022-10-24T14:45:10.000Z',
        format: 'datetime',
        expected: 'Mon, Oct 24',
      },
      {
        datetime: '2022-10-24T14:45:10.000Z',
        format: 'datetime',
        weekday: '',
        month: '',
        expected: '24',
      },
      {
        datetime: '2022-10-24T14:45:10.000Z',
        format: 'duration',
        expected: '50 seconds',
      },
      {
        datetime: '2022-10-24T14:45:10.000Z',
        format: 'duration',
        precision: 'minute',
        expected: '0 minutes',
      },
      {
        datetime: '2022-10-24T14:45:10.000Z',
        format: 'duration',
        precision: 'day',
        expected: '0 days',
      },
      {
        datetime: '2022-10-24T14:45:10.000Z',
        format: 'duration',
        tense: 'future',
        expected: '0 seconds',
      },
      {
        datetime: '2022-10-24T14:45:10.000Z',
        format: 'duration',
        tense: 'past',
        expected: '50 seconds',
      },

      // 90 seconds in the past
      {
        datetime: '2022-10-24T14:44:30.000Z',
        tense: 'future',
        format: 'relative',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:44:30.000Z',
        tense: 'past',
        format: 'relative',
        expected: '1 minute ago',
      },
      {
        datetime: '2022-10-24T14:44:30.000Z',
        format: 'relative',
        formatStyle: 'narrow',
        expected: '1m ago',
      },
      {
        datetime: '2022-10-24T14:44:30.000Z',
        format: 'relative',
        precision: 'hour',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T14:44:30.000Z',
        format: 'relative',
        threshold: 'PT0S',
        expected: 'on Oct 24',
      },
      {
        datetime: '2022-10-24T14:44:30.000Z',
        format: 'datetime',
        expected: 'Mon, Oct 24',
      },
      {
        datetime: '2022-10-24T14:44:30.000Z',
        format: 'datetime',
        weekday: '',
        month: '',
        expected: '24',
      },
      {
        datetime: '2022-10-24T14:44:30.000Z',
        format: 'duration',
        expected: '1 minute, 30 seconds',
      },
      {
        datetime: '2022-10-24T14:44:30.000Z',
        format: 'duration',
        precision: 'minute',
        expected: '1 minute',
      },
      {
        datetime: '2022-10-24T14:44:30.000Z',
        format: 'duration',
        precision: 'day',
        expected: '0 days',
      },
      {
        datetime: '2022-10-24T14:44:30.000Z',
        format: 'duration',
        tense: 'future',
        expected: '0 seconds',
      },
      {
        datetime: '2022-10-24T14:44:30.000Z',
        format: 'duration',
        tense: 'past',
        expected: '1 minute, 30 seconds',
      },

      // 20 days in the past
      {
        datetime: '2022-10-04T14:46:00.000Z',
        tense: 'future',
        format: 'relative',
        expected: 'now',
      },
      {
        datetime: '2022-10-04T14:46:00.000Z',
        tense: 'past',
        format: 'relative',
        expected: '3 weeks ago',
      },
      {
        datetime: '2022-10-04T14:46:00.000Z',
        format: 'relative',
        formatStyle: 'narrow',
        expected: '3w ago',
      },
      {
        datetime: '2022-10-04T14:46:00.000Z',
        format: 'relative',
        precision: 'hour',
        expected: '3 weeks ago',
      },
      {
        datetime: '2022-10-04T14:46:00.000Z',
        format: 'relative',
        precision: 'month',
        expected: 'now',
      },
      {
        datetime: '2022-10-04T14:46:00.000Z',
        format: 'relative',
        threshold: 'PT0S',
        expected: 'on Oct 4',
      },
      {
        datetime: '2022-10-04T14:46:00.000Z',
        format: 'datetime',
        expected: 'Tue, Oct 4',
      },
      {
        datetime: '2022-10-04T14:46:00.000Z',
        format: 'datetime',
        weekday: '',
        month: '',
        expected: '4',
      },
      {
        datetime: '2022-10-04T14:46:00.000Z',
        format: 'duration',
        expected: '20 days',
      },
      {
        datetime: '2022-10-04T14:46:00.000Z',
        format: 'duration',
        precision: 'minute',
        expected: '20 days',
      },
      {
        datetime: '2022-10-04T14:46:00.000Z',
        format: 'duration',
        precision: 'day',
        expected: '20 days',
      },
      {
        datetime: '2022-10-04T14:46:00.000Z',
        format: 'duration',
        tense: 'future',
        expected: '0 seconds',
      },
      {
        datetime: '2022-10-04T14:46:00.000Z',
        format: 'duration',
        tense: 'past',
        expected: '20 days',
      },

      // 40 days in the past
      {
        datetime: '2022-09-14T14:46:00.000Z',
        tense: 'future',
        format: 'relative',
        expected: 'now',
      },
      {
        datetime: '2022-09-14T14:46:00.000Z',
        tense: 'past',
        format: 'relative',
        expected: 'last month',
      },
      {
        datetime: '2022-09-14T14:46:00.000Z',
        format: 'relative',
        formatStyle: 'narrow',
        expected: 'on Sep 14',
      },
      {
        datetime: '2022-09-14T14:46:00.000Z',
        format: 'relative',
        precision: 'hour',
        expected: 'on Sep 14',
      },
      {
        datetime: '2022-09-14T14:46:00.000Z',
        format: 'relative',
        threshold: 'PT0S',
        expected: 'on Sep 14',
      },
      {
        datetime: '2022-09-14T14:46:00.000Z',
        format: 'datetime',
        expected: 'Wed, Sep 14',
      },
      {
        datetime: '2022-09-14T14:46:00.000Z',
        format: 'datetime',
        weekday: '',
        month: '',
        expected: '14',
      },
      {
        datetime: '2022-09-14T14:46:00.000Z',
        format: 'duration',
        expected: '1 month, 10 days',
      },
      {
        datetime: '2022-09-14T14:46:00.000Z',
        format: 'duration',
        precision: 'minute',
        expected: '1 month, 10 days',
      },
      {
        datetime: '2022-09-14T14:46:00.000Z',
        format: 'duration',
        precision: 'day',
        expected: '1 month, 10 days',
      },
      {
        datetime: '2022-09-14T14:46:00.000Z',
        format: 'duration',
        tense: 'future',
        expected: '0 seconds',
      },
      {
        datetime: '2022-09-14T14:46:00.000Z',
        format: 'duration',
        tense: 'past',
        expected: '1 month, 10 days',
      },

      // 2 years in the past
      {
        datetime: '2020-10-24T14:46:00.000Z',
        tense: 'future',
        format: 'relative',
        expected: 'now',
      },
      {
        datetime: '2020-10-24T14:46:00.000Z',
        tense: 'past',
        format: 'relative',
        expected: '2 years ago',
      },
      {
        datetime: '2020-10-24T14:46:00.000Z',
        format: 'relative',
        formatStyle: 'narrow',
        expected: 'on Oct 24, 2020',
      },
      {
        datetime: '2020-10-24T14:46:00.000Z',
        format: 'relative',
        precision: 'hour',
        expected: 'on Oct 24, 2020',
      },
      {
        datetime: '2020-10-24T14:46:00.000Z',
        format: 'relative',
        threshold: 'PT0S',
        expected: 'on Oct 24, 2020',
      },
      {
        datetime: '2020-10-24T14:46:00.000Z',
        format: 'datetime',
        expected: 'Sat, Oct 24, 2020',
      },
      {
        datetime: '2020-10-24T14:46:00.000Z',
        format: 'datetime',
        weekday: '',
        month: '',
        expected: '2020 (day: 24)',
      },
      {
        datetime: '2020-10-24T14:46:00.000Z',
        format: 'duration',
        expected: '2 years, 10 days',
      },
      {
        datetime: '2020-10-24T14:46:00.000Z',
        format: 'duration',
        precision: 'minute',
        expected: '2 years, 10 days',
      },
      {
        datetime: '2020-10-24T14:46:00.000Z',
        format: 'duration',
        precision: 'day',
        expected: '2 years, 10 days',
      },
      {
        datetime: '2020-10-24T14:46:00.000Z',
        format: 'duration',
        tense: 'future',
        expected: '0 seconds',
      },
      {
        datetime: '2020-10-24T14:46:00.000Z',
        format: 'duration',
        tense: 'past',
        expected: '2 years, 10 days',
      },
      {
        reference: '2023-03-23T12:03:00.000Z',
        datetime: '2023-03-21T16:03:00.000Z',
        format: 'relative',
        tense: 'past',
        expected: '2 days ago',
      },
    ])

    for (const {
      datetime,
      expected,
      tense,
      format,
      formatStyle,
      threshold,
      precision = '',
      weekday,
      month,
      lang = 'en',
      reference = referenceDate,
    } of tests) {
      const attrs = Object.entries({
        datetime,
        tense,
        format,
        formatStyle,
        precision,
      }).map(([k, v]) => (v ? `${k}="${v}"` : ''))
      test(`<relative-time ${attrs.join(' ')}> => ${expected}`, async () => {
        freezeTime(new Date(reference))
        const time = document.createElement('relative-time')
        time.setAttribute('datetime', datetime)
        if (tense) time.setAttribute('tense', tense)
        if (format) time.setAttribute('format', format)
        if (threshold) time.setAttribute('threshold', threshold)
        if (precision) time.setAttribute('precision', precision)
        if (weekday != null) time.setAttribute('weekday', weekday)
        if (month != null) time.setAttribute('month', month)
        if (lang) time.setAttribute('lang', lang)
        if (formatStyle) time.formatStyle = formatStyle
        await Promise.resolve()
        assert.equal(time.shadowRoot.textContent, expected)
      })
    }
  })

  suite('experimental: [data-prefers-absolute-time]', async () => {
    teardown(() => {
      document.documentElement.removeAttribute('data-prefers-absolute-time')
      document.body.removeAttribute('data-prefers-absolute-time')
    })
    test('formats with absolute time when data-prefers-absolute-time="true"', async () => {
      document.documentElement.setAttribute('data-prefers-absolute-time', 'true')
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '2022-01-01T12:00:00.000Z')
      await Promise.resolve()

      assert.match(el.shadowRoot.textContent, /[A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2} (AM|PM)/)
    })

    test('does not format with absolute time when format is elapsed or duration', async () => {
      document.documentElement.setAttribute('data-prefers-absolute-time', 'true')
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '2022-01-01T12:00:00.000Z')
      el.setAttribute('format', 'elapsed')
      await Promise.resolve()

      assert.notMatch(el.shadowRoot.textContent, /[A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2} (AM|PM)/)
    })

    test('does not format with absolute time when data-prefers-absolute-time="false"', async () => {
      document.documentElement.setAttribute('data-prefers-absolute-time', 'false')
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', new Date(Date.now() - 3 * 60 * 60 * 24 * 1000).toISOString())
      await Promise.resolve()

      assert.equal(el.shadowRoot.textContent, '3 days ago')
    })

    test('does not format with absolute time when data-prefers-absolute-time attribute is not set', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', new Date(Date.now() - 3 * 60 * 60 * 24 * 1000).toISOString())
      await Promise.resolve()

      assert.equal(el.shadowRoot.textContent, '3 days ago')
    })

    test('supports data-prefers-absolute-time="true" on body element too', async () => {
      document.body.setAttribute('data-prefers-absolute-time', 'true')
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '2022-01-01T12:00:00.000Z')
      await Promise.resolve()

      assert.match(el.shadowRoot.textContent, /[A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2} (AM|PM)/)
    })

    test('formats today dates with "Today" text', async () => {
      freezeTime(new Date('2023-01-15T17:00:00.000Z'))

      document.documentElement.setAttribute('data-prefers-absolute-time', 'true')
      const el = document.createElement('relative-time')
      el.setAttribute('lang', 'en-US')
      el.setAttribute('time-zone', 'America/New_York')

      el.setAttribute('datetime', '2023-01-15T17:00:00.000Z')
      await Promise.resolve()

      assert.equal(el.shadowRoot.textContent, 'Today 12:00 PM EST')
    })

    test('formats current year dates without year', async () => {
      freezeTime(new Date('2023-06-15T12:00:00.000Z'))

      document.documentElement.setAttribute('data-prefers-absolute-time', 'true')
      const el = document.createElement('relative-time')
      el.setAttribute('lang', 'en-US')
      el.setAttribute('time-zone', 'America/New_York')
      el.setAttribute('datetime', '2023-03-10T18:00:00.000Z')
      await Promise.resolve()

      assert.equal(el.shadowRoot.textContent, 'Mar 10, 1:00 PM EST')
    })

    test('formats different year dates as full date', async () => {
      freezeTime(new Date('2023-06-15T12:00:00.000Z'))

      document.documentElement.setAttribute('data-prefers-absolute-time', 'true')
      const el = document.createElement('relative-time')
      el.setAttribute('lang', 'en-US')
      el.setAttribute('time-zone', 'America/New_York')
      el.setAttribute('datetime', '2022-03-10T18:00:00.000Z')
      await Promise.resolve()

      assert.equal(el.shadowRoot.textContent, 'Mar 10, 2022, 1:00 PM EST')
    })

    test('respects locale formatting', async () => {
      freezeTime(new Date('2023-01-15T17:00:00.000Z'))

      document.documentElement.setAttribute('data-prefers-absolute-time', 'true')
      const el = document.createElement('relative-time')
      el.setAttribute('lang', 'es-ES')
      el.setAttribute('time-zone', 'Europe/Madrid')
      el.setAttribute('hour-cycle', 'h23')

      el.setAttribute('datetime', '2023-01-15T17:00:00.000Z')
      await Promise.resolve()

      // Spanish formatting - "hoy" = "today", 24-hour format
      assert.equal(el.shadowRoot.textContent, 'Hoy 18:00 CET')
    })

    test('uses element time-zone attribute', async () => {
      freezeTime(new Date('2023-01-15T17:00:00.000Z'))

      document.documentElement.setAttribute('data-prefers-absolute-time', 'true')
      const el = document.createElement('relative-time')
      el.setAttribute('lang', 'en-US')
      el.setAttribute('time-zone', 'Europe/Paris')
      el.setAttribute('datetime', '2023-01-15T17:00:00.000Z')
      await Promise.resolve()

      assert.equal(el.shadowRoot.textContent, 'Today 6:00 PM GMT+1')
    })

    suite('format exclusions', function () {
      test('does not activate for format="duration"', async () => {
        freezeTime(new Date('2023-01-15T17:00:00.000Z'))
        document.documentElement.setAttribute('data-prefers-absolute-time', 'true')

        const el = document.createElement('relative-time')
        el.setAttribute('lang', 'en-US')
        el.setAttribute('datetime', '2023-01-15T16:00:00.000Z')
        el.setAttribute('format', 'duration')
        await Promise.resolve()

        assert.equal(el.shadowRoot.textContent, '1 hour')
      })

      test('does not activate for format="elapsed"', async () => {
        freezeTime(new Date('2023-01-15T17:00:00.000Z'))
        document.documentElement.setAttribute('data-prefers-absolute-time', 'true')

        const el = document.createElement('relative-time')
        el.setAttribute('lang', 'en-US')
        el.setAttribute('datetime', '2023-01-15T16:00:00.000Z')
        el.setAttribute('format', 'elapsed')
        await Promise.resolve()

        assert.equal(el.shadowRoot.textContent, '1h')
      })

      test('activates for format="micro"', async () => {
        freezeTime(new Date('2023-01-15T17:00:00.000Z'))
        document.documentElement.setAttribute('data-prefers-absolute-time', 'true')

        const el = document.createElement('relative-time')
        el.setAttribute('lang', 'en-US')
        el.setAttribute('time-zone', 'GMT')
        el.setAttribute('datetime', '2023-01-15T16:00:00.000Z')
        el.setAttribute('format', 'micro')
        await Promise.resolve()

        assert.equal(el.shadowRoot.textContent, 'Today 4:00 PM UTC')
      })

      test('does not observe old format="micro" absolute-time preference output', async () => {
        freezeTime(new Date('2023-01-15T17:00:00.000Z'))
        document.documentElement.setAttribute('data-prefers-absolute-time', 'true')
        const originalSetTimeout = window.setTimeout
        const delays = []
        globalThis.setTimeout = window.setTimeout = function (_, ms) {
          delays.push(ms)
          return 1
        }
        try {
          const el = document.createElement('relative-time')
          el.setAttribute('lang', 'en-US')
          el.setAttribute('time-zone', 'GMT')
          el.setAttribute('datetime', '2022-01-15T17:00:00.000Z')
          el.setAttribute('format', 'micro')
          await Promise.resolve()

          assert.equal(el.shadowRoot.textContent, 'Jan 15, 2022, 5:00 PM UTC')
          assert.empty(delays)
          el.disconnectedCallback()
        } finally {
          globalThis.setTimeout = window.setTimeout = originalSetTimeout
        }
      })

      test('format="micro" absolute-time preference output does not include tense phrasing', async () => {
        freezeTime(new Date('2023-01-15T17:00:00.000Z'))
        document.documentElement.setAttribute('data-prefers-absolute-time', 'true')

        const el = document.createElement('relative-time')
        el.setAttribute('lang', 'en-US')
        el.setAttribute('time-zone', 'GMT')
        el.setAttribute('datetime', '2023-01-15T16:00:00.000Z')
        el.setAttribute('format', 'micro')
        el.setAttribute('tense', 'past')
        await Promise.resolve()

        assert.equal(el.shadowRoot.textContent, 'Today 4:00 PM UTC')
      })

      test('activates for format="relative" (default)', async () => {
        freezeTime(new Date('2023-01-15T17:00:00.000Z'))
        document.documentElement.setAttribute('data-prefers-absolute-time', 'true')

        const el = document.createElement('relative-time')
        el.setAttribute('lang', 'en-US')
        el.setAttribute('time-zone', 'GMT')
        el.setAttribute('datetime', '2023-01-15T17:00:00.000Z')
        el.setAttribute('format', 'relative')
        await Promise.resolve()

        assert.equal(el.shadowRoot.textContent, 'Today 5:00 PM UTC')
      })

      test('activates for format="auto"', async () => {
        freezeTime(new Date('2023-01-15T17:00:00.000Z'))
        document.documentElement.setAttribute('data-prefers-absolute-time', 'true')

        const el = document.createElement('relative-time')
        el.setAttribute('lang', 'en-US')
        el.setAttribute('time-zone', 'UTC')
        el.setAttribute('datetime', '2023-01-15T17:00:00.000Z')
        el.setAttribute('format', 'auto')
        await Promise.resolve()

        assert.equal(el.shadowRoot.textContent, 'Today 5:00 PM UTC')
      })

      test('activates for format="datetime" if current day', async () => {
        freezeTime(new Date('2023-01-15T17:00:00.000Z'))
        document.documentElement.setAttribute('data-prefers-absolute-time', 'true')

        const el = document.createElement('relative-time')
        el.setAttribute('lang', 'en-US')
        el.setAttribute('time-zone', 'America/New_York')
        el.setAttribute('datetime', '2023-01-15T17:00:00.000Z')
        el.setAttribute('format', 'datetime')
        await Promise.resolve()

        assert.equal(el.shadowRoot.textContent, 'Today 12:00 PM EST')
      })

      test('activates for format="datetime" if current year but not today', async () => {
        freezeTime(new Date('2023-06-15T17:00:00.000Z'))
        document.documentElement.setAttribute('data-prefers-absolute-time', 'true')

        const el = document.createElement('relative-time')
        el.setAttribute('lang', 'en-US')
        el.setAttribute('time-zone', 'America/New_York')
        el.setAttribute('datetime', '2023-03-10T18:00:00.000Z') // 18:00 UTC = 1:00 PM EST
        el.setAttribute('format', 'datetime')
        await Promise.resolve()

        assert.equal(el.shadowRoot.textContent, 'Mar 10, 1:00 PM EST')
      })
    })
  })

  suite('[absolute-format="compact"]', function () {
    const todayDateTime = '2026-11-03T15:04:00.000Z'
    const yesterdayDateTime = '2026-11-02T15:04:00.000Z'
    const reference = '2026-11-03T16:04:00.000Z'
    const display = el => el.shadowRoot.textContent

    function render(attributes = {}, parent = fixture) {
      const el = document.createElement('relative-time')
      for (const [name, value] of Object.entries({
        lang: 'en-US',
        'time-zone': 'UTC',
        datetime: todayDateTime,
        format: 'datetime',
        'absolute-format': 'compact',
        ...attributes,
      })) {
        if (value !== undefined) el.setAttribute(name, value)
      }
      parent.append(el)
      return el
    }

    teardown(() => {
      document.documentElement.removeAttribute('data-prefers-absolute-time')
    })

    test('renders today with a time and other days with an unpadded date including the year', async () => {
      freezeTime(new Date(reference))
      const el = render()
      assert.equal(display(el), 'today at 3:04 PM')
      el.datetime = yesterdayDateTime
      await Promise.resolve()
      assert.equal(display(el), 'Nov 2, 2026')
      el.datetime = '2026-11-04T15:04:00.000Z'
      await Promise.resolve()
      assert.equal(display(el), 'Nov 4, 2026')
    })

    for (const preferenceTarget of ['documentElement', 'body']) {
      test(`uses the same preset when ${preferenceTarget} prefers absolute time`, async () => {
        freezeTime(new Date(reference))
        document[preferenceTarget].setAttribute('data-prefers-absolute-time', 'true')
        const el = render({format: 'relative'})
        assert.equal(display(el), 'today at 3:04 PM')
        el.datetime = yesterdayDateTime
        await Promise.resolve()
        assert.equal(display(el), 'Nov 2, 2026')
      })
    }

    test('only applies the preset after resolving the relative threshold and tense', async () => {
      freezeTime(new Date(reference))
      const el = render({format: 'relative'})
      assert.equal(display(el), '1 hour ago')
      el.threshold = 'PT30M'
      await Promise.resolve()
      assert.equal(display(el), 'today at 3:04 PM')
      el.tense = 'past'
      await Promise.resolve()
      assert.equal(display(el), '1 hour ago')
    })

    test('leaves duration and elapsed output unchanged even with the absolute preference', () => {
      freezeTime(new Date(reference))
      document.body.setAttribute('data-prefers-absolute-time', 'true')
      assert.equal(display(render({format: 'duration'})), '1 hour')
      assert.equal(display(render({format: 'elapsed'})), '1h')
    })

    test('leaves micro duration and tense output unchanged unless it resolves to absolute', async () => {
      freezeTime(new Date(reference))
      const el = render({format: 'micro'})
      assert.equal(display(el), '1h')
      el.tense = 'past'
      await Promise.resolve()
      assert.equal(display(el), '1h ago')
      document.body.setAttribute('data-prefers-absolute-time', 'true')
      el.update()
      assert.equal(display(el), 'today at 3:04 PM')
      document.body.removeAttribute('data-prefers-absolute-time')
      el.threshold = 'PT30M'
      await Promise.resolve()
      assert.equal(display(el), 'today at 3:04 PM')
    })

    test('updates when the property or attribute changes, and ignores empty and unknown values', async () => {
      freezeTime(new Date(reference))
      const el = render({'absolute-format': undefined})
      const original = display(el)
      assert.isUndefined(el.absoluteFormat)
      assert.notEqual(original, 'today at 3:04 PM')

      for (const value of ['', 'unknown']) {
        el.setAttribute('absolute-format', value)
        await Promise.resolve()
        assert.isUndefined(el.absoluteFormat)
        assert.equal(display(el), original)
      }

      el.absoluteFormat = 'compact'
      await Promise.resolve()
      assert.equal(el.getAttribute('absolute-format'), 'compact')
      assert.equal(display(el), 'today at 3:04 PM')
      el.removeAttribute('absolute-format')
      await Promise.resolve()
      assert.equal(display(el), original)

      el.setAttribute('absolute-format', 'compact')
      await Promise.resolve()
      assert.equal(el.absoluteFormat, 'compact')
      assert.equal(display(el), 'today at 3:04 PM')
      el.absoluteFormat = undefined
      await Promise.resolve()
      assert.isFalse(el.hasAttribute('absolute-format'))
      assert.equal(display(el), original)
    })

    test('overrides display options and hour cycle without changing the datetime or full title', async () => {
      freezeTime(new Date(reference))
      const parent = document.createElement('div')
      parent.setAttribute('hour-cycle', 'h23')
      fixture.append(parent)
      const el = render(
        {
          'absolute-format': undefined,
          prefix: 'Uploaded:',
          'format-style': 'long',
          weekday: 'long',
          day: '2-digit',
          month: 'long',
          year: '2-digit',
          hour: '2-digit',
          minute: 'numeric',
          second: 'numeric',
          'time-zone-name': 'long',
        },
        parent,
      )
      const original = display(el)
      const title = el.getAttribute('title')
      assert.match(original, /^Uploaded:.*November.*15:04:00/)
      assert.match(title, /Nov 3, 2026, 15:04 UTC/)
      el.absoluteFormat = 'compact'
      await Promise.resolve()
      assert.equal(display(el), 'today at 3:04 PM', 'overrides inherited hour cycle')
      el.setAttribute('hour-cycle', 'h23')
      await Promise.resolve()
      assert.equal(display(el), 'today at 3:04 PM', 'overrides explicit hour cycle')
      assert.equal(el.getAttribute('title'), title)
      assert.equal(el.getAttribute('datetime'), todayDateTime)

      el.datetime = yesterdayDateTime
      await Promise.resolve()
      assert.equal(display(el), 'Nov 2, 2026')
      el.datetime = todayDateTime
      el.absoluteFormat = undefined
      await Promise.resolve()
      assert.equal(display(el), original)
      assert.equal(el.getAttribute('title'), title)
    })

    test('preserves custom titles, no-title, and light DOM fallbacks for invalid dates', async () => {
      freezeTime(new Date(reference))
      const custom = render({title: 'Custom timestamp'})
      const suppressed = render({'no-title': ''})
      const invalid = render({datetime: 'Invalid', 'no-title': ''})
      invalid.textContent = 'Server timestamp'
      await Promise.resolve()

      assert.equal(display(custom), 'today at 3:04 PM')
      assert.equal(custom.title, 'Custom timestamp')
      assert.equal(display(suppressed), 'today at 3:04 PM')
      assert.isFalse(suppressed.hasAttribute('title'))
      assert.equal(display(invalid), 'Server timestamp')
      assert.isFalse(invalid.hasAttribute('title'))
    })

    test('uses the inherited display time zone rather than the browser or UTC day', async () => {
      freezeTime(new Date('2026-11-04T03:30:00.000Z'))
      const parent = document.createElement('div')
      parent.setAttribute('time-zone', 'America/New_York')
      fixture.append(parent)
      const el = render({'time-zone': undefined}, parent)
      assert.equal(display(el), 'today at 10:04 AM')
      el.setAttribute('time-zone', 'UTC')
      await Promise.resolve()
      assert.equal(display(el), 'Nov 3, 2026')
    })

    for (const [lang, separator, timePrefix] of [
      ['en-US', ' at '],
      ['en-GB', ' at '],
      ['de-DE', ' um '],
      ['fr-FR', ' à '],
      ['es-ES', ' a las '],
      ['ca-ES', ', a les '],
      ['ru-RU', ' в '],
      ['vi-VN', ' ', 'lúc '],
      ['ja-JP', ' '],
      ['zh-CN', ' '],
      ['zh-Hant-TW', ' '],
      ['ko-KR', ' '],
    ]) {
      test(`uses the date/time pattern or a safe fallback for ${lang}`, () => {
        freezeTime(new Date(reference))
        const today = new Intl.RelativeTimeFormat(lang, {numeric: 'auto'}).format(0, 'day')
        const time = new Intl.DateTimeFormat(lang, {
          timeZone: 'UTC',
          hourCycle: 'h12',
          hour: 'numeric',
          minute: '2-digit',
        }).format(new Date(todayDateTime))

        assert.equal(
          display(render({lang})),
          timePrefix ? `${timePrefix}${time}${separator}${today}` : `${today}${separator}${time}`,
        )
      })
    }

    test('preserves localized date order and digits', () => {
      freezeTime(new Date(reference))
      assert.equal(display(render({lang: 'ar-EG-u-nu-arab', datetime: yesterdayDateTime})), '٢ نوفمبر ٢٠٢٦')
    })

    for (const {
      reason,
      before,
      datetime,
      timeZone,
      after,
      initialText,
      updatedText,
      attributes,
      prefersAbsoluteTime,
      hourly,
    } of [
      {
        reason: 'today (less than a minute old) to a date at midnight',
        before: '2034-11-03T23:59:59.500Z',
        datetime: '2034-11-03T23:59:30.000Z',
        after: '2034-11-04T00:00:00.000Z',
        initialText: 'today at 11:59 PM',
        updatedText: 'Nov 3, 2034',
      },
      {
        reason: 'today (less than an hour old) to a date at midnight',
        before: '2035-11-03T23:59:30.000Z',
        datetime: '2035-11-03T23:45:00.000Z',
        after: '2035-11-04T00:00:00.000Z',
        initialText: 'today at 11:45 PM',
        updatedText: 'Nov 3, 2035',
      },
      {
        reason: 'today to a date at midnight with hourly updates',
        before: '2033-11-03T12:00:30.000Z',
        datetime: '2033-11-03T12:00:00.000Z',
        after: '2033-11-04T00:00:00.000Z',
        initialText: 'today at 12:00 PM',
        updatedText: 'Nov 3, 2033',
        hourly: true,
      },
      {
        reason: 'today (more than an hour old) to a date at midnight',
        before: '2036-11-03T23:59:30.000Z',
        datetime: '2036-11-03T15:04:00.000Z',
        after: '2036-11-04T00:00:00.000Z',
        initialText: 'today at 3:04 PM',
        updatedText: 'Nov 3, 2036',
      },
      {
        reason: 'a future date to today across New Year in the display zone',
        before: '2037-01-01T04:59:30.000Z',
        datetime: '2037-01-01T20:04:00.000Z',
        timeZone: 'America/New_York',
        after: '2037-01-01T05:00:00.000Z',
        initialText: 'Jan 1, 2037',
        updatedText: 'today at 3:04 PM',
      },
      {
        reason: 'a future date to today when a DST jump skips midnight',
        before: '2025-03-30T00:30:00.000Z',
        datetime: '2025-03-30T03:04:00.000Z',
        timeZone: 'America/Nuuk',
        after: '2025-03-30T01:00:00.000Z',
        initialText: 'Mar 30, 2025',
        updatedText: 'today at 2:04 AM',
      },
      {
        reason: 'a past date to today when Antarctica/Casey rolls back to the previous day',
        before: '2010-03-04T14:30:00.000Z',
        datetime: '2010-03-04T12:04:00.000Z',
        timeZone: 'Antarctica/Casey',
        after: '2010-03-04T15:00:00.000Z',
        initialText: 'Mar 4, 2010',
        updatedText: 'today at 11:04 PM',
      },
      {
        reason: 'compact absolute text back to micro duration at its threshold',
        before: '2038-11-03T16:00:00.000Z',
        datetime: '2038-11-03T16:01:02.000Z',
        after: '2038-11-03T16:00:02.000Z',
        initialText: 'today at 4:01 PM',
        updatedText: '1m',
        attributes: {format: 'micro', threshold: 'PT1M'},
      },
      {
        reason: 'recent threshold-derived compact text to a date at midnight with hourly updates',
        before: '2039-11-03T12:00:30.000Z',
        datetime: '2039-11-03T12:00:00.000Z',
        after: '2039-11-04T00:00:00.000Z',
        initialText: 'today at 12:00 PM',
        updatedText: 'Nov 3, 2039',
        attributes: {format: 'relative', threshold: 'PT10S'},
        hourly: true,
      },
      {
        reason: 'a future datetime today to a date at midnight with hourly updates',
        before: '2040-11-03T12:00:00.000Z',
        datetime: '2040-11-03T12:00:30.000Z',
        after: '2040-11-04T00:00:00.000Z',
        initialText: 'today at 12:00 PM',
        updatedText: 'Nov 3, 2040',
        hourly: true,
      },
      {
        reason: 'a future preferred absolute time today to a date at midnight with hourly updates',
        before: '2041-11-03T12:00:00.000Z',
        datetime: '2041-11-03T12:30:00.000Z',
        after: '2041-11-04T00:00:00.000Z',
        initialText: 'today at 12:30 PM',
        updatedText: 'Nov 3, 2041',
        attributes: {format: 'relative'},
        prefersAbsoluteTime: true,
        hourly: true,
      },
      {
        reason: 'threshold-derived compact text to relative text at its threshold',
        before: '2042-11-03T12:00:00.000Z',
        datetime: '2042-11-03T12:10:10.000Z',
        after: '2042-11-03T12:01:00.000Z',
        initialText: 'today at 12:10 PM',
        updatedText: 'in 9 minutes',
        attributes: {format: 'relative', threshold: 'PT10M'},
      },
    ]) {
      test(`automatically updates ${reason}`, async () => {
        freezeTime(new Date(before))
        if (prefersAbsoluteTime) document.documentElement.setAttribute('data-prefers-absolute-time', 'true')
        const originalSetTimeout = window.setTimeout
        let tick
        let delay
        globalThis.setTimeout = window.setTimeout = function (callback, ms) {
          tick = callback
          delay = ms
          return 0
        }
        try {
          const el = render({datetime, 'time-zone': timeZone ?? 'UTC', ...attributes})
          await Promise.resolve()
          assert.equal(display(el), initialText)
          assert.isFunction(tick)
          if (hourly) {
            // Only the first delay comes from this element alone. Later ticks include other observed elements.
            assert.equal(delay, 60 * 60 * 1000)
            let now = Date.parse(before)
            while (now < Date.parse(after)) {
              const nextDelay = Math.min(60 * 60 * 1000, Date.parse(after) - now)
              assert.isAtMost(delay, 60 * 60 * 1000)
              now += nextDelay
              Date.now = () => now
              tick()
            }
          } else {
            assert.equal(delay, Date.parse(after) - Date.parse(before))
            Date.now = () => Date.parse(after)
            tick()
          }
          assert.equal(display(el), updatedText)
        } finally {
          globalThis.setTimeout = window.setTimeout = originalSetTimeout
        }
      })
    }
  })

  suite('[aria-hidden]', async () => {
    test('[aria-hidden="true"] applies to shadow root', async () => {
      const now = new Date().toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('datetime', now)
      time.setAttribute('aria-hidden', 'true')
      await Promise.resolve()

      const span = time.shadowRoot.querySelector('span')
      assert.equal(span.getAttribute('aria-hidden'), 'true')
    })

    test('[aria-hidden="false"] applies to shadow root', async () => {
      const now = new Date().toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('datetime', now)
      time.setAttribute('aria-hidden', 'false')
      await Promise.resolve()

      assert.isNull(time.shadowRoot.querySelector('[aria-hidden]'), 'Expected no aria-hidden to be present')
    })

    test('no aria-hidden applies to shadow root', async () => {
      const now = new Date().toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('datetime', now)
      await Promise.resolve()

      assert.isNull(time.shadowRoot.querySelector('[aria-hidden]'), 'Expected no aria-hidden to be present')
    })
  })

  suite('[part]', () => {
    test('shadow root span has part="root"', async () => {
      const now = new Date().toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('datetime', now)
      await Promise.resolve()

      const span = time.shadowRoot.querySelector('span')
      assert.equal(span.getAttribute('part'), 'root')
    })

    test('shadow root span has part="root" alongside aria-hidden="true"', async () => {
      const now = new Date().toISOString()
      const time = document.createElement('relative-time')
      time.setAttribute('datetime', now)
      time.setAttribute('aria-hidden', 'true')
      await Promise.resolve()

      const span = time.shadowRoot.querySelector('span')
      assert.equal(span.getAttribute('part'), 'root')
      assert.equal(span.getAttribute('aria-hidden'), 'true')
    })
  })

  suite('legacy formats', function () {
    const referenceDate = '2022-10-24T14:46:00.000Z'
    const tests = new Set([
      // Same as the current time
      {
        datetime: '2022-10-24T14:46:00.000z',
        tense: 'future',
        format: 'micro',
        expected: 'in 1m',
      },
      {
        datetime: '2022-10-24T14:46:00.000z',
        tense: 'past',
        format: 'micro',
        expected: '1m ago',
      },
      {
        datetime: '2022-10-24T14:46:00.000z',
        tense: 'auto',
        format: 'micro',
        expected: '1m',
      },
      {
        datetime: '2022-10-24T14:46:00.000z',
        tense: 'auto',
        format: 'auto',
        expected: 'now',
      },

      // Dates in the past
      {
        datetime: '2022-09-24T14:46:00.000Z',
        tense: 'future',
        format: 'micro',
        expected: 'in 1mo',
      },
      {
        datetime: '2022-10-23T14:46:00.000Z',
        tense: 'future',
        format: 'micro',
        expected: 'in 1m',
      },
      {
        datetime: '2022-10-24T13:46:00.000Z',
        tense: 'future',
        format: 'micro',
        expected: 'in 1m',
      },

      // Dates in the future
      {
        datetime: '2022-10-24T15:46:00.000Z',
        tense: 'future',
        format: 'micro',
        expected: 'in 1h',
      },
      {
        datetime: '2022-10-24T16:00:00.000Z',
        tense: 'future',
        format: 'micro',
        expected: 'in 1h',
      },
      {
        datetime: '2022-10-24T16:15:00.000Z',
        tense: 'future',
        format: 'micro',
        expected: 'in 1h',
      },
      {
        datetime: '2022-10-24T16:31:00.000Z',
        tense: 'future',
        format: 'micro',
        expected: 'in 1h',
      },
      {
        datetime: '2022-10-30T14:46:00.000Z',
        tense: 'future',
        format: 'micro',
        expected: 'in 1w',
      },
      {
        datetime: '2022-11-24T14:46:00.000Z',
        tense: 'future',
        format: 'micro',
        expected: 'in 1mo',
      },
      {
        datetime: '2023-10-23T14:46:00.000Z',
        tense: 'future',
        format: 'micro',
        expected: 'in 1y',
      },
      {
        datetime: '2023-10-24T14:46:00.000Z',
        tense: 'future',
        format: 'micro',
        expected: 'in 1y',
      },
      {
        datetime: '2024-03-31T14:46:00.000Z',
        tense: 'future',
        format: 'micro',
        expected: 'in 2y',
      },
      {
        datetime: '2024-04-01T14:46:00.000Z',
        tense: 'future',
        format: 'micro',
        expected: 'in 2y',
      },

      // Dates in the future
      {
        datetime: '2022-11-24T14:46:00.000Z',
        tense: 'past',
        format: 'micro',
        expected: '1mo ago',
      },
      {
        datetime: '2022-10-25T14:46:00.000Z',
        tense: 'past',
        format: 'micro',
        expected: '1m ago',
      },
      {
        datetime: '2022-10-24T15:46:00.000Z',
        tense: 'past',
        format: 'micro',
        expected: '1m ago',
      },

      // Dates in the past
      {
        datetime: '2022-10-24T13:46:00.000Z',
        tense: 'past',
        format: 'micro',
        expected: '1h ago',
      },
      {
        datetime: '2022-10-24T13:30:00.000Z',
        tense: 'past',
        format: 'micro',
        expected: '1h ago',
      },
      {
        datetime: '2022-10-24T13:17:00.000Z',
        tense: 'past',
        format: 'micro',
        expected: '1h ago',
      },
      {
        datetime: '2022-10-24T13:01:00.000Z',
        tense: 'past',
        format: 'micro',
        expected: '1h ago',
      },
      {
        datetime: '2022-10-18T14:46:00.000Z',
        tense: 'past',
        format: 'micro',
        expected: '1w ago',
      },
      {
        datetime: '2022-09-23T14:46:00.000Z',
        tense: 'past',
        format: 'micro',
        expected: '1mo ago',
      },
      {
        datetime: '2021-10-25T14:46:00.000Z',
        tense: 'past',
        format: 'micro',
        expected: '1y ago',
      },
      {
        datetime: '2021-10-24T14:46:00.000Z',
        tense: 'past',
        format: 'micro',
        expected: '1y ago',
      },
      {
        datetime: '2021-05-18T14:46:00.000Z',
        tense: 'past',
        format: 'micro',
        expected: '1y ago',
      },
      {
        datetime: '2021-05-17T14:46:00.000Z',
        tense: 'past',
        format: 'micro',
        expected: '1y ago',
      },

      // Elapsed Times
      {
        datetime: '2022-10-24T14:46:10.000Z',
        format: 'elapsed',
        expected: '10s',
      },
      {
        datetime: '2022-10-24T14:45:50.000Z',
        format: 'elapsed',
        expected: '10s',
      },
      {
        datetime: '2022-10-24T14:45:50.000Z',
        format: 'elapsed',
        precision: 'minute',
        expected: '0m',
      },
      {
        datetime: '2022-10-24T14:47:40.000Z',
        format: 'elapsed',
        expected: '1m 40s',
      },
      {
        datetime: '2022-10-24T14:44:20.000Z',
        format: 'elapsed',
        expected: '1m 40s',
      },
      {
        datetime: '2022-10-24T14:44:20.000Z',
        format: 'elapsed',
        precision: 'minute',
        expected: '1m',
      },
      {
        datetime: '2022-10-24T15:51:40.000Z',
        format: 'elapsed',
        expected: '1h 5m 40s',
      },
      {
        datetime: '2022-10-24T15:51:40.000Z',
        format: 'elapsed',
        precision: 'minute',
        expected: '1h 5m',
      },
      {
        datetime: '2022-10-24T15:52:00.000Z',
        format: 'elapsed',
        expected: '1h 6m',
      },
      {
        datetime: '2022-10-24T17:46:00.000Z',
        format: 'elapsed',
        expected: '3h',
      },
      {
        datetime: '2022-10-24T10:46:00.000Z',
        format: 'elapsed',
        expected: '4h',
      },
      {
        datetime: '2022-10-25T18:46:00.000Z',
        format: 'elapsed',
        expected: '1d 4h',
      },
      {
        datetime: '2022-10-23T10:46:00.000Z',
        format: 'elapsed',
        expected: '1d 4h',
      },
      {
        datetime: '2022-10-23T10:46:00.000Z',
        format: 'elapsed',
        precision: 'day',
        expected: '1d',
      },
      {
        datetime: '2021-10-30T14:46:00.000Z',
        format: 'elapsed',
        expected: '11mo 29d',
      },
      {
        datetime: '2021-10-30T14:46:00.000Z',
        format: 'elapsed',
        precision: 'month',
        expected: '11mo',
      },
      {
        datetime: '2021-10-29T14:46:00.000Z',
        format: 'elapsed',
        expected: '1y',
      },
      {
        datetime: '2020-10-24T14:46:00.000Z',
        format: 'elapsed',
        precision: 'year',
        expected: '2y',
      },

      // Dates in the past
      {
        datetime: '2022-09-24T14:46:00.000Z',
        tense: 'future',
        format: 'auto',
        expected: 'now',
      },
      {
        datetime: '2022-10-23T14:46:00.000Z',
        tense: 'future',
        format: 'auto',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T13:46:00.000Z',
        tense: 'future',
        format: 'auto',
        expected: 'now',
      },

      // Dates in the future
      {
        datetime: '2022-10-24T15:46:00.000Z',
        tense: 'future',
        format: 'auto',
        expected: 'in 1 hour',
      },
      {
        datetime: '2022-10-24T16:00:00.000Z',
        tense: 'future',
        format: 'auto',
        expected: 'in 1 hour',
      },
      {
        datetime: '2022-10-24T16:15:00.000Z',
        tense: 'future',
        format: 'auto',
        expected: 'in 1 hour',
      },
      {
        datetime: '2022-10-24T16:31:00.000Z',
        tense: 'future',
        format: 'auto',
        expected: 'in 1 hour',
      },
      {
        datetime: '2022-10-30T14:46:00.000Z',
        tense: 'future',
        format: 'auto',
        expected: 'next week',
      },
      {
        datetime: '2022-11-24T14:46:00.000Z',
        tense: 'future',
        format: 'auto',
        expected: 'next month',
      },
      {
        datetime: '2023-10-23T14:46:00.000Z',
        tense: 'future',
        format: 'auto',
        expected: 'next year',
      },
      {
        datetime: '2023-10-24T14:46:00.000Z',
        tense: 'future',
        format: 'auto',
        expected: 'next year',
      },
      {
        datetime: '2024-03-31T14:46:00.000Z',
        tense: 'future',
        format: 'auto',
        expected: 'in 2 years',
      },
      {
        datetime: '2024-04-01T14:46:00.000Z',
        tense: 'future',
        format: 'auto',
        expected: 'in 2 years',
      },
      {
        datetime: '2022-10-24T15:46:00.000Z',
        lang: 'en',
        tense: 'future',
        formatStyle: 'narrow',
        expected: 'in 1h',
      },
      {
        datetime: '2022-10-24T16:00:00.000Z',
        lang: 'en',
        tense: 'future',
        formatStyle: 'narrow',
        expected: 'in 1h',
      },
      {
        datetime: '2022-10-24T16:15:00.000Z',
        lang: 'en',
        tense: 'future',
        formatStyle: 'narrow',
        expected: 'in 1h',
      },
      {
        datetime: '2022-10-24T16:31:00.000Z',
        lang: 'en',
        tense: 'future',
        formatStyle: 'narrow',
        expected: 'in 1h',
      },
      {
        datetime: '2022-10-30T14:46:00.000Z',
        lang: 'en',
        tense: 'future',
        formatStyle: 'narrow',
        expected: 'next wk.',
      },
      {
        datetime: '2022-11-24T14:46:00.000Z',
        lang: 'en',
        tense: 'future',
        formatStyle: 'narrow',
        expected: 'next mo.',
      },
      {
        datetime: '2023-10-23T14:46:00.000Z',
        lang: 'en',
        tense: 'future',
        formatStyle: 'narrow',
        expected: 'next yr.',
      },
      {
        datetime: '2023-10-24T14:46:00.000Z',
        lang: 'en',
        tense: 'future',
        formatStyle: 'narrow',
        expected: 'next yr.',
      },
      {
        datetime: '2024-03-31T14:46:00.000Z',
        lang: 'en',
        tense: 'future',
        formatStyle: 'narrow',
        expected: 'in 2y',
      },
      {
        datetime: '2024-04-01T14:46:00.000Z',
        lang: 'en',
        tense: 'future',
        formatStyle: 'narrow',
        expected: 'in 2y',
      },

      // Dates in the future
      {
        datetime: '2022-11-24T14:46:00.000Z',
        tense: 'past',
        format: 'auto',
        expected: 'now',
      },
      {
        datetime: '2022-10-25T14:46:00.000Z',
        tense: 'past',
        format: 'auto',
        expected: 'now',
      },
      {
        datetime: '2022-10-24T15:46:00.000Z',
        tense: 'past',
        format: 'auto',
        expected: 'now',
      },

      // Dates in the past
      {
        datetime: '2022-10-24T13:46:00.000Z',
        tense: 'past',
        format: 'auto',
        expected: '1 hour ago',
      },
      {
        datetime: '2022-10-24T13:30:00.000Z',
        tense: 'past',
        format: 'auto',
        expected: '1 hour ago',
      },
      {
        datetime: '2022-10-24T13:17:00.000Z',
        tense: 'past',
        format: 'auto',
        expected: '1 hour ago',
      },
      {
        datetime: '2022-10-24T13:01:00.000Z',
        tense: 'past',
        format: 'auto',
        expected: '1 hour ago',
      },
      {
        datetime: '2022-10-18T14:46:00.000Z',
        tense: 'past',
        format: 'auto',
        expected: 'last week',
      },
      {
        datetime: '2022-09-23T14:46:00.000Z',
        tense: 'past',
        format: 'auto',
        expected: 'last month',
      },
      {
        datetime: '2021-10-25T14:46:00.000Z',
        tense: 'past',
        format: 'auto',
        expected: 'last year',
      },
      {
        datetime: '2021-10-24T14:46:00.000Z',
        tense: 'past',
        format: 'auto',
        expected: 'last year',
      },
      {
        datetime: '2021-05-18T14:46:00.000Z',
        tense: 'past',
        format: 'auto',
        expected: 'last year',
      },
      {
        datetime: '2021-05-17T14:46:00.000Z',
        tense: 'past',
        format: 'auto',
        expected: 'last year',
      },
      {
        datetime: '2022-10-24T13:46:00.000Z',
        lang: 'en',
        tense: 'past',
        formatStyle: 'narrow',
        expected: '1h ago',
      },
      {
        datetime: '2022-10-24T13:30:00.000Z',
        lang: 'en',
        tense: 'past',
        formatStyle: 'narrow',
        expected: '1h ago',
      },
      {
        datetime: '2022-10-24T13:17:00.000Z',
        lang: 'en',
        tense: 'past',
        formatStyle: 'narrow',
        expected: '1h ago',
      },
      {
        datetime: '2022-10-24T13:01:00.000Z',
        lang: 'en',
        tense: 'past',
        formatStyle: 'narrow',
        expected: '1h ago',
      },
      {
        datetime: '2022-10-18T14:46:00.000Z',
        lang: 'en',
        tense: 'past',
        formatStyle: 'narrow',
        expected: 'last wk.',
      },
      {
        datetime: '2022-09-23T14:46:00.000Z',
        lang: 'en',
        tense: 'past',
        formatStyle: 'narrow',
        expected: 'last mo.',
      },
      {
        datetime: '2021-10-25T14:46:00.000Z',
        lang: 'en',
        tense: 'past',
        formatStyle: 'narrow',
        expected: 'last yr.',
      },
      {
        datetime: '2021-10-24T14:46:00.000Z',
        lang: 'en',
        tense: 'past',
        formatStyle: 'narrow',
        expected: 'last yr.',
      },
      {
        datetime: '2021-05-18T14:46:00.000Z',
        lang: 'en',
        tense: 'past',
        formatStyle: 'narrow',
        expected: 'last yr.',
      },
      {
        datetime: '2021-05-17T14:46:00.000Z',
        lang: 'en',
        tense: 'past',
        formatStyle: 'narrow',
        expected: 'last yr.',
      },

      // Edge case dates
      {
        reference: '2022-01-01T12:00:00.000Z',
        datetime: '2021-12-31T12:00:00.000Z',
        tense: 'past',
        format: 'auto',
        expected: 'yesterday',
      },
      {
        reference: '2022-01-01T12:00:00.000Z',
        datetime: '2021-12-31T12:00:00.000Z',
        tense: 'past',
        format: 'micro',
        expected: '1d ago',
      },
      {
        reference: '2022-12-31T12:00:00.000Z',
        datetime: '2022-01-01T12:00:00.000Z',
        tense: 'past',
        format: 'micro',
        expected: '1y ago',
      },
      {
        reference: '2022-12-31T12:00:00.000Z',
        datetime: '2024-03-01T12:00:00.000Z',
        tense: 'future',
        format: 'auto',
        expected: 'in 2 years',
      },
      {
        reference: '2022-12-31T12:00:00.000Z',
        datetime: '2024-03-01T12:00:00.000Z',
        tense: 'future',
        format: 'micro',
        expected: 'in 2y',
      },
      {
        reference: '2021-04-24T12:00:00.000Z',
        datetime: '2023-02-01T12:00:00.000Z',
        tense: 'future',
        format: 'micro',
        expected: 'in 2y',
      },
      {
        reference: '2024-01-04T12:00:00.000Z',
        datetime: '2020-02-16T16:16:41.000Z',
        tense: 'past',
        format: 'auto',
        expected: '4 years ago',
      },
      {
        reference: '2024-12-04T00:00:00.000Z',
        datetime: '2024-01-16T00:00:00.000Z',
        tense: 'past',
        format: 'auto',
        expected: '11 months ago',
      },
    ])

    for (const {
      datetime,
      expected,
      tense,
      format,
      formatStyle,
      precision = '',
      lang,
      reference = referenceDate,
    } of tests) {
      const attrs = Object.entries({
        datetime,
        tense,
        format,
        formatStyle,
        precision,
      }).map(([k, v]) => (v ? `${k}="${v}"` : ''))
      test(`<relative-time ${attrs.join(' ')}> => ${expected}`, async () => {
        freezeTime(new Date(reference))
        const time = document.createElement('relative-time')
        time.setAttribute('datetime', datetime)
        if (tense) time.setAttribute('tense', tense)
        if (format) time.setAttribute('format', format)
        if (precision) time.setAttribute('precision', precision)
        if (lang) time.setAttribute('lang', lang)
        if (formatStyle) time.formatStyle = formatStyle
        await Promise.resolve()
        assert.equal(time.shadowRoot.textContent, expected)
      })
    }
  })

  suite('[hourCycle]', function () {
    test('formats with 24-hour cycle when hour-cycle is h23', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '2020-01-01T15:00:00.000Z')
      el.setAttribute('time-zone', 'UTC')
      el.setAttribute('format', 'datetime')
      el.setAttribute('hour', 'numeric')
      el.setAttribute('minute', '2-digit')
      el.setAttribute('hour-cycle', 'h23')
      await Promise.resolve()
      assert.notMatch(el.shadowRoot.textContent, /AM|PM/i)
      assert.match(el.shadowRoot.textContent, /15:00/)
    })

    test('formats with 12-hour cycle when hour-cycle is h12', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '2020-01-01T15:00:00.000Z')
      el.setAttribute('time-zone', 'UTC')
      el.setAttribute('format', 'datetime')
      el.setAttribute('hour', 'numeric')
      el.setAttribute('minute', '2-digit')
      el.setAttribute('hour-cycle', 'h12')
      await Promise.resolve()
      assert.match(el.shadowRoot.textContent, /3:00/)
      assert.match(el.shadowRoot.textContent, /PM/i)
    })

    test('formats with 12-hour cycle when hour-cycle is h11', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '2020-01-01T15:00:00.000Z')
      el.setAttribute('time-zone', 'UTC')
      el.setAttribute('format', 'datetime')
      el.setAttribute('hour', 'numeric')
      el.setAttribute('minute', '2-digit')
      el.setAttribute('hour-cycle', 'h11')
      await Promise.resolve()
      assert.match(el.shadowRoot.textContent, /3:00/)
      assert.match(el.shadowRoot.textContent, /PM/i)
    })

    test('formats with 24-hour cycle when hour-cycle is h24', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '2020-01-01T15:00:00.000Z')
      el.setAttribute('time-zone', 'UTC')
      el.setAttribute('format', 'datetime')
      el.setAttribute('hour', 'numeric')
      el.setAttribute('minute', '2-digit')
      el.setAttribute('hour-cycle', 'h24')
      await Promise.resolve()
      assert.notMatch(el.shadowRoot.textContent, /AM|PM/i)
      assert.match(el.shadowRoot.textContent, /15:00/)
    })

    test('title uses hour-cycle setting', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '2020-01-01T15:00:00.000Z')
      el.setAttribute('time-zone', 'UTC')
      el.setAttribute('hour-cycle', 'h23')
      await Promise.resolve()
      assert.notMatch(el.getAttribute('title'), /AM|PM/i)
      assert.match(el.getAttribute('title'), /15/)
    })

    test('inherits hour-cycle from ancestor', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '2020-01-01T15:00:00.000Z')
      el.setAttribute('time-zone', 'UTC')
      el.setAttribute('format', 'datetime')
      el.setAttribute('hour', 'numeric')
      el.setAttribute('minute', '2-digit')
      const div = document.createElement('div')
      div.setAttribute('hour-cycle', 'h23')
      div.appendChild(el)
      document.body.appendChild(div)
      await Promise.resolve()
      assert.notMatch(el.shadowRoot.textContent, /AM|PM/i)
      assert.match(el.shadowRoot.textContent, /15:00/)
      div.remove()
    })

    test('inherits hour-cycle from documentElement', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '2020-01-01T15:00:00.000Z')
      el.setAttribute('time-zone', 'UTC')
      el.setAttribute('format', 'datetime')
      el.setAttribute('hour', 'numeric')
      el.setAttribute('minute', '2-digit')
      document.documentElement.setAttribute('hour-cycle', 'h23')
      await Promise.resolve()
      assert.notMatch(el.shadowRoot.textContent, /AM|PM/i)
      assert.match(el.shadowRoot.textContent, /15:00/)
      document.documentElement.removeAttribute('hour-cycle')
    })

    test('element attribute overrides ancestor', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '2020-01-01T15:00:00.000Z')
      el.setAttribute('time-zone', 'UTC')
      el.setAttribute('format', 'datetime')
      el.setAttribute('hour', 'numeric')
      el.setAttribute('minute', '2-digit')
      el.setAttribute('hour-cycle', 'h12')
      const div = document.createElement('div')
      div.setAttribute('hour-cycle', 'h23')
      div.appendChild(el)
      document.body.appendChild(div)
      await Promise.resolve()
      assert.match(el.shadowRoot.textContent, /3:00/)
      assert.match(el.shadowRoot.textContent, /PM/i)
      div.remove()
    })

    test('re-renders when hour-cycle attribute changes', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '2020-01-01T15:00:00.000Z')
      el.setAttribute('time-zone', 'UTC')
      el.setAttribute('format', 'datetime')
      el.setAttribute('hour', 'numeric')
      el.setAttribute('minute', '2-digit')
      el.setAttribute('hour-cycle', 'h12')
      await Promise.resolve()
      assert.match(el.shadowRoot.textContent, /PM/i)
      el.setAttribute('hour-cycle', 'h23')
      await Promise.resolve()
      assert.notMatch(el.shadowRoot.textContent, /AM|PM/i)
      assert.match(el.shadowRoot.textContent, /15:00/)
    })
  })

  suite('[timeZone]', function () {
    test('updates when the time-zone attribute is set', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '2020-01-01T12:00:00.000Z')
      el.setAttribute('time-zone', 'America/New_York')
      el.setAttribute('format', 'datetime')
      el.setAttribute('hour', 'numeric')
      el.setAttribute('minute', '2-digit')
      el.setAttribute('second', '2-digit')
      el.setAttribute('time-zone-name', 'longGeneric')
      await Promise.resolve()
      assert.equal(el.shadowRoot.textContent, 'Wed, Jan 1, 2020, 7:00:00 AM Eastern Time')
    })

    test('updates when the time-zone attribute changes', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '2020-01-01T12:00:00.000Z')
      el.setAttribute('time-zone', 'America/New_York')
      el.setAttribute('format', 'datetime')
      el.setAttribute('hour', 'numeric')
      el.setAttribute('minute', '2-digit')
      el.setAttribute('second', '2-digit')
      await Promise.resolve()
      const initial = el.shadowRoot.textContent
      el.setAttribute('time-zone', 'Asia/Tokyo')
      await Promise.resolve()
      assert.notEqual(el.shadowRoot.textContent, initial)
      assert.equal(el.shadowRoot.textContent, 'Wed, Jan 1, 2020, 9:00:00 PM')
    })

    test('ignores empty time-zone attributes', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '2020-01-01T12:00:00.000Z')
      el.setAttribute('time-zone', '')
      el.setAttribute('format', 'datetime')
      el.setAttribute('hour', 'numeric')
      el.setAttribute('minute', '2-digit')
      el.setAttribute('second', '2-digit')
      await Promise.resolve()
      // Should fallback to default or system time zone
      assert.equal(el.shadowRoot.textContent, 'Wed, Jan 1, 2020, 4:00:00 PM')
    })

    test('uses html time-zone if element time-zone is empty', async () => {
      const time = document.createElement('relative-time')
      time.setAttribute('datetime', '2020-01-01T12:00:00.000Z')
      time.setAttribute('time-zone', '')
      document.documentElement.setAttribute('time-zone', 'Asia/Tokyo')
      time.setAttribute('format', 'datetime')
      time.setAttribute('hour', 'numeric')
      time.setAttribute('minute', '2-digit')
      time.setAttribute('second', '2-digit')
      await Promise.resolve()
      assert.equal(time.shadowRoot.textContent, 'Wed, Jan 1, 2020, 9:00:00 PM')
      document.documentElement.removeAttribute('time-zone')
    })

    test('shows the year when the date is in a past year in the time-zone', async () => {
      freezeTime(new Date('2023-06-15T12:00:00.000Z'))
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', '2023-01-01T02:00:00.000Z')
      el.setAttribute('time-zone', 'America/New_York')
      el.setAttribute('format', 'datetime')
      await Promise.resolve()
      assert.equal(el.shadowRoot.textContent, 'Sat, Dec 31, 2022')
    })
  })

  suite('shared update timer', () => {
    const originalMapSet = Map.prototype.set
    let observedMaps

    setup(() => {
      observedMaps = new Set()
      Map.prototype.set = function (key, value) {
        if (key instanceof RelativeTimeElement) observedMaps.add(this)
        return originalMapSet.call(this, key, value)
      }
    })

    teardown(() => {
      Map.prototype.set = originalMapSet
    })

    // The observer's Map is module-private, so record the maps that use a RelativeTimeElement as a key.
    function isObserved(el) {
      return [...observedMaps].some(map => map.has(el))
    }

    const recent = () => new Date(Date.now() - 3 * 60 * 1000).toISOString()

    test('observes connected elements', async () => {
      const el = document.createElement('relative-time')
      fixture.append(el)
      el.setAttribute('datetime', recent())
      await Promise.resolve()
      assert.isTrue(isObserved(el))
    })

    test('stops observing elements when they are disconnected', async () => {
      const el = document.createElement('relative-time')
      fixture.append(el)
      el.setAttribute('datetime', recent())
      await Promise.resolve()
      el.remove()
      assert.isFalse(isObserved(el))
    })

    for (const datetime of [null, 'Invalid']) {
      const state = datetime === null ? 'removed' : 'invalid'
      test(`stops observing a ${state} datetime and resumes when valid`, async () => {
        const el = document.createElement('relative-time')
        fixture.append(el)
        el.datetime = recent()
        await Promise.resolve()
        assert.isTrue(isObserved(el))

        if (datetime === null) el.removeAttribute('datetime')
        else el.datetime = datetime
        await Promise.resolve()
        assert.isFalse(isObserved(el))

        el.datetime = recent()
        await Promise.resolve()
        assert.isTrue(isObserved(el))
      })
    }

    test('does not observe elements that were never connected', async () => {
      const el = document.createElement('relative-time')
      el.setAttribute('datetime', recent())
      await Promise.resolve()
      assert.equal(el.shadowRoot.textContent, '3 minutes ago')
      assert.isFalse(isObserved(el))
    })

    test('does not observe clones of connected elements', async () => {
      const el = document.createElement('relative-time')
      fixture.append(el)
      el.setAttribute('datetime', recent())
      await Promise.resolve()
      const clone = el.cloneNode(true)
      await Promise.resolve()
      assert.equal(clone.shadowRoot.textContent, '3 minutes ago')
      assert.isFalse(isObserved(clone))
    })

    test('does not observe elements removed in the same task as an attribute change', async () => {
      const el = document.createElement('relative-time')
      fixture.append(el)
      el.setAttribute('datetime', recent())
      await Promise.resolve()
      el.setAttribute('datetime', new Date(Date.now() - 5 * 60 * 1000).toISOString())
      el.remove()
      await Promise.resolve()
      assert.equal(el.shadowRoot.textContent, '5 minutes ago')
      assert.isFalse(isObserved(el))
    })

    test('timer ticks update connected elements and drop disconnected ones', async () => {
      const originalSetTimeout = window.setTimeout
      const connected = document.createElement('relative-time')
      const detached = document.createElement('relative-time')
      let tick
      // Far-future "now" so the observer always schedules a fresh timer instead of reusing a pending one.
      freezeTime(new Date('2100-01-01T00:00:00.000Z'))
      globalThis.setTimeout = window.setTimeout = function (callback) {
        tick = callback
        return 0
      }
      try {
        fixture.append(connected)
        connected.setAttribute('datetime', '2099-12-31T23:57:00.000Z')
        await Promise.resolve()
        assert.isFunction(tick)

        // Force a detached element into the Map as if it had been retained before removal.
        const map = [...observedMaps].find(candidate => candidate.has(connected))
        originalMapSet.call(map, detached, map.get(connected))
        detached.setAttribute('datetime', '2099-12-31T23:57:00.000Z')
        let detachedUpdates = 0
        const update = detached.update
        detached.update = function () {
          detachedUpdates += 1
          return update.call(this)
        }

        Date.now = () => new dateNow('2100-01-01T00:01:00.000Z').getTime()
        tick()
        assert.equal(connected.shadowRoot.textContent, '4 minutes ago')
        assert.equal(detachedUpdates, 0)
        assert.isFalse(map.has(detached))
      } finally {
        globalThis.setTimeout = window.setTimeout = originalSetTimeout
      }
    })
  })

  suite('errors thrown during a tick', () => {
    const originalSetTimeout = window.setTimeout
    const originalOnError = window.onerror
    const minute = 60 * 1000
    // Later tests start a day after the last one so that each schedules a timer of its own
    let clockStart = Date.parse('2100-06-01T00:00:00.000Z')
    let clock
    let timers
    let rethrows
    let reportRethrowsToWindow

    function relativeTime(attributes, parent = fixture) {
      const el = document.createElement('relative-time')
      for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value)
      parent.append(el)
      return el
    }

    function ago(ms) {
      return new dateNow(clock - ms).toISOString()
    }

    function tick() {
      timers.at(-1).callback()
    }

    function thrown(callback) {
      try {
        callback()
      } catch (error) {
        return error
      }
      return null
    }

    setup(() => {
      clockStart += 24 * 60 * minute
      clock = clockStart
      freezeTime(new Date(clock))
      timers = []
      rethrows = []
      reportRethrowsToWindow = false
      // The observer's timer has a delay; a rethrown error has none
      globalThis.setTimeout = window.setTimeout = function (callback, delay) {
        if (delay !== undefined) {
          timers.push({callback, delay})
        } else if (reportRethrowsToWindow) {
          return originalSetTimeout(callback)
        } else {
          rethrows.push(callback)
        }
        return 0
      }
    })

    teardown(() => {
      globalThis.setTimeout = window.setTimeout = originalSetTimeout
      window.onerror = originalOnError
    })

    async function settled() {
      await Promise.resolve()
      assert.isAbove(timers.length, 0)
    }

    function advance(ms) {
      clock += ms
      Date.now = () => clock
    }

    test('an element whose update throws does not stop the others or the timer', async () => {
      const failure = new Error('update failed')
      const bad = relativeTime({datetime: ago(2000)})
      const good = relativeTime({datetime: ago(55 * 1000)})
      await settled()
      bad.update = () => {
        throw failure
      }
      const scheduled = timers.length

      advance(10 * 1000)
      tick()

      assert.equal(good.shadowRoot.textContent, '1 minute ago')
      assert.isAbove(timers.length, scheduled)
      // The failing element still sets the next tick, so it is retried when its own text would change
      assert.equal(timers.at(-1).delay, 1000)
      assert.equal(rethrows.length, 1)
      assert.strictEqual(thrown(rethrows[0]), failure)
    })

    test('an element that moves itself and throws is handled once per tick', async () => {
      const failure = new Error('moved and failed')
      const host = document.createElement('div')
      fixture.append(host)
      const bad = relativeTime({datetime: ago(3 * minute)}, host)
      const good = relativeTime({datetime: ago(3 * minute)})
      await settled()
      const update = RelativeTimeElement.prototype.update
      let calls = 0
      let moving = false
      bad.update = function () {
        // Moving it renders it from connectedCallback, which adds it back to the end of the Set
        if (moving) return update.call(this)
        calls++
        if (calls < 50) {
          moving = true
          try {
            fixture.append(bad)
          } finally {
            moving = false
          }
        }
        throw failure
      }
      const scheduled = timers.length

      advance(minute)
      tick()

      assert.equal(calls, 1)
      assert.equal(good.shadowRoot.textContent, '4 minutes ago')
      assert.isAbove(timers.length, scheduled)
      assert.equal(rethrows.length, 1)
      assert.strictEqual(thrown(rethrows[0]), failure)
    })

    test('an element whose isConnected getter throws does not stop the others or the timer', async () => {
      const failure = new Error('isConnected failed')
      const bad = relativeTime({datetime: ago(3 * minute)})
      const good = relativeTime({datetime: ago(3 * minute)})
      await settled()
      Object.defineProperty(bad, 'isConnected', {
        get() {
          throw failure
        },
      })
      const scheduled = timers.length

      advance(minute)
      assert.isNull(thrown(tick))

      assert.equal(good.shadowRoot.textContent, '4 minutes ago')
      assert.isAbove(timers.length, scheduled)
      assert.equal(timers.at(-1).delay, minute)
      assert.equal(rethrows.length, 1)
      assert.strictEqual(thrown(rethrows[0]), failure)
    })

    test('an element whose date getter throws does not stop the others or the timer', async () => {
      const failure = new Error('date failed')
      const bad = relativeTime({datetime: ago(3 * minute)})
      const good = relativeTime({datetime: ago(3 * minute)})
      await settled()
      Object.defineProperty(bad, 'date', {
        get() {
          throw failure
        },
      })
      const scheduled = timers.length

      advance(minute)
      tick()

      assert.equal(good.shadowRoot.textContent, '4 minutes ago')
      assert.isAbove(timers.length, scheduled)
      assert.equal(timers.at(-1).delay, minute)
      assert.equal(rethrows.length, 1)
      assert.strictEqual(thrown(rethrows[0]), failure)
    })

    test('an old element with an invalid time zone does not stop the others or the timer', async () => {
      const zoned = document.createElement('div')
      zoned.setAttribute('time-zone', 'UTC')
      fixture.append(zoned)
      relativeTime({datetime: ago(3 * 60 * minute)}, zoned)
      const good = relativeTime({datetime: ago(3 * minute)})
      await settled()
      zoned.setAttribute('time-zone', 'Not/AZone')
      const scheduled = timers.length

      advance(minute)
      tick()

      assert.equal(good.shadowRoot.textContent, '4 minutes ago')
      assert.isAbove(timers.length, scheduled)
      assert.equal(timers.at(-1).delay, minute)
      assert.equal(rethrows.length, 1)
      assert.instanceOf(thrown(rethrows[0]), RangeError)
    })

    test('a failing element is reported once per tick and retried on the next', async () => {
      const failures = []
      const bad = relativeTime({datetime: ago(3 * minute)})
      const good = relativeTime({datetime: ago(3 * minute)})
      await settled()
      bad.update = () => {
        const failure = new Error(`failure ${failures.length}`)
        failures.push(failure)
        throw failure
      }

      advance(minute)
      tick()
      assert.equal(rethrows.length, 1)
      advance(minute)
      tick()

      assert.equal(failures.length, 2)
      assert.equal(rethrows.length, 2)
      assert.deepEqual(rethrows.map(thrown), failures)
      assert.equal(good.shadowRoot.textContent, '5 minutes ago')
    })

    test('every failing element is reported', async () => {
      const first = new Error('first')
      const second = new Error('second')
      const a = relativeTime({datetime: ago(3 * minute)})
      const b = relativeTime({datetime: ago(3 * minute)})
      const good = relativeTime({datetime: ago(3 * minute)})
      await settled()
      a.update = () => {
        throw first
      }
      Object.defineProperty(b, 'date', {
        get() {
          throw second
        },
      })

      advance(minute)
      tick()

      assert.deepEqual(rethrows.map(thrown), [first, second])
      assert.equal(good.shadowRoot.textContent, '4 minutes ago')
    })

    test('the error reaches the page as an uncaught error', async () => {
      const failure = new Error('uncaught')
      const bad = relativeTime({datetime: ago(3 * minute)})
      await settled()
      bad.update = () => {
        throw failure
      }
      const reported = []
      const listener = event => {
        // eslint-disable-next-line github/async-preventdefault -- This listener runs synchronously during event dispatch.
        event.preventDefault()
        reported.push(event.error)
      }
      window.onerror = null
      window.addEventListener('error', listener)
      reportRethrowsToWindow = true
      try {
        advance(minute)
        tick()
        await new Promise(resolve => originalSetTimeout(resolve, 10))
      } finally {
        window.removeEventListener('error', listener)
      }
      assert.deepEqual(reported, [failure])
    })

    test('elements that do not throw are not reported', async () => {
      const good = relativeTime({datetime: ago(3 * minute)})
      await settled()
      advance(minute)
      tick()
      assert.equal(good.shadowRoot.textContent, '4 minutes ago')
      assert.equal(rethrows.length, 0)
    })
  })
})
