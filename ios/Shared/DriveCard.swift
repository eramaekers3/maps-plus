import SwiftUI

/// The next turn, on the Lock Screen.
struct DriveCard: View {
    @Environment(\.paint) private var paint
    let destination: String
    let state: DriveAttributes.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack(spacing: 14) {
                Image(systemName: state.symbol)
                    .font(.system(size: 38, weight: .bold))
                    .foregroundStyle(paint.onTint)
                    .frame(width: 70, height: 70)
                    .background(paint.tint, in: RoundedRectangle(cornerRadius: paint.corner(20), style: .continuous))
                VStack(alignment: .leading, spacing: 0) {
                    Text(state.distance).font(paint.clock(38)).lineLimit(1).minimumScaleFactor(0.7)
                    Text(state.short).font(paint.body(20, strong: true)).lineLimit(2).minimumScaleFactor(0.7)
                }
                Spacer(minLength: 0)
            }
            Fill(part: state.part)
            HStack {
                Text(state.then.isEmpty ? destination : state.then).lineLimit(1)
                Spacer()
                Text("\(miles) · \(Text(state.arrive, style: .time))").monospacedDigit().lineLimit(1).layoutPriority(1)
            }
            .font(paint.body(15, strong: true))
            .foregroundStyle(paint.muted.color)
        }
    }
    private var miles: String { state.milesLeft < 10 ? String(format: "%.1f mi", state.milesLeft) : "\(Int(state.milesLeft.rounded())) mi" }
}

/// The Dynamic Island opened up, which it does by itself as a turn comes up: just the arrow, the
/// distance and the street, big enough to read from a dash mount.
struct DriveIsland: View {
    @Environment(\.paint) private var paint
    let state: DriveAttributes.ContentState

    var body: some View {
        HStack(spacing: 18) {
            Image(systemName: state.symbol).font(.system(size: 50, weight: .bold)).foregroundStyle(paint.tint).frame(minWidth: 58)
            VStack(alignment: .leading, spacing: 0) {
                Text(state.distance).font(paint.clock(42)).lineLimit(1).minimumScaleFactor(0.7)
                Text(state.short).font(paint.body(21, strong: true)).lineLimit(2).minimumScaleFactor(0.8)
            }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// On the watch without opening anything: the arrow, how far, and the street.
struct DriveWrist: View {
    @Environment(\.paint) private var paint
    let state: DriveAttributes.ContentState

    var body: some View {
        HStack(spacing: 9) {
            Image(systemName: state.symbol).font(.system(size: 32, weight: .bold)).foregroundStyle(paint.tint).frame(minWidth: 38)
            VStack(alignment: .leading, spacing: 0) {
                Text(state.distance).font(paint.clock(27)).lineLimit(1).minimumScaleFactor(0.7)
                Text(state.short).font(paint.body(15, strong: true)).lineLimit(2).minimumScaleFactor(0.75)
            }
            Spacer(minLength: 0)
        }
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
    static let demo = DriveAttributes.ContentState(distance: "0.4 mi", turn: "Turn right onto Pine Lake Rd", street: "Pine Lake Rd", symbol: "arrow.turn.up.right", arrive: Date(timeIntervalSinceNow: 780), milesLeft: 6.2, short: "2nd right on Pine Lake Rd", then: "Then left on 40th St", part: 0.62)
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
            DriveWrist(state: Self.demo).padding(8).frame(width: 190, height: 74).themed(Self.mine, .dark).background(.black, in: RoundedRectangle(cornerRadius: 22))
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
