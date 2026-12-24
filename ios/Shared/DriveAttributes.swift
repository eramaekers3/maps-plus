import ActivityKit
import Foundation

struct DriveAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// "0.4 mi"
        var distance: String
        var turn: String
        var street: String
        /// SF Symbol for the turn.
        var symbol: String
        var arrive: Date
        var milesLeft: Double
    }
    var destination: String
}
