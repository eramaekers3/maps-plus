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
    var tint: Color { Color(hex: snap?.accent, or: Look.tint) }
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
    let entry: GoEntry
    var body: some View {
        if family == .accessoryCircular {
            ZStack { AccessoryWidgetBackground(); Image(systemName: "magnifyingglass").font(.title2.weight(.semibold)).widgetAccentable() }
                .widgetURL(URL(string: "plus://open/#search")).containerBackground(.clear, for: .widget).accessibilityLabel("Search maps+")
        } else {
            GoFace(entry: entry, wide: family == .systemMedium).containerBackground(Look.background, for: .widget)
        }
    }
}

struct GoFace: View {
    let entry: GoEntry
    let wide: Bool

    private func icon(_ kind: String) -> String { ["home": "house.fill", "work": "briefcase.fill", "fav": "heart.fill", "trip": "point.topleft.down.to.point.bottomright.curvepath.fill"][kind] ?? "clock.fill" }
    private func color(_ kind: String) -> Color {
        switch kind {
        case "home": Color(red: 0.49, green: 0.77, blue: 1)
        case "work": Color(red: 0.95, green: 0.72, blue: 0.5)
        case "fav": Color(red: 1, green: 0.53, blue: 0.72)
        case "trip": entry.tint
        default: Color(red: 0.72, green: 0.74, blue: 0.76)
        }
    }

    var body: some View {
        let places = Array((entry.snap?.places ?? []).prefix(wide ? 4 : 2))
        VStack(spacing: wide ? 14 : 10) {
            Button(intent: GoTo("search")) {
                HStack(spacing: 7) {
                    Image(systemName: "magnifyingglass").fontWeight(.semibold).foregroundStyle(entry.tint)
                    Text("Where to?").foregroundStyle(.white.opacity(0.75)).lineLimit(1)
                    Spacer(minLength: 0)
                }
                .font(.system(size: wide ? 16 : 15, weight: .medium, design: .rounded))
                .padding(.horizontal, 13)
                .frame(height: 42)
                .background(.white.opacity(0.1), in: Capsule())
            }
            .buttonStyle(.plain)
            if places.isEmpty {
                Text(entry.snap == nil ? "Open maps+ once to fill this in" : "Save Home and Work in maps+").font(.system(size: 13, weight: .medium, design: .rounded)).foregroundStyle(.white.opacity(0.7)).multilineTextAlignment(.center).frame(maxHeight: .infinity)
            } else {
                HStack(alignment: .top, spacing: 6) {
                    ForEach(Array(places.enumerated()), id: \.offset) { _, p in
                        Button(intent: GoTo("go=\(p.go)")) {
                            VStack(spacing: 5) {
                                Image(systemName: icon(p.kind)).font(.system(size: 19, weight: .semibold)).foregroundStyle(color(p.kind)).frame(width: 46, height: 46).background(color(p.kind).opacity(0.18), in: Circle()).widgetAccentable()
                                Text(p.name).font(.system(size: 12.5, weight: .semibold, design: .rounded)).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.8)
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
