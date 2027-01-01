import CoreLocation
import SwiftUI
import WatchConnectivity
import WatchKit

/// The next turn on your wrist, with a buzz as it gets close. The iPhone does the directions and
/// sends each change; if it goes quiet, the watch carries on to the next few turns by itself.
@main
struct MapsWatchApp: App {
    @StateObject private var store = Store.shared
    @Environment(\.scenePhase) private var phase
    var body: some Scene {
        WindowGroup {
            Group {
                if let turn = store.turn { TurnFace(turn: turn) } else { Waiting() }
            }
            .themed(store.theme, .dark)
        }
        .onChange(of: phase) { _, now in if now == .active { store.hello() } }
    }
}

@MainActor
final class Store: NSObject, ObservableObject {
    static let shared = Store()
    @Published private(set) var turn: NextTurn?
    @Published private(set) var theme = Theme.saved
    private let location = CLLocationManager()
    private var heard = Date.distantPast
    private var buzz = Buzz()
    private var closest = Double.infinity

    override init() {
        super.init()
        #if DEBUG
        if let demo = ProcessInfo.processInfo.environment["PLUS_DEMO"] {
            var t = NextTurn()
            t.symbol = "arrow.turn.up.right"
            t.distance = demo == "near" ? "500 ft" : "12 mi"
            t.short = demo == "near" ? "2nd right on Pagosa St" : "Right on US-160"
            t.then = "Then left on N 8th St"
            t.near = demo == "near"
            t.milesLeft = demo == "near" ? 1.4 : 148
            t.arrive = Date(timeIntervalSinceNow: 8000)
            turn = demo == "idle" ? nil : t
            return
        }
        #endif
        location.delegate = self
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// Asks the iPhone for where things are.
    func hello() {
        guard WCSession.default.activationState == .activated, WCSession.default.isReachable else { return }
        WCSession.default.sendMessage(["hello": true], replyHandler: nil)
    }

    func got(_ info: [String: Any]) {
        if let look = (info["theme"] as? Data).flatMap(Theme.init), look != theme { theme = look; look.save() }
        if info["end"] as? Bool == true { return stop() }
        guard let next = NextTurn(info["turn"] as? Data) else { return }
        // Left over from a drive that was cut off, or older than what's showing.
        guard next.at.timeIntervalSinceNow > -900, next.at >= (turn?.at ?? .distantPast) else { return }
        heard = Date()
        closest = .infinity
        if turn == nil { start() }
        turn = next
        if let kind = (info["buzz"] as? String).flatMap(Buzz.Kind.init) { play(kind, (info["side"] as? String).flatMap(Buzz.Side.init) ?? .other) }
    }

    // Following your location is what lets a directions app keep running, and buzz, with your wrist down.
    private func start() {
        if location.authorizationStatus == .notDetermined { location.requestWhenInUseAuthorization() }
        if (Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String] ?? []).contains("location") { location.allowsBackgroundLocationUpdates = true }
        location.desiredAccuracy = kCLLocationAccuracyBest
        location.startUpdatingLocation()
    }
    private func stop() {
        turn = nil
        location.stopUpdatingLocation()
    }

    private func play(_ kind: Buzz.Kind, _ side: Buzz.Side) {
        let feel: WKHapticType
        switch side {
        case .left: feel = .navigationLeftTurn
        case .right: feel = .navigationRightTurn
        case .arrive: feel = .success
        case .other: feel = .navigationGenericManeuver
        }
        let tracking = location.authorizationStatus == .authorizedWhenInUse || location.authorizationStatus == .authorizedAlways
        // The turn buzzes only work while following your location.
        let use = tracking || side == .arrive ? feel : .notification
        WKInterfaceDevice.current().play(use)
        // Twice at the turn itself.
        if kind == .now { DispatchQueue.main.asyncAfter(deadline: .now() + 0.9) { WKInterfaceDevice.current().play(use) } }
    }

    /// The iPhone has gone quiet: work out the distance here.
    private func alone(_ fix: CLLocation) {
        guard Date().timeIntervalSince(heard) > 10, fix.horizontalAccuracy >= 0, fix.horizontalAccuracy < 100, var t = turn else { return }
        guard let next = t.turns.first else {
            if Date().timeIntervalSince(heard) > 1200 { stop() }
            return
        }
        let to = Route.distance((fix.coordinate.longitude, fix.coordinate.latitude), (next.lon, next.lat))
        closest = min(closest, to)
        if closest < 80, to > closest + 40 { // past it
            t.turns.removeFirst()
            closest = .infinity
            turn = t
            return
        }
        t.distance = TurnAlerts.short(to)
        t.symbol = next.symbol
        t.short = next.short
        t.then = ""
        t.near = to < max(300, fix.speed * 30)
        turn = t
        if let kind = buzz.check(turn: next.lat * 1000 + next.lon, to: to, speed: max(0, fix.speed)) { play(kind, next.side) }
    }
}

extension Store: CLLocationManagerDelegate {
    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let fix = locations.last else { return }
        Task { @MainActor in self.alone(fix) }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}

extension Store: WCSessionDelegate {
    nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        let last = session.receivedApplicationContext
        Task { @MainActor in
            self.got(last)
            self.hello()
        }
    }
    nonisolated func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) { Task { @MainActor in self.got(context) } }
    nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        replyHandler([:])
        Task { @MainActor in self.got(message) }
    }
    nonisolated func sessionReachabilityDidChange(_ session: WCSession) { Task { @MainActor in self.hello() } }
}

struct TurnFace: View {
    @Environment(\.paint) private var paint
    let turn: NextTurn
    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack(spacing: 10) {
                Image(systemName: turn.symbol)
                    .font(.system(size: 36, weight: .bold))
                    .foregroundStyle(turn.near ? paint.onTint : paint.tint)
                    .frame(width: 60, height: 60)
                    .background(turn.near ? paint.tint : paint.button, in: RoundedRectangle(cornerRadius: paint.corner(18), style: .continuous))
                Text(turn.distance).font(paint.clock(36)).lineLimit(1).minimumScaleFactor(0.55)
            }
            Text(turn.short).font(paint.body(21, strong: true)).lineLimit(3).minimumScaleFactor(0.75)
            if !turn.then.isEmpty { Text(turn.then).font(paint.body(14)).foregroundStyle(paint.muted.color).lineLimit(1) }
            Spacer(minLength: 0)
            HStack {
                Text(turn.arrive, style: .time)
                Spacer()
                Text(turn.milesLeft < 10 ? String(format: "%.1f mi", turn.milesLeft) : "\(Int(turn.milesLeft.rounded())) mi")
            }
            .font(paint.body(15, strong: true))
            .foregroundStyle(paint.muted.color)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .padding(.horizontal, 6)
    }
}

struct Waiting: View {
    @Environment(\.paint) private var paint
    var body: some View {
        VStack(spacing: 10) {
            Image(systemName: "location.north.fill").font(.system(size: 34)).foregroundStyle(paint.tint)
            Text("Start a drive in maps+ on your iPhone").font(paint.body(17, strong: true)).multilineTextAlignment(.center)
            Text("Turns show up here").font(paint.body(14)).foregroundStyle(paint.muted.color)
        }
    }
}
