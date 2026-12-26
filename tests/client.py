"""Run with python tests/client.py after installing Playwright and Chromium."""
import re
from pathlib import Path
from playwright.sync_api import sync_playwright

web = Path(__file__).resolve().parents[1] / "src/Web"
entry = web / "holyarrs-requests.js"
source = entry.read_text(encoding="utf-8")
pattern = r"/\* include ([a-z-]+\.js) \*/"
assert sorted(re.findall(pattern, source)) == sorted(p.name for p in web.glob("*.js") if p != entry)
# ASP.NET reserves these names in routes: a parameter called {action} never matches.
for f in (web.parent / "Api").glob("*.cs"):
    assert not re.search(r"\[Http\w+\(\"[^\"]*\{(action|controller|area|page)\b", f.read_text(encoding="utf-8")), f.name
source = re.sub(pattern, lambda m: (web / m[1]).read_text(encoding="utf-8"), source)
source = source.rstrip().removesuffix("})();") + """
window.testClient = { openModal, mountView, renderCalendar, adminPanel, cached, cacheSize: () => Object.keys(cache).length };
})();
"""
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 375, "height": 720})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/*", lambda route: route.fulfill(content_type="text/html", body="""
        <html lang="en"><body style="background:#15171a;color:white;font:16px sans-serif">
        <div id="searchPage"><input type="search"></div><div id="panel"></div></body></html>"""))
    page.goto("https://test.invalid/#/search")
    page.set_default_timeout(3000)
    page.evaluate("""() => {
        window.setInterval = () => 0;
        window.ApiClient = {accessToken: () => 'test', getUrl: x => x, getCurrentUserId: () => 'u'};
        window.calls = [];
        window.fetch = async (url, opts) => {
            calls.push([url, opts.body]);
            let data = {};
            if (url.includes('/Show?')) data = {seasons: ['none','have','requested','partial','none'].map((state, number) => ({state,number}))};
            if (url.includes('/Options')) data = {isAdmin:true, folders:[{id:7,label:'Shows',path:'/shows'}],rules:[]};
            if (url.endsWith('/Ask')) data = await new Promise(resolve => window.finish = resolve);
            if (url.includes('Search?query=old')) data = await new Promise(resolve => window.old = resolve);
            if (url.includes('Search?query=new')) data = {results:[{name:'New',kind:'show',status:'requested'},{name:'Owned',kind:'movie',status:'available'}]};
            if (url.includes('Admin/Title?')) data = {titleId:9, releases:[{name:'Large',passed:true,size:300},{name:'Small',passed:false,size:100}]};
            return {ok:true,json:async () => data};
        };
    }""")
    page.add_script_tag(content=source)
    assert not errors, errors
    page.evaluate("testClient.openModal({kind:'show',name:'Demo',tmdbId:'15',status:'none'})")
    page.locator(".har-tools button").click()
    assert page.locator(".har-locked:visible").count() == 0
    assert page.locator(".har-seasons input:checked").count() == 2
    assert not page.locator(".har-seasons input").first.is_checked()
    assert page.locator(".har-modal").evaluate("e => e.scrollWidth <= e.clientWidth + 1")
    page.locator(".har-opts summary").click()
    page.locator(".har-opts select").first.select_option("7")
    page.locator(".har-go").click()
    assert page.locator(".har-seasons input:enabled").count() == 0
    page.evaluate("finish({state:'Partial',titleId:9,failedSeasons:[4],searchStarted:true})")
    page.get_by_text("Retry failed seasons").click()
    page.wait_for_selector(".har-seasons")
    assert page.evaluate("calls.map(c=>c[0]).filter(u=>u.endsWith('/Ask')||u.includes('/Admin/'))") == [
        "HolyArrsRequests/Ask", "HolyArrsRequests/Admin/Title/9/Season/4?keep=true", "HolyArrsRequests/Admin/Title/9/Search"]
    page.locator(".har-close").click()
    field = page.locator("input[type=search]")
    field.fill("o")
    page.wait_for_timeout(360)
    assert not page.evaluate("calls.some(c=>c[0].includes('query='))")
    field.fill("old")
    page.wait_for_function("typeof old === 'function'")
    field.fill("ne")
    field.fill("new")
    page.wait_for_selector(".har-card")
    page.evaluate("old({results:[{name:'Stale',status:'none'}]})")
    page.get_by_text("Hide in library").click()
    assert page.locator(".har-title").all_text_contents() == ["New"]
    assert not page.evaluate("calls.some(c=>c[0].endsWith('query=ne'))")
    page.evaluate("testClient.adminPanel(panel,{kind:'show',tmdbId:15},true)")
    page.locator("#panel select").last.select_option("2")
    assert page.locator(".har-rel-name").all_text_contents() == ["Small", "Large"]
    page.locator("#panel select").first.select_option("1")
    assert page.locator(".har-rel-name").all_text_contents() == ["Large"]
    page.evaluate("""() => {
        const ep = {titleKind:'show',kind:'episode',name:'Show',season:2,episode:1,episodeName:'Secret',image:'still.jpg',date:'2099-01-01'};
        testClient.renderCalendar({root:panel,filter:'show',data:{entries:[ep,{...ep,episode:2}]}});
    }""")
    page.locator('[data-cal="premieres"]').click()
    page.locator('[data-cal="spoilers"]').click()
    assert page.locator(".har-cal").count() == 1
    assert "Secret" not in page.locator(".har-cal").inner_html()
    assert "Secret" not in page.locator(".har-cal").get_attribute("aria-label")
    # Downloads: only own ones get buttons, and moving numbers never redraw the cards.
    page.evaluate("""() => {
        const row = (id, canControl) => ({id, canControl, title:'Film ' + id, phase:'downloading', progress:.1, speed:2097152, size:1e9, etaSeconds:600});
        window.activity = {isAdmin:false, scope:'mine', recent:[], requests:[], downloads:[row(1, true), row(2, false)]};
        const before = window.fetch;
        window.fetch = async (url, opts) => url.includes('/Activity') ? {ok:true, json:async () => JSON.parse(JSON.stringify(activity))} : before(url, opts);
        panel.innerHTML = '';
        testClient.mountView(panel, 'downloads');
    }""")
    page.wait_for_selector(".har-dl")
    assert page.locator(".har-dl-acts").count() == 1
    page.evaluate("window.firstCard = document.querySelector('.har-dl'); activity.downloads[0].progress = .42")
    page.get_by_role("button", name="Refresh").click()
    page.wait_for_function("document.querySelector('.har-dl-line').textContent.startsWith('42%')")
    assert page.evaluate("firstCard.isConnected && firstCard.querySelector('.har-bar-fill').style.width === '42%'")
    page.evaluate("activity.downloads[0].phase = 'paused'")
    page.get_by_role("button", name="Refresh").click()
    page.get_by_role("button", name="Resume").wait_for()
    assert not page.evaluate("firstCard.isConnected")
    page.evaluate("() => {for(let n=0;n<150;n++) testClient.cached('q:'+n,10000,async()=>n)}")
    assert page.evaluate("testClient.cacheSize()") == 128
    assert not errors, errors
    browser.close()
    print("Client module, season, retry, search, release, calendar and cache checks passed.")
