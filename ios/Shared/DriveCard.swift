import SwiftUI

enum Look {
    static let tint = Color(red: 0.47, green: 0.72, blue: 1)
    static let onTint = Color(red: 0.08, green: 0.08, blue: 0.1)
    static let background = Color(red: 0.114, green: 0.114, blue: 0.106)
}

/// The next turn, on the Lock Screen.
struct DriveCard: View {
    let destination: String
    let state: DriveAttributes.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 13) {
            HStack(spacing: 14) {
                Image(systemName: state.symbol)
                    .font(.system(size: 30, weight: .bold))
                    .foregroundStyle(Look.onTint)
                    .frame(width: 58, height: 58)
                    .background(Look.tint, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                VStack(alignment: .leading, spacing: 0) {
                    Text(state.distance).font(.system(size: 31, weight: .bold, design: .rounded)).monospacedDigit()
                    Text(state.short).font(.headline).lineLimit(1).minimumScaleFactor(0.8)
                }
                Spacer(minLength: 0)
            }
            Fill(part: state.part)
            HStack {
                Text(destination).lineLimit(1)
                Spacer()
                Text("\(miles) · arrive \(Text(state.arrive, style: .time))").monospacedDigit().lineLimit(1).layoutPriority(1)
            }
            .font(.subheadline)
            .foregroundStyle(.secondary)
        }
    }
    private var miles: String { state.milesLeft < 10 ? String(format: "%.1f mi", state.milesLeft) : "\(Int(state.milesLeft.rounded())) mi" }
}

/// The same, with the Dynamic Island held open.
struct DriveIsland: View {
    let state: DriveAttributes.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 14) {
                Image(systemName: state.symbol).font(.system(size: 32, weight: .bold)).foregroundStyle(Look.tint)
                Text(state.distance).font(.system(size: 31, weight: .bold, design: .rounded)).monospacedDigit()
                Spacer()
                VStack(alignment: .trailing, spacing: 0) {
                    Text("arrive").font(.footnote).foregroundStyle(.secondary)
                    Text(state.arrive, style: .time).font(.headline).monospacedDigit()
                }
            }
            Text(state.turn).font(.title3.weight(.semibold)).lineLimit(2)
            if !state.then.isEmpty { Text(state.then).font(.subheadline).foregroundStyle(.secondary).lineLimit(1) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// A bar that fills up, thick enough to read at a glance.
struct Fill: View {
    let part: Double
    var body: some View {
        GeometryReader { box in
            ZStack(alignment: .leading) {
                Capsule().fill(.white.opacity(0.18))
                Capsule().fill(Look.tint).frame(width: max(6, box.size.width * min(1, max(0, part))))
            }
        }
        .frame(height: 6)
    }
}

#if DEBUG
struct CardPreview: View {
    static let demo = DriveAttributes.ContentState(distance: "0.4 mi", turn: "Turn right onto Pine Lake Rd", street: "Pine Lake Rd", symbol: "arrow.turn.up.right", arrive: Date(timeIntervalSinceNow: 780), milesLeft: 6.2, short: "Right on Pine Lake Rd", then: "Then left on 40th St", part: 0.62)
    var body: some View {
        VStack(spacing: 24) {
            DriveCard(destination: "Home", state: Self.demo).padding(16).background(Look.background, in: RoundedRectangle(cornerRadius: 26))
            DriveIsland(state: Self.demo).padding(16).background(.black, in: RoundedRectangle(cornerRadius: 40))
            GoFace(entry: GoEntry(date: .now, snap: .sample), wide: true).frame(width: 332, height: 138).padding(16).background(Look.background, in: RoundedRectangle(cornerRadius: 26))
            GoFace(entry: GoEntry(date: .now, snap: .sample), wide: false).frame(width: 138, height: 138).padding(16).background(Look.background, in: RoundedRectangle(cornerRadius: 26))
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 12)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(white: 0.35))
        .environment(\.colorScheme, .dark)
    }
}
#endif
