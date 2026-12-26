import ActivityKit
import SwiftUI
import WidgetKit

@main
struct Widgets: WidgetBundle {
    var body: some Widget {
        GoWidget()
        HomeWidget()
        DriveWidget()
    }
}

struct DriveWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: DriveAttributes.self) { context in
            DriveCard(destination: context.attributes.destination, state: context.state)
                .padding(16)
                .foregroundStyle(.white)
                .activityBackgroundTint(Look.background)
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.bottom) { DriveIsland(state: context.state).padding(.horizontal, 6) }
            } compactLeading: {
                Image(systemName: context.state.symbol).fontWeight(.bold).foregroundStyle(Look.tint)
            } compactTrailing: {
                Text(context.state.distance).monospacedDigit()
            } minimal: {
                Image(systemName: context.state.symbol).fontWeight(.bold).foregroundStyle(Look.tint)
            }
        }
    }
}
