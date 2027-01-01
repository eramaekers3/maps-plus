import base64
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    g=b.new_context(viewport={'width':1000,'height':760},color_scheme='dark').new_page()
    for n,u in {'kearney':'https://maps.apple.com/?ll=40.67,-99.08&z=14','denver':'https://maps.apple.com/?ll=39.78,-105.05&z=13','region':'https://maps.apple.com/?ll=40.0,-102.0&z=7'}.items():
        try:
            g.goto(u,timeout=40000); g.wait_for_timeout(14000)
            s=base64.b64encode(g.screenshot(type='jpeg',quality=80)).decode()
            print('URL',n,g.url,g.title())
            for i in range(0,len(s),3000): print(f'PIC {n} {s[i:i+3000]}')
        except Exception as e: print('ERR',n,str(e)[:200])
