import {assert} from '@open-wc/testing'
import '../src/index.ts'

suite('title-format', function () {
  test('null title if datetime is missing', async () => {
    const time = document.createElement('relative-time')
    assert.equal(time.getAttribute('title'), null)
  })

  test('locale-aware title for datetime value', async () => {
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', '1970-01-01T00:00:00.000Z')
    await Promise.resolve()
    assert.match(time.getAttribute('title'), /\d{4}/)
  })

  test('formats the title month independently in the selected locale and time zone', async () => {
    const time = document.createElement('relative-time')
    time.lang = 'fr'
    time.setAttribute('time-zone', 'Asia/Taipei')
    time.setAttribute('title-month', 'long')
    time.format = 'datetime'
    time.month = 'short'
    time.datetime = '2024-09-30T21:30:00Z'
    await Promise.resolve()
    assert.include(time.title, 'octobre')
    assert.include(time.shadowRoot.textContent, 'oct.')
  })

  test('updates only the generated title and falls back to the short month', async () => {
    const time = document.createElement('relative-time')
    time.lang = 'en'
    time.datetime = '2024-01-15T12:00:00Z'
    await Promise.resolve()
    const title = time.title
    const text = time.shadowRoot.textContent
    assert.equal(time.titleMonth, 'short')

    time.titleMonth = 'long'
    await Promise.resolve()
    assert.equal(time.getAttribute('title-month'), 'long')
    assert.include(time.title, 'January')
    assert.equal(time.shadowRoot.textContent, text)

    time.setAttribute('title-month', 'invalid')
    await Promise.resolve()
    assert.equal(time.title, title)
    time.titleMonth = '2-digit'
    await Promise.resolve()
    assert.include(time.title, '01/')
    time.titleMonth = undefined
    await Promise.resolve()
    assert.isFalse(time.hasAttribute('title-month'))
    assert.equal(time.title, title)
  })

  test('title-month respects custom titles and no-title', async () => {
    const time = document.createElement('relative-time')
    time.datetime = '2024-01-15T12:00:00Z'
    time.title = 'custom title'
    time.titleMonth = 'long'
    await Promise.resolve()
    assert.equal(time.title, 'custom title')

    time.removeAttribute('title')
    time.noTitle = true
    time.titleMonth = 'numeric'
    await Promise.resolve()
    assert.isFalse(time.hasAttribute('title'))
  })

  test('skips setting a title attribute if already provided', async () => {
    const time = document.createElement('relative-time')
    time.setAttribute('title', 'does not change')
    time.setAttribute('datetime', '1970-01-01T00:00:00.000Z')
    await Promise.resolve()
    assert.equal(time.getAttribute('title'), 'does not change')
  })

  test('skips setting a title attribute if datetime is missing', async () => {
    const time = document.createElement('relative-time')
    await Promise.resolve()
    assert.isNull(time.getAttribute('title'))
  })

  test('sets the title attribute for datetime value', async () => {
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', '1970-01-01T00:00:00.000Z')
    await Promise.resolve()
    assert.match(time.getAttribute('title'), /\d{4}/)
  })

  test('update the title attribute after a datetime value change', async () => {
    const time = document.createElement('relative-time')
    time.setAttribute('datetime', '1970-05-01T00:00:00.000Z')
    await Promise.resolve()
    assert.match(time.getAttribute('title'), /1970/)
    time.setAttribute('datetime', '1979-05-01T00:00:00.000Z')
    await Promise.resolve()
    assert.match(time.getAttribute('title'), /1979/)
    time.setAttribute('title', 'custom title')
    time.setAttribute('datetime', '1989-05-01T00:00:00.000Z')
    await Promise.resolve()
    assert.match(time.getAttribute('title'), /custom title/)
  })

  test('set the title attribute when parsed element is upgraded', async () => {
    const root = document.createElement('div')
    root.innerHTML = '<relative-time datetime="1970-01-01T00:00:00.000Z"></relative-time>'
    if ('CustomElements' in window) {
      window.CustomElements.upgradeSubtree(root)
    }
    await Promise.resolve()
    assert.match(root.children[0].getAttribute('title'), /\d{4}/)
  })
})
