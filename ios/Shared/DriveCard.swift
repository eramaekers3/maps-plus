import SwiftUI

/// The next turn, on the Lock Screen.
struct DriveCard: View {
    @Environment(\.paint) private var paint
    let destination: String
    let state: DriveAttributes.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 13) {
            HStack(spacing: 14) {
                Image(systemName: state.symbol)
                    .font(.system(size: 30, weight: .bold))
                    .foregroundStyle(paint.onTint)
                    .frame(width: 58, height: 58)
                    .background(paint.tint, in: RoundedRectangle(cornerRadius: paint.corner(18), style: .continuous))
                VStack(alignment: .leading, spacing: 1) {
                    Text(state.distance).font(paint.clock(31)).lineLimit(1)
                    Text(state.short).font(paint.body(17, strong: true)).lineLimit(1).minimumScaleFactor(0.8)
                }
                Spacer(minLength: 0)
            }
            Fill(part: state.part)
            HStack {
                Text(destination).lineLimit(1)
                Spacer()
                Text("\(miles) · arrive \(Text(state.arrive, style: .time))").monospacedDigit().lineLimit(1).layoutPriority(1)
            }
            .font(paint.body(14))
            .foregroundStyle(paint.muted.color)
        }
    }
    private var miles: String { state.milesLeft < 10 ? String(format: "%.1f mi", state.milesLeft) : "\(Int(state.milesLeft.rounded())) mi" }
}

/// The same, with the Dynamic Island held open.
struct DriveIsland: View {
    @Environment(\.paint) private var paint
    let state: DriveAttributes.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 14) {
                Image(systemName: state.symbol).font(.system(size: 32, weight: .bold)).foregroundStyle(paint.tint)
                Text(state.distance).font(paint.clock(31)).lineLimit(1).minimumScaleFactor(0.7)
                Spacer()
                VStack(alignment: .trailing, spacing: 0) {
                    Text("arrive").font(paint.body(13)).foregroundStyle(paint.muted.color)
                    Text(state.arrive, style: .time).font(paint.body(17, strong: true)).monospacedDigit()
                }
            }
            Text(state.turn).font(paint.body(19, strong: true)).lineLimit(2)
            if !state.then.isEmpty { Text(state.then).font(paint.body(15)).foregroundStyle(paint.muted.color).lineLimit(1) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// A bar that fills up, thick enough to read at a glance.
struct Fill: View {
    @Environment(\.paint) private var paint
    let part: Double
    var body: some View {
        GeometryReader { box in
            ZStack(alignment: .leading) {
                Capsule().fill(paint.track)
                Capsule().fill(paint.tint).frame(width: max(7, box.size.width * min(1, max(0, part))))
            }
        }
        .frame(height: 7)
    }
}

#if DEBUG
struct CardPreview: View {
    static let demo = DriveAttributes.ContentState(distance: "0.4 mi", turn: "Turn right onto Pine Lake Rd", street: "Pine Lake Rd", symbol: "arrow.turn.up.right", arrive: Date(timeIntervalSinceNow: 780), milesLeft: 6.2, short: "Right on Pine Lake Rd", then: "Then left on 40th St", part: 0.62)
    static let mine: Theme = { var t = Theme(); t.mode = "dark"; t.font = "unbounded"; t.more = ["home": "#30c766", "work": "#b26bff"]; return t }()
    static let light: Theme = { var t = mine; t.mode = "light"; return t }()
    private let e = GoEntry(date: .now, snap: .sample)
    private func go(_ t: Theme, _ wide: Bool) -> some View {
        GoFace(entry: e, wide: wide).padding(16).frame(width: wide ? 338 : 158, height: 158).themed(t).background { Backdrop(theme: t) }.clipShape(RoundedRectangle(cornerRadius: 24))
    }
    private func card(_ t: Theme) -> some View {
        DriveCard(destination: "Home", state: Self.demo).padding(16).themed(t).background { Backdrop(theme: t) }.clipShape(RoundedRectangle(cornerRadius: 26))
    }
    var body: some View {
        VStack(spacing: 10) {
            card(Self.mine)
            card(Self.light)
            DriveIsland(state: Self.demo).padding(16).themed(Self.mine, .dark).background(.black, in: RoundedRectangle(cornerRadius: 40))
            HStack(spacing: 22) { go(Self.mine, false); go(Self.light, false) }
            go(Self.mine, true)
        }
        .frame(width: 362)
        .fixedSize()
        .scaleEffect(0.7) // so it all fits on a small phone
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(white: 0.35))
    }
}
#endif
