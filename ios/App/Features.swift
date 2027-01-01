import UIKit

enum AppConfig {
    static let id = "maps"
    static let name = "maps+"
    static let url = URL(string: "https://maps-plus.vercel.app/")!
    static let background = UIColor(red: 0.114, green: 0.114, blue: 0.106, alpha: 1)
}

enum Features {
    @MainActor static func install(on web: Web) {
        // The site makes its page taller to make up for how home-screen apps are measured. Here
        // the page already gets the whole screen.
        web.inject("""
        (() => {
          const s = document.createElement('style');
          s.textContent = 'html { height: 100% !important; }';
          const add = () => (document.head || document.documentElement).appendChild(s);
          document.documentElement ? add() : document.addEventListener('DOMContentLoaded', add);
          document.addEventListener('DOMContentLoaded', add);
        })();
        """)
        Location.shared.install(on: web)
        Sounds.install(on: web)
        Drive.shared.install(on: web)
        WatchLink.shared.start()
        NaturalVoice.shared.tidy()
        WidgetBridge.install(on: web)
        ThemeBridge.install(on: web) { _ in Drive.shared.restyle() }
        GoTo.open = { web.open(path: "/#\($0)") }
    }
    @MainActor static func becameActive() {}
}
