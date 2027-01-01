import json,base64,sys,os
from playwright.sync_api import sync_playwright
R=json.load(open('.maptest/route.json')); P=R['points']
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    for mode in ['light']:
        c=b.new_context(viewport={'width':402,'height':874},device_scale_factor=1,has_touch=True,is_mobile=True,permissions=['geolocation'],geolocation={'latitude':P[0][1],'longitude':P[0][0]},color_scheme=mode,service_workers='block')
        g=c.new_page(); errs=[]; off={'on':False}
        g.on('pageerror',lambda e:errs.append('PAGE '+str(e)[:200])); g.on('console',lambda m:m.type in('error','warning') and errs.append(m.text[:200]))
        def h(rt):
            u=rt.request.url
            if '/api/route' in u: return rt.fulfill(json={'routes':[R]})
            return rt.fulfill(json={'results':[dict(id='x',name='Pagosa Springs',address='CO',lat=P[-1][1],lon=P[-1][0])]})
        c.route('**/api/**',h)
        g.goto('http://localhost:4173/'); g.wait_for_timeout(6000)
        def shot(n): g.screenshot(path='/tmp/s.jpg',type='jpeg',quality=60); print(f'MAP-{mode}-{n}:'+base64.b64encode(open('/tmp/s.jpg','rb').read()).decode())
        g.locator('.searchbar').first.click(); g.locator('input').first.fill('pagosa'); g.wait_for_timeout(1200)
        g.locator('.list .row',has_text='Pagosa Springs').first.click(); g.wait_for_timeout(600); g.locator('.act',has_text='Directions').first.click(); g.wait_for_timeout(5000); shot('plan')
        g.locator('.act',has_text='Go').first.click(); g.wait_for_timeout(2000); g.wait_for_timeout(5000); shot('panel'); g.get_by_text('Car view').click()
        def near(lon,lat): return min(range(len(P)),key=lambda i:(P[i][0]-lon)**2+(P[i][1]-lat)**2)
        g.wait_for_timeout(12000)
        for n,(lon,lat) in {'lincoln':(-96.71,40.816),'kearney':(-99.08,40.668),'denver':(-104.98,39.85),'southfork':(-106.64,37.67),'pagosa':(-107.02,37.27)}.items():
            i=near(lon,lat)
            for k in range(3): c.set_geolocation({'latitude':P[min(len(P)-5,i+k)][1],'longitude':P[min(len(P)-5,i+k)][0],'accuracy':5}); g.wait_for_timeout(2500)
            g.wait_for_timeout(9000); shot(n)
        print('KEPT',mode,g.evaluate("caches.open('mapsplus-map').then(c=>c.keys()).then(k=>k.length)"))
        # no signal: does the saved map still draw?
        c.route('https://tiles.openfreemap.org/**',lambda r:r.abort())
        g.reload(); g.wait_for_timeout(15000); shot('offline')
        print('ERRORS',mode,list(dict.fromkeys(errs))[:12]); c.close()
