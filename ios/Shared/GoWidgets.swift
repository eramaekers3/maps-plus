import AppIntents
import SwiftUI
import WidgetKit

/// The places maps+ last told us about (src/lib/widget.js).
struct GoSnap: Codable {
    struct Place: Codable { var go: String; var name: String; var kind: String }
    var accent: String?
    var places: [Place]

    static let sample = GoSnap(accent: nil, places: [Place(go: "home", name: "Home", kind: "home"), Place(go: "work", name: "Work", kind: "work"), Place(go: "", name: "Gym", kind: "fav"), Place(go: "", name: "Family", kind: "fav"), Place(go: "", name: "Scooter’s", kind: "recent")])
}

/// Opens maps+ with directions to a place, or ready to search.
struct GoTo: AppIntent {
    static let title: LocalizedStringResource = "Open in maps+"
    static let isDiscoverable = false
    static let openAppWhenRun = true
    @MainActor static var open: ((String) -> Void)?
    @Parameter(title: "Page") var page: String
    init() {}
    init(_ page: String) { self.page = page }
    @MainActor func perform() async throws -> some IntentResult { Self.open?(page); return .result() }
}

struct GoEntry: TimelineEntry {
    var date: Date
    var snap: GoSnap?
}
struct GoProvider: TimelineProvider {
    func placeholder(in context: Context) -> GoEntry { GoEntry(date: .now, snap: .sample) }
    func getSnapshot(in context: Context, completion: @escaping (GoEntry) -> Void) { completion(GoEntry(date: .now, snap: Snap.read(GoSnap.self) ?? (context.isPreview ? .sample : nil))) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<GoEntry>) -> Void) { completion(Timeline(entries: [GoEntry(date: .now, snap: Snap.read(GoSnap.self))], policy: .never)) }
}

struct GoWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "maps.go", provider: GoProvider()) { GoWidgetView(entry: $0) }
            .configurationDisplayName("Go")
            .description("Search, or directions to your places with one tap.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular])
    }
}
struct HomeWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "maps.home", provider: GoProvider()) { _ in
            ZStack { AccessoryWidgetBackground(); Image(systemName: "house.fill").font(.title2).widgetAccentable() }
                .widgetURL(URL(string: "plus://open/#go=home")).containerBackground(.clear, for: .widget).accessibilityLabel("Directions home")
        }
        .configurationDisplayName("Home")
        .description("Directions home.")
        .supportedFamilies([.accessoryCircular])
    }
}

struct GoWidgetView: View {
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var mode
    let entry: GoEntry
    var body: some View {
        if family == .accessoryCircular {
            ZStack { AccessoryWidgetBackground(); Image(systemName: "magnifyingglass").font(.title2.weight(.semibold)).widgetAccentable() }
                .widgetURL(URL(string: "plus://open/#search")).containerBackground(.clear, for: .widget).accessibilityLabel("Search maps+")
        } else {
            let theme = Theme.saved
            GoFace(entry: entry, wide: family == .systemMedium).themed(theme, mode == .fullColor ? .page : .dark).containerBackground(for: .widget) { Backdrop(theme: theme) }
        }
    }
}

struct GoFace: View {
    @Environment(\.paint) private var paint
    let entry: GoEntry
    let wide: Bool

    private func icon(_ kind: String) -> String { ["home": "house.fill", "work": "briefcase.fill", "fav": "heart.fill", "trip": "point.topleft.down.to.point.bottomright.curvepath.fill"][kind] ?? "clock.fill" }
    /// The same colors as on the app's home card.
    private func color(_ kind: String) -> RGB {
        switch kind {
        case "home": paint.extra("home", paint.accent)
        case "work": paint.extra("work", paint.accent)
        case "fav": RGB(0xff4f7b)
        case "trip": paint.accent
        default: paint.muted
        }
    }

    var body: some View {
        let places = Array((entry.snap?.places ?? []).prefix(wide ? 4 : 2))
        VStack(spacing: wide ? 14 : 10) {
            Button(intent: GoTo("search")) {
                HStack(spacing: 7) {
                    Image(systemName: "magnifyingglass").fontWeight(.semibold).foregroundStyle(paint.tintWord)
                    Text("Where to?").foregroundStyle(paint.muted.color).lineLimit(1).minimumScaleFactor(0.8)
                    Spacer(minLength: 0)
                }
                .font(paint.body(wide ? 16 : 15))
                .padding(.horizontal, wide ? 13 : 10)
                .frame(height: 42)
                .background(paint.button, in: paint.pill)
            }
            .buttonStyle(.plain)
            if places.isEmpty {
                Text(entry.snap == nil ? "Open maps+ once to fill this in" : "Save Home and Work in maps+").font(paint.body(13)).foregroundStyle(paint.muted.color).multilineTextAlignment(.center).frame(maxHeight: .infinity)
            } else {
                HStack(alignment: .top, spacing: 6) {
                    ForEach(Array(places.enumerated()), id: \.offset) { _, p in
                        let c = color(p.kind)
                        Button(intent: GoTo("go=\(p.go)")) {
                            VStack(spacing: 5) {
                                Image(systemName: icon(p.kind)).font(.system(size: 19, weight: .semibold)).foregroundStyle(paint.word(c)).frame(width: 46, height: 46).background(c.color.opacity(paint.dark ? 0.24 : 0.2), in: Circle()).widgetAccentable()
                                Text(p.name).font(paint.body(12.5, strong: true)).foregroundStyle(paint.ink.color).lineLimit(1).minimumScaleFactor(0.8)
                            }
                            .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
        .frame(maxHeight: .infinity)
    }
}
