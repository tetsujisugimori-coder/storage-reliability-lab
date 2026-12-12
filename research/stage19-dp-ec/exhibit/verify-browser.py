from datetime import datetime, timezone
from hashlib import sha256
from importlib.metadata import version
import json
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright

html = Path(sys.argv[1]).resolve()
executable = Path(sys.argv[2]).resolve()

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=str(executable), chromium_sandbox=True)
    errors = []
    external = []
    page = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda request: external.append(request.url) if request.url != html.as_uri() else None)
    page.goto(html.as_uri())
    assert page.title() == '保存技術実験室 第19次 | Memo-Nexus'
    assert page.get_by_role('radio', name='方式A・方式B').is_checked()
    assert page.get_by_role('status').count() == 1
    results = []
    for radio in page.get_by_role('radio').all():
        radio.check()
        scene = radio.get_attribute('value')
        for option in page.locator('#option option').all():
            value = option.get_attribute('value')
            page.locator('#option').select_option(value)
            page.locator('#reset').click()
            states = []
            for index in range(8):
                states.append(page.locator('#state').inner_text())
                assert page.locator('#layers > li').count() == 6
                assert page.locator('#timeline [aria-current=step]').count() == 1
                assert page.locator('#routes [data-active=true]').count() > 0
                if page.get_by_role('button',name='この条件の最後').count():
                    assert page.get_by_role('button',name='この条件の最後').is_disabled()
                    break
                page.get_by_role('button',name='次の状態へ').click()
            else:
                raise AssertionError('no terminal state')
            page.get_by_role('button', name='初期状態').click()
            assert page.locator('#state').inner_text() == states[0]
            results.append({'scenario':scene,'option':value,'states':states})
    assert len(results) == 27
    assert sum(len(result['states']) for result in results) == 96
    assert not external and not errors, (external,errors)
    layouts = []
    widths = [(320,700,True,100),(390,844,True,100),(390,844,True,125),(844,390,True,100),(1280,900,False,100)]
    for width,height,mobile,text_scale in widths:
        sample = browser.new_page(viewport={'width':width,'height':height},is_mobile=mobile,has_touch=mobile)
        sample.goto(html.as_uri())
        sample.evaluate('(scale) => document.documentElement.style.fontSize = `${scale}%`', text_scale)
        stats = sample.evaluate('''() => ({
          available:document.documentElement.clientWidth,
          width:document.documentElement.scrollWidth,
          minTarget:Math.min(...[...document.querySelectorAll('select,button,.scene')].map(item=>item.getBoundingClientRect().height))
        })''')
        assert stats['width'] == stats['available'], (width,height,text_scale,stats)
        assert stats['minTarget'] >= 44, (width,height,text_scale,stats)
        layouts.append({'width_css_px':width,'height_css_px':height,'text_scale_percent':text_scale,**stats})
        sample.close()
    keyboard = browser.new_page()
    keyboard.goto(html.as_uri())
    keyboard.keyboard.press('Tab')
    assert keyboard.locator(':focus').get_attribute('value') == 'isolation'
    keyboard.keyboard.press('ArrowRight')
    assert keyboard.locator(':focus').get_attribute('value') == 'late'
    assert keyboard.locator('#option').input_value() == 'retry'
    keyboard.keyboard.press('Tab')
    assert keyboard.locator(':focus').get_attribute('id') == 'option'
    keyboard.keyboard.press('Tab')
    assert keyboard.locator(':focus').get_attribute('id') == 'next'
    keyboard.keyboard.press('Space')
    assert keyboard.locator('#timeline [aria-current=step]').inner_text() == '確認後に旧側が変化'
    keyboard.keyboard.press('Tab')
    assert keyboard.locator(':focus').get_attribute('id') == 'reset'
    keyboard.keyboard.press('Enter')
    assert keyboard.locator('#timeline [aria-current=step]').inner_text() == '世代12を確認'
    print(json.dumps({
        'tested_at':datetime.now(timezone.utc).isoformat(), 'executor':'Work Cloud Linux',
        'browser':f'Chromium Headless Shell {browser.version}', 'playwright':version('playwright'),
        'sha256':sha256(html.read_bytes()).hexdigest(), 'verdict':'PASS', 'combinations':len(results), 'state_checks':96,
        'layouts':layouts, 'keyboard':'PASS', 'external_requests':external, 'page_errors':errors,
        'limits':'Mobile viewport emulation. Safari, physical iPhone and screen reader are untested.', 'cases':results,
    }, ensure_ascii=False, indent=2))
    browser.close()
