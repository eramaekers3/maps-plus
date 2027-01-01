import base64
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.webkit.launch(); c=b.new_context(**{**p.devices['iPhone 15 Pro'],'geolocation':{'latitude':40.8136,'longitude':-96.7026},'permissions':['geolocation']})
    g=c.new_page(); errs=[]; g.on('pageerror',lambda e:errs.append(str(e)[:250]))
    c.add_init_script("window.plusNative={app:'maps',version:1,send:(n,a)=>{(window.sent=window.sent||[]).push([n,JSON.stringify(a).slice(0,90)]);return Promise.resolve(null)}}")
    g.goto('https://maps-plus.vercel.app/'); g.wait_for_timeout(8000)
    def shot(n):
        d=g.screenshot(type='jpeg',quality=45,scale='css'); s=base64.b64encode(d).decode()
        for i in range(0,len(s),3000): print(f'PIC {n} {s[i:i+3000]}')
    shot('home')
    g.locator('.searchbar').first.click(); g.locator('.searchbar input').first.fill('pagosa springs'); g.wait_for_timeout(3000)
    g.locator('.list .row',has_text='Pagosa Springs').first.click(); g.wait_for_timeout(800); g.locator('.act',has_text='Directions').first.click(); g.wait_for_timeout(9000); shot('plan')
    g.locator('.act',has_text='Stops').click(); g.wait_for_timeout(15000); shot('stops'); print('STOPS',g.locator('.filter-sum').inner_text(),g.locator('.list .row .rt > b').all_inner_texts()[:12])
    g.get_by_label('Back').click(); g.wait_for_timeout(600); g.locator('.act',has_text='Go').first.click(); g.wait_for_timeout(2500); g.get_by_text('Car view').click(); g.wait_for_timeout(9000); shot('car')
    print('SENT',sorted({x[0] for x in g.evaluate('sent')}),[x for x in g.evaluate('sent') if x[0].startswith('sound')][:5]); print('ERRS',errs)
