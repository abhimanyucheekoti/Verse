"""Optional real-browser smoke test. Install Python Playwright + Chromium first.

Run: python scripts/smoke_preview.py
Requires npm run build:preview. Opens the offline file; no server is needed.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    # This smoke suite must never incur real translation charges.
    page.route('**/v1/translate', lambda route: route.fulfill(status=503, content_type='application/json', body='{"error":"Provider disabled in smoke tests"}'))
    def decline_online_consent():
        page.wait_for_timeout(150)
        button = page.get_by_role('button', name='Not now', exact=True)
        if button.count():
            button.click()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto((ROOT / 'dist' / 'Verse-preview.html').as_uri())
    expect(page.get_by_role('heading', name='同じ空の下', exact=True)).to_be_visible()
    toggle = page.get_by_role('switch', name='Side-by-side translation')
    expect(toggle).to_have_attribute('aria-checked', 'true')
    assert page.locator('.lyric-row.two-columns').count() == 8
    page.get_by_role('button', name='English', exact=True).click()
    page.get_by_role('button').filter(has_text='తెలుగు').click()
    expect(page.locator('.lyric-heading')).to_contain_text('TELUGU')
    toggle.click()
    assert page.locator('.translation').count() == 0

    # Long press must open the sheet without seeking to another timestamp.
    line = page.locator('[data-line="1"]')
    before = page.get_by_role('slider', name='Playback position').input_value()
    line.hover()
    page.mouse.down()
    page.wait_for_timeout(650)
    page.mouse.up()
    expect(page.get_by_role('dialog')).to_be_visible()
    assert page.get_by_role('slider', name='Playback position').input_value() == before
    page.get_by_role('button', name='Save phrase', exact=True).click()
    expect(page.get_by_role('dialog').get_by_role('button', name='Saved', exact=True)).to_be_visible()
    page.get_by_role('button', name='Close dialog').click()
    page.get_by_role('button', name='Saved', exact=True).click()
    expect(page.locator('.saved-card')).to_have_count(1)
    page.reload()
    page.get_by_role('button', name='Saved', exact=True).click()
    expect(page.locator('.saved-card')).to_have_count(1)

    # Opening a saved phrase must restore its timestamp and target language.
    page.get_by_role('button', name='Open in player').click()
    expect(page.get_by_role('slider', name='Playback position')).to_have_value('6')
    expect(page.locator('.lyric-heading')).to_contain_text('TELUGU')
    page.get_by_role('button', name='Play', exact=True).click()
    expect(page.get_by_role('button', name='Pause', exact=True)).to_be_visible()
    page.wait_for_timeout(400)
    assert float(page.get_by_role('slider', name='Playback position').input_value()) > 6
    page.get_by_role('button', name='Pause', exact=True).click()

    # Every translation pair stays in two columns, including at narrow widths.
    page.get_by_role('switch').click() if page.get_by_role('switch').get_attribute('aria-checked') == 'false' else None
    for width in [320, 390, 480]:
        page.set_viewport_size({'width': width, 'height': 844})
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
        assert page.locator('.lyric-row.two-columns').count() == 8
    page.set_viewport_size({'width': 390, 'height': 844})
    out = ROOT / 'test-results'
    out.mkdir(exist_ok=True)
    page.screenshot(path=str(out / 'player.png'))
    assert not errors, errors
    # Import real local audio + LRC + supplied translation, then reopen the library.
    page.get_by_role('button', name='Browse songs').click()
    page.get_by_role('button', name='Add your own song').click()
    page.get_by_label('Choose audio file').set_input_files(str(ROOT / 'assets' / 'under-one-sky.wav'))
    page.get_by_label('Song title', exact=True).fill('Upload fixture')
    page.get_by_label('Song language', exact=True).select_option('en')
    page.get_by_label('Import original lyrics file').set_input_files(str(ROOT / 'examples' / 'under-one-sky.en.lrc'))
    page.get_by_text('Add a translation (optional)', exact=True).click()
    page.get_by_label('Translation language', exact=True).select_option('de')
    page.get_by_label('Import translated lyrics file').set_input_files(str(ROOT / 'examples' / 'under-one-sky.de.txt'))
    page.get_by_role('button', name='Add to my music', exact=True).click()
    expect(page.get_by_role('heading', name='Upload fixture', exact=True)).to_be_visible()
    expect(page.locator('.lyric-heading')).to_contain_text('GERMAN')
    expect(page.locator('[data-line="0"]')).to_contain_text('The night is quiet')
    expect(page.locator('[data-line="0"]')).to_contain_text('Die Nacht ist still')
    expect(page.get_by_role('button', name='Play', exact=True)).to_be_enabled()
    page.locator('[data-line="2"]').click()
    expect(page.get_by_role('slider', name='Playback position')).to_have_value('12')
    page.reload()
    page.get_by_role('button', name='Browse songs').click()
    expect(page.locator('.imported-song')).to_have_count(1)
    page.locator('.imported-song .mini-track').click()
    expect(page.get_by_role('heading', name='Upload fixture', exact=True)).to_be_visible()
    expect(page.get_by_role('button', name='Play', exact=True)).to_be_enabled()
    # Remove only the local app copy.
    page.get_by_role('button', name='Browse songs').click()
    page.get_by_role('button', name='Remove song Upload fixture', exact=True).click()
    page.get_by_role('button', name='Remove local song', exact=True).click()
    expect(page.locator('.imported-song')).to_have_count(0)
    page.reload()
    page.get_by_role('button', name='Browse songs').click()
    expect(page.locator('.imported-song')).to_have_count(0)
    # Untimed lyrics never pretend to be synchronized or translated.
    page.get_by_role('button', name='Add your own song').click()
    page.get_by_label('Choose audio file').set_input_files(str(ROOT / 'assets' / 'under-one-sky.wav'))
    page.get_by_label('Song title', exact=True).fill('Untimed fixture')
    page.get_by_label('Original lyrics', exact=True).fill('Original first line\nOriginal second line')
    page.get_by_role('button', name='Add to my music', exact=True).click()
    expect(page.get_by_role('heading', name='Untimed fixture', exact=True)).to_be_visible()
    decline_online_consent()
    assert page.locator('.lyric-row.active').count() == 0
    expect(page.get_by_role('button', name='Replay current line')).to_be_disabled()
    page.locator('[data-line="0"]').click()
    decline_online_consent()
    expect(page.get_by_role('dialog')).to_contain_text('Translation not added')
    expect(page.get_by_role('button', name='Replay line', exact=True)).to_be_disabled()
    assert not errors, errors
    browser.close()
    print('Preview smoke checks passed: translation, long press, persistence, seek, playback, responsive layout.')
