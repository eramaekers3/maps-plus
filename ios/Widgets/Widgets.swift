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
            let theme = context.state.theme ?? Theme.saved
            DriveCard(destination: context.attributes.destination, state: context.state)
                .padding(16)
                .themed(theme)
                .liveBackground(theme)
        } dynamicIsland: { context in
            let theme = context.state.theme ?? Theme.saved
            let paint = Paint(theme, dark: true)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.bottom) { DriveIsland(state: context.state).padding(.horizontal, 6).themed(theme, .dark) }
            } compactLeading: {
                Image(systemName: context.state.symbol).fontWeight(.bold).foregroundStyle(paint.tint)
            } compactTrailing: {
                Text(context.state.distance).font(paint.body(15, strong: true)).monospacedDigit()
            } minimal: {
                Image(systemName: context.state.symbol).fontWeight(.bold).foregroundStyle(paint.tint)
            }
            .keylineTint(paint.tint)
        }
    }
}
