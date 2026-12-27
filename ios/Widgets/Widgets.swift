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
                HStack(spacing: 5) {
                    Image(systemName: context.state.symbol).fontWeight(.bold).foregroundStyle(paint.tint)
                    // Close to the turn it widens: arrow and distance here, the street on the right.
                    if wide(context.state) { distance(context.state, paint) }
                }
            } compactTrailing: {
                if wide(context.state) {
                    Text(context.state.street).font(paint.body(15, strong: true)).lineLimit(1).minimumScaleFactor(0.75).frame(maxWidth: 96)
                } else {
                    distance(context.state, paint)
                }
            } minimal: {
                Image(systemName: context.state.symbol).fontWeight(.bold).foregroundStyle(paint.tint)
            }
            .keylineTint(paint.tint)
        }
    }

    private func wide(_ s: DriveAttributes.ContentState) -> Bool { s.near == true && !s.street.isEmpty }
    private func distance(_ s: DriveAttributes.ContentState, _ paint: Paint) -> some View {
        Text(s.distance).font(paint.body(15, strong: true)).monospacedDigit().lineLimit(1).fixedSize()
    }
}
