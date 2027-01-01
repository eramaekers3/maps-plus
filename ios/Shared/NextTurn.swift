import Foundation

/// The next turn, as the iPhone tells the watch about it.
struct NextTurn: Codable, Equatable {
    /// "0.4 mi"
    var distance = ""
    /// SF Symbol for the turn.
    var symbol = "arrow.up"
    /// "2nd right on Pine Lake Rd"
    var short = ""
    /// "Then left on 40th St"
    var then = ""
    var arrive = Date()
    var milesLeft = 0.0
    var destination = ""
    /// Close enough to get ready.
    var near = false
    /// When the iPhone sent it.
    var at = Date()
    /// The turns from here on, so the watch can keep going by itself if the iPhone goes quiet.
    var turns: [Turn] = []

    struct Turn: Codable, Equatable {
        var lat: Double, lon: Double
        var symbol: String, short: String
        var side: Buzz.Side
    }

    var data: Data? { try? JSONEncoder().encode(self) }
    init() {}
    init?(_ data: Data?) {
        guard let data, let t = try? JSONDecoder().decode(NextTurn.self, from: data) else { return nil }
        self = t
    }
}

/// When your wrist buzzes: once as a turn gets close, once at the turn.
struct Buzz {
    enum Side: String, Codable { case left, right, other, arrive }
    enum Kind: String { case close, now }
    private var turn = -1.0
    private var close = false, now = false

    /// `turn` is anything that's different for each turn.
    mutating func check(turn: Double, to: Double, speed: Double) -> Kind? {
        if turn != self.turn {
            self.turn = turn
            now = false
            // Turns that come right after another: only the buzz at the turn.
            close = to < 60
        }
        if !now, to <= max(25, speed * 4) {
            now = true
            close = true
            return .now
        }
        if !close, to <= max(150, speed * 20) {
            close = true
            return .close
        }
        return nil
    }
}
