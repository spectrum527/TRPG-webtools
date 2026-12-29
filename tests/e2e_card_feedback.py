"""Verify custom specialties, manual attribute entry and gender across the editor and the room."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from coc_browser_helpers import choose_occupation

parser = argparse.ArgumentParser()
parser.add_argument('--url', default='http://127.0.0.1:3179')
url = parser.parse_args().url
out = Path('test-results/card-feedback')
out.mkdir(exist_ok=True, parents=True)
desktop = {'width': 1360, 'height': 960}
errors = []


def button(scope, name):
    return scope.get_by_role('button', name=name, exact=True)


def field(scope, name):
    return scope.get_by_label(name, exact=True)


def capture(page, name, focus):
    expect(page.locator('.toast')).to_have_count(0, timeout=7500)
    focus.scroll_into_view_if_needed()
    page.evaluate("""async () => {
        await new Promise(requestAnimationFrame);
        await Promise.allSettled(document.getAnimations()
            .filter(animation => animation.effect.getComputedTiming().iterations !== Infinity)
            .map(animation => animation.finished));
    }""")
    page.screenshot(path=out / f'{name}.png')
    for box in page.locator('.modal, .modal-content, .editor-main').all():
        assert box.evaluate('(el) => el.scrollWidth <= el.clientWidth + 1'), name


def open_page(browser):
    page = browser.new_page(viewport=desktop, accept_downloads=True)
    page.set_default_timeout(8000)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url, wait_until='domcontentloaded')
    return page


def verify_coc(browser):
    host, player = open_page(browser), open_page(browser)
    for page in (host, player):
        page.locator('.rule-card.coc .rule-choose').click()
    host.get_by_label('你的称呼').fill('主持人')
    host.get_by_label('房间名称').fill('角色卡验收')
    host.get_by_role('button', name='创建房间，成为主持人').click()
    code = host.locator('.room-code b').inner_text()
    button(player, '加入房间').first.click()
    player.get_by_label('你的称呼').fill('玩家')
    field(player, '房间码').fill(code)
    button(player.locator('form'), '加入房间').click()
    button(player, '创建角色').click()
    editor = player.get_by_role('dialog')
    editor.get_by_label('角色姓名').fill('林澄')
    editor.get_by_role('combobox', name='性别', exact=True).select_option(label='女')
    choose_occupation(player, '记者')
    capture(player, 'identity', editor.get_by_role('combobox', name='性别', exact=True))
    button(editor, '技能与熟练').click()
    expect(field(editor, '启用技能专长')).not_to_be_checked()
    capture(player, 'allocation', button(editor, '添加自定义技能'))
    field(editor, '搜索分配技能').fill('技艺')
    field(editor, '艺术／手艺职业点').fill('17')
    field(editor, '技艺后缀').fill('篆刻')
    expect(field(editor, '艺术／手艺（篆刻）最终值')).to_have_text('22')
    field(editor, '仅看学问与技艺').check()
    field(editor, '学问兴趣点').fill('16')
    field(editor, '学问后缀').fill('地方志')
    field(editor, '学问后缀').fill('')
    expect(field(editor, '学问最终值')).to_have_text('16')
    field(editor, '学问后缀').fill('民俗')
    button(editor, '给艺术／摄影加后缀').click()
    field(editor, '艺术／摄影后缀').fill('暗房冲印')
    expect(field(editor, '启用技能专长')).not_to_be_checked()
    editor.locator('.allocation-options summary').click()
    expect(field(editor, '职业技能 1')).to_have_value('artCraft')
    expect(field(editor, '职业技能 1').locator('option:checked')).to_have_text('艺术／手艺（篆刻）')
    field(editor, '职业技能 8').select_option(label='学问（民俗）')
    editor.locator('.allocation-options summary').click()
    for width in (1360, 390, 320):
        player.set_viewport_size(desktop if width == 1360 else {'width': width, 'height': 844})
        capture(player, f'suffix-{width}', editor.locator('.allocation-ledger'))
    player.set_viewport_size(desktop)
    field(editor, '仅看学问与技艺').uncheck()
    field(editor, '搜索分配技能').fill('民俗')
    expect(field(editor, '学问（民俗）最终值')).to_have_text('16')
    field(editor, '搜索分配技能').fill('')
    print('PASS 原行填写、修改、清除后缀，保留选位及原点数，支持别名与后缀搜索', flush=True)
    button(editor, '添加自定义技能').click()
    field(editor, '技能名称').fill('陶艺')
    field(editor, '技能类别').select_option('artCraft')
    expect(field(editor, '基础值')).to_have_value('5')
    for width in (390, 320):
        player.set_viewport_size({'width': width, 'height': 844})
        capture(player, f'skill-{width}', field(editor, '技能名称'))
        expect(editor.locator('.budget-follow')).to_have_attribute('aria-hidden', 'true')
    player.set_viewport_size(desktop)
    button(editor, '保存并继续添加').click()
    expect(field(editor, '启用技能专长')).to_be_checked()
    expect(field(editor, '技能类别')).to_have_value('artCraft')
    expect(field(editor, '技能名称')).to_have_value('')
    field(editor, '技能名称').fill('陶艺')
    button(editor, '保存技能').click()
    expect(editor.get_by_role('alert')).to_contain_text('自定义技能名称')
    field(editor, '技能名称').fill('玻璃吹制')
    field(editor, '基础值').fill('8')
    button(editor, '保存技能').click()
    expect(field(editor, '仅看自定义')).to_be_checked()
    expect(editor.locator('.allocation-row:not(.ledger-head)')).to_have_count(2)
    expect(editor.locator('.allocation-ledger')).to_contain_text('可选职业位置 1、7、8')
    field(editor, '陶艺兴趣点').fill('3')
    field(editor, '玻璃吹制兴趣点').fill('7')
    editor.locator('.allocation-options summary').click()
    slot = field(editor, '职业技能 1')
    slot.select_option(label='陶艺')
    field(editor, '陶艺职业点').fill('20')
    expect(field(editor, '陶艺最终值')).to_have_text('28')
    slot.select_option(label='玻璃吹制')
    expect(field(editor, '陶艺职业点')).to_be_disabled()
    expect(field(editor, '陶艺最终值')).to_have_text('8')
    expect(field(editor, '玻璃吹制最终值')).to_have_text('15')
    button(editor, '撤销分配').click()
    expect(field(editor, '陶艺最终值')).to_have_text('28')
    field(editor, '职业技能 7').select_option(label='玻璃吹制')
    editor.locator('.allocation-options summary').click()
    field(editor, '仅看自定义').uncheck()
    field(editor, '信用评级职业点').fill('12')
    field(editor, '仅看自定义').check()
    capture(player, 'custom-skills', editor.locator('.allocation-ledger'))
    print('PASS 同类专长连续添加、重名校验、换位退点、撤销与独立计点', flush=True)

    field(editor, '仅看学问与技艺').check()
    button(editor, '再加一项学问').click()
    field(editor, '新增学问后缀').fill('民俗')
    button(editor, '确认新增学问').click()
    expect(editor.locator('.suffix-extra [role=alert]')).to_contain_text('自定义技能名称')
    field(editor, '新增学问后缀').fill('古文字')
    button(editor, '确认新增学问').click()
    field(editor, '学问（古文字）兴趣点').fill('11')
    expect(field(editor, '学问（民俗）最终值')).to_have_text('16')
    expect(field(editor, '学问（古文字）最终值')).to_have_text('11')
    button(editor, '修改学问（古文字）后缀').click()
    field(editor, '修改学问（古文字）后缀').fill('古文字学')
    button(editor, '确认修改学问（古文字）').click()
    expect(field(editor, '学问（古文字学）最终值')).to_have_text('11')
    print('PASS 同行追加第二项学问，避免重名、各自计点', flush=True)

    button(editor, '属性与状态').click()
    attrs = [field(editor, name + '属性') for name in ('力量', '体质', '体型', '敏捷', '外貌', '智力', '意志', '教育')]
    values = [attr.input_value() for attr in attrs]
    luck = field(editor, '幸运属性').input_value()
    button(editor, '重置属性').click()
    assert all(attr.input_value() == '' for attr in attrs)
    expect(field(editor, '八项属性总和')).to_have_text('0')
    expect(field(editor, '幸运属性')).to_have_value(luck)
    attrs[0].fill('45')
    button(editor, '技能与熟练').click()
    expect(button(editor, '保存并提交审核')).to_be_disabled()
    button(editor, '返回填写').click()
    expect(attrs[0]).to_have_value('45')
    expect(button(editor, '保存并提交审核')).to_have_count(0)
    expect(button(editor, '应用属性')).to_be_disabled()
    expect(button(editor, 'JSON')).to_be_disabled()
    expect(button(editor, 'Markdown')).to_be_disabled()
    capture(player, 'reset', button(editor, '撤销重置'))
    button(editor, '撤销重置').click()
    assert [attr.input_value() for attr in attrs] == values
    button(editor, '重置属性').click()
    for attr in attrs:
        attr.fill('55')
    expect(field(editor, '八项属性总和')).to_have_text('440')
    button(editor, '应用属性').click()
    expect(field(editor, '幸运属性')).to_have_value(luck)
    button(editor, '技能与熟练').click()
    expect(field(editor, '陶艺最终值')).to_have_text('28')
    button(editor, '建议分配').click()
    expect(editor.locator('.validation-summary')).to_contain_text('数值检查通过')
    button(editor, '重置点数').click()
    for b in editor.locator('.point-budget').all()[:2]:
        expect(b).to_contain_text('已用 0')
    expect(field(editor, '陶艺最终值')).to_have_text('5')
    expect(field(editor, '玻璃吹制最终值')).to_have_text('8')
    expect(field(editor, '陶艺职业点')).to_be_enabled()
    expect(field(editor, '玻璃吹制职业点')).to_be_enabled()
    expect(field(editor, '信用评级最终值')).to_have_text('0')
    button(editor, '撤销分配').click()
    expect(editor.locator('.validation-summary')).to_contain_text('数值检查通过')
    with player.expect_download() as download:
        button(editor, 'JSON').click()
    card = json.loads(download.value.path().read_text())
    assert card['gender'] == '女'
    assert len(card['cocCareer']['customSkills']) == 3
    assert card['cocCareer']['skillSuffixes'] == {'artCraft': '篆刻', 'lore': '民俗', 'artPhotography': '暗房冲印'}
    assert card['skills']['dodge'] == 27 + card['creation']['personal'].get('dodge', 0)
    print('PASS 清空、撤销与手填八项属性，幸运和技能投入保留，建议分配可退点再撤销', flush=True)

    button(editor, '保存并提交审核').click()
    expect(editor).to_have_count(0)
    player.reload(wait_until='domcontentloaded')
    expect(player.locator('.my-character')).to_contain_text('女 · 记者')
    expect(host.locator('.member-list')).to_contain_text('林澄 · 女')
    host.locator('.member-row').filter(has_text='林澄').click()
    expect(host.locator('.member-detail-intro')).to_contain_text('女 · 25 岁')
    button(host, '关闭窗口').click()
    button(host, '队伍总览').click()
    expect(host.locator('.party-overview-card')).to_contain_text('女 · 记者')
    button(host, '关闭窗口').click()
    button(host, '审核与制卡要求').click()
    expect(host.locator('.audit-card')).to_contain_text('女 ·')
    expect(host.locator('.audit-card')).to_contain_text('玻璃吹制')
    expect(host.locator('.audit-skills')).to_contain_text('艺术／手艺（篆刻）')
    expect(host.locator('.audit-skills')).to_contain_text('学问（古文字学）')
    expect(host.locator('.audit-prose').first).to_contain_text('学问（民俗）')
    expect(button(host, '通过此卡')).to_be_enabled()
    capture(host, 'review', host.locator('.review-card-heading'))
    button(host, '通过此卡').click()
    expect(button(host, '已通过审核')).to_be_visible()
    button(host, '关闭窗口').click()
    button(player, '检定').click()
    field(player, '选择技能').select_option('lore')
    expect(field(player, '选择技能').locator('option:checked')).to_contain_text('学问（民俗）')
    button(player, '进行检定').click()
    expect(host.locator('.log-event.check').last).to_contain_text('学问（民俗）检定')
    print('PASS 主持人技能来源、重连后检定选项和公开检定结果都显示后缀', flush=True)
    print('PASS 房间提交、重连、成员详情、队伍总览与主持人审核', flush=True)


def verify_artisan(browser):
    page = open_page(browser)
    button(page.locator('.sidebar'), '角色档案').click()
    button(page, '新建角色').click()
    page.locator('.new-character-option.coc').click()
    editor = page.get_by_role('dialog')
    editor.get_by_label('角色姓名').fill('阿宁')
    choose_occupation(page, '音乐家')
    button(editor, '技能与熟练').click()
    field(editor, '艺术／手艺职业点').fill('17')
    button(editor, '再加一项学问').click()
    expect(editor.locator('.suffix-extra')).to_contain_text('将退回职业点 17 点')
    button(editor, '取消新增学问').click()
    expect(field(editor, '艺术／手艺职业点')).to_have_value('17')
    expect(field(editor, '启用技能专长')).not_to_be_checked()
    button(editor, '角色资料').click()
    print('PASS 启用专长前预告职业退点，取消后保留投入', flush=True)
    choose_occupation(page, '工匠', source='handbook', number=27)
    button(editor, '技能与熟练').click()
    field(editor, '仅看学问与技艺').check()
    field(editor, '技艺后缀').fill('木刻')
    field(editor, '艺术／手艺（木刻）职业点').fill('20')
    button(editor, '再加一项技艺').click()
    field(editor, '新增技艺后缀').fill('陶艺')
    button(editor, '确认新增技艺').click()
    expect(field(editor, '启用技能专长')).to_be_checked()
    field(editor, '艺术／手艺（陶艺）职业点').fill('30')
    expect(field(editor, '艺术／手艺（木刻）最终值')).to_have_text('25')
    expect(field(editor, '艺术／手艺（陶艺）最终值')).to_have_text('35')
    field(editor, '学问后缀').fill('民间传说')
    field(editor, '学问（民间传说）兴趣点').fill('16')
    rows = editor.locator('.allocation-row:not(.ledger-head)')
    expect(rows.nth(1)).to_contain_text('陶艺')
    expect(field(rows.nth(2), '学问后缀')).to_have_value('民间传说')
    editor.locator('.allocation-ledger').evaluate("(el) => el.scrollIntoView({block: 'start'})")
    capture(page, 'artisan', field(editor, '艺术／手艺（木刻）职业点'))
    with page.expect_download() as download:
        button(editor, 'Markdown').click()
    md = download.value.path().read_text()
    assert '艺术／手艺（陶艺）' in md.split('## 可再次导入的数据')[0]
    button(editor, '保存角色卡').click()
    expect(editor).to_have_count(0)
    button(page, '打开角色卡').click()
    button(editor, '技能与熟练').click()
    expect(field(editor, '技艺后缀')).to_have_value('木刻')
    expect(field(editor, '学问后缀')).to_have_value('民间传说')
    expect(field(editor, '艺术／手艺（陶艺）职业点')).to_have_value('30')
    print('PASS 工匠两项技艺独立投入，档案重开和 Markdown 摘要保留后缀', flush=True)


def verify_dnd(browser):
    page = open_page(browser)
    button(page.locator('.sidebar'), '角色档案').click()
    button(page, '新建角色').click()
    page.locator('.new-character-option.dnd').click()
    editor = page.get_by_role('dialog')
    editor.get_by_label('角色姓名').fill('艾伦')
    editor.locator('select').first.select_option(label='战士')
    editor.get_by_role('combobox', name='性别', exact=True).select_option(label='男')
    button(editor, '属性与状态').click()
    button(editor, '重置属性').click()
    expect(editor.locator('.attribute-box input')).to_have_count(6)
    expect(field(editor, '敏捷属性')).to_have_value('')
    page.set_viewport_size({'width': 320, 'height': 844})
    capture(page, 'dnd-320', editor.locator('.attributes-grid'))
    page.set_viewport_size(desktop)
    button(editor, '重掷全部').click()
    expect(field(editor, '敏捷属性')).not_to_have_value('')
    button(editor, '技能与熟练').click()
    button(editor, '建议分配').click()
    button(editor, '重置熟练').click()
    expect(editor.locator('.proficiency-group input:checked')).to_have_count(0)
    expect(editor.locator('.fixed-saves')).to_contain_text('体质')
    button(editor, '撤销分配').click()
    expect(editor.locator('.validation-summary')).to_contain_text('数值检查通过')
    with page.expect_download() as download:
        button(editor, 'Markdown').click()
    assert '性别：男' in download.value.path().read_text().split('## 可再次导入的数据')[0]
    button(editor, '保存角色卡').click()
    expect(editor).to_have_count(0)
    page.reload(wait_until='domcontentloaded')
    button(page.locator('.sidebar'), '角色档案').click()
    expect(page.locator('.character-card')).to_contain_text('男 · 战士')
    button(page, '打开角色卡').click()
    expect(editor.get_by_role('combobox', name='性别', exact=True)).to_have_value('男')
    editor.get_by_role('combobox', name='性别', exact=True).select_option('')
    button(editor, '保存角色卡').click()
    expect(page.locator('.character-card')).not_to_contain_text('男 ·')
    print('PASS D&D 重置与重掷、固定熟练、男性卡档案及留空、Markdown 摘要', flush=True)


with sync_playwright() as play:
    browser = play.chromium.launch(headless=True)
    try:
        verify_coc(browser)
        verify_artisan(browser)
        verify_dnd(browser)
        assert not errors, errors
    except Exception:
        for i, context in enumerate(browser.contexts):
            for page in context.pages:
                page.screenshot(path=out / f'failure-{i}.png', animations='disabled')
        raise
    finally:
        browser.close()
