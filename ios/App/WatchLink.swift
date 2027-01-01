import Foundation
import WatchConnectivity

/// Keeps the watch app up to date during a drive.
@MainActor
final class WatchLink: NSObject {
    static let shared = WatchLink()
    private var heardBack = -100.0
    private var sentAt = -100.0
    private var sent: NextTurn?
    private var clock: Double { ProcessInfo.processInfo.systemUptime }
    private var session: WCSession? {
        guard WCSession.isSupported(), WCSession.default.activationState == .activated, WCSession.default.isPaired else { return nil }
        return .default
    }

    func start() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// There's a watch to show turns on.
    var paired: Bool { session != nil }
    /// The watch app is open and answering, so it does the buzzing.
    var live: Bool { clock - heardBack < 8 }

    /// `turn` holds the next dozen turns. `buzz`: your wrist buzzes with this one.
    func send(_ turn: NextTurn, buzz: (Buzz.Kind, Buzz.Side)? = nil, fresh: Bool = false) {
        guard let session, session.isWatchAppInstalled else { return }
        let changed = sent?.short != turn.short || sent?.turns.count != turn.turns.count
        guard buzz != nil || fresh || changed || clock - sentAt >= 1.4 else { return }
        sent = turn
        sentAt = clock
        // Kept for when the watch app opens.
        if fresh || changed, let data = turn.data {
            try? session.updateApplicationContext(["turn": data, "theme": ThemeBridge.now.data ?? Data()])
        }
        guard session.isReachable else { return }
        var short = turn
        short.turns = Array(turn.turns.prefix(4))
        guard let data = short.data else { return }
        var message: [String: Any] = ["turn": data]
        if let buzz { message["buzz"] = buzz.0.rawValue; message["side"] = buzz.1.rawValue }
        session.sendMessage(message, replyHandler: { _ in Task { @MainActor in self.heardBack = self.clock } }, errorHandler: { _ in })
    }

    func end() {
        sent = nil
        heardBack = -100
        guard let session, session.isWatchAppInstalled else { return }
        try? session.updateApplicationContext(["end": true, "at": Date().timeIntervalSince1970])
        if session.isReachable { session.sendMessage(["end": true], replyHandler: { _ in }, errorHandler: { _ in }) }
    }
}

extension WatchLink: WCSessionDelegate {
    nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {}
    nonisolated func sessionDidBecomeInactive(_ session: WCSession) {}
    nonisolated func sessionDidDeactivate(_ session: WCSession) { session.activate() }
    // The watch app just opened.
    nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any]) { Task { @MainActor in Drive.shared.restyle() } }
}
