import ActivityKit
import SwiftUI
import WidgetKit

enum Look {
    static let tint = Color(red: 0.47, green: 0.72, blue: 1)
    static let background = Color(red: 0.114, green: 0.114, blue: 0.106)
}

@main
struct Widgets: WidgetBundle {
    var body: some Widget { DriveWidget() }
}

struct DriveWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: DriveAttributes.self) { context in
            let s = context.state
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 14) {
                    Image(systemName: s.symbol).font(.system(size: 34, weight: .bold)).foregroundStyle(Look.tint).frame(width: 44)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(s.distance).font(.system(.title, design: .rounded).weight(.bold)).monospacedDigit()
                        Text(s.street.isEmpty ? s.turn : s.street).font(.headline).lineLimit(1)
                    }
                    Spacer(minLength: 0)
                }
                HStack {
                    Text(context.attributes.destination).lineLimit(1)
                    Spacer()
                    Text("\(miles(s.milesLeft)) · \(s.arrive, style: .time)").monospacedDigit().lineLimit(1).layoutPriority(1)
                }
                .font(.subheadline)
                .foregroundStyle(.secondary)
            }
            .padding(16)
            .foregroundStyle(.white)
            .activityBackgroundTint(Look.background)
            .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            let s = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image(systemName: s.symbol).font(.title.weight(.bold)).foregroundStyle(Look.tint).padding(.leading, 6)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(s.arrive, style: .time).font(.headline).monospacedDigit()
                }
                DynamicIslandExpandedRegion(.center) {
                    Text(s.distance).font(.system(.title2, design: .rounded).weight(.bold)).monospacedDigit()
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Text(s.turn).font(.headline).lineLimit(2).multilineTextAlignment(.center)
                }
            } compactLeading: {
                Image(systemName: s.symbol).fontWeight(.bold).foregroundStyle(Look.tint)
            } compactTrailing: {
                Text(s.distance).monospacedDigit()
            } minimal: {
                Image(systemName: s.symbol).fontWeight(.bold).foregroundStyle(Look.tint)
            }
        }
    }

    private func miles(_ m: Double) -> String { m < 10 ? String(format: "%.1f mi", m) : "\(Int(m.rounded())) mi" }
}
