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
        /// "Right on Pine Lake Rd"
        var short: String
        /// "Then left on 40th St"
        var then: String
        /// How much of the trip is behind you, 0 to 1.
        var part: Double
        /// The app's look when it was last updated.
        var theme: Theme?
        /// The turn is coming up: the small Dynamic Island widens to show the street.
        var near: Bool?
    }
    var destination: String
}
