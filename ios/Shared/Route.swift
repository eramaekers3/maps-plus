import Foundation

/// A route and where you are on it. Mirrors src/lib/geo.js and src/lib/alerts.js, so directions with
/// the screen off match the ones in the app. Plain math, tested in ios/Tests.
struct Route {
    struct Step {
        var offset: Double
        var time: Double
        var msg: String
        var street: String
        var maneuver: String
        var type: String
        var roads: [String]
        var arrives: Bool { maneuver.contains("ARRIVE") }
        /// "Right on Pine Lake Rd": the turn, short enough for the Lock Screen.
        var short: String {
            if arrives { return "Arrive" }
            let m = maneuver
            if street.isEmpty || m.contains("EXIT") || m.contains("ROUNDABOUT") || m.contains("WAYPOINT") { return msg }
            if m.contains("UTURN") || m.contains("U_TURN") { return "U-turn on \(street)" }
            if m.contains("MOTORWAY") || m.contains("ENTER") { return "Onto \(street)" }
            let side = m.contains("LEFT") ? "left" : m.contains("RIGHT") ? "right" : ""
            if side.isEmpty { return msg }
            return m.hasPrefix("KEEP_") || m.hasPrefix("BEAR_") ? "Keep \(side) for \(street)" : "\(side.capitalized) on \(street)"
        }
        /// "Then left on 40th St"
        var then: String { "Then " + short.prefix(1).lowercased() + short.dropFirst() }
    }
    struct Spot {
        var index: Int
        /// How far off the road.
        var meters: Double
        /// How far along the route.
        var along: Double
    }

    var points: [(lon: Double, lat: Double)]
    var meters: Double
    var seconds: Double
    var steps: [Step]
    private(set) var cum: [Double] = []
    private(set) var turns: [Step] = []

    init?(_ json: [String: Any]) {
        guard let raw = json["points"] as? [[Double]], raw.count > 1, raw.allSatisfy({ $0.count >= 2 }) else { return nil }
        points = raw.map { ($0[0], $0[1]) }
        meters = Self.number(json["meters"]) ?? 0
        seconds = Self.number(json["seconds"]) ?? 0
        steps = (json["steps"] as? [[String: Any]] ?? []).map {
            Step(offset: Self.number($0["offset"]) ?? 0, time: Self.number($0["time"]) ?? 0, msg: $0["msg"] as? String ?? "",
                 street: $0["street"] as? String ?? "", maneuver: $0["maneuver"] as? String ?? "", type: $0["type"] as? String ?? "",
                 roads: $0["roads"] as? [String] ?? [])
        }
        cum = [0]
        for i in 1..<points.count { cum.append(cum[i - 1] + Self.distance(points[i - 1], points[i])) }
        let total = cum[cum.count - 1]
        if total > 0, meters > 0 { cum = cum.map { $0 * meters / total } }
        turns = Self.announced(steps)
    }

    private static func number(_ v: Any?) -> Double? { (v as? NSNumber)?.doubleValue }

    static func distance(_ a: (lon: Double, lat: Double), _ b: (lon: Double, lat: Double)) -> Double {
        let r = Double.pi / 180
        let dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r
        let h = pow(sin(dLat / 2), 2) + cos(a.lat * r) * cos(b.lat * r) * pow(sin(dLon / 2), 2)
        return 2 * 6371008.8 * asin(min(1, sqrt(h)))
    }

    /// Nearest spot on the road, looking near `hint` first.
    func project(_ p: (lon: Double, lat: Double), hint: Int) -> Spot {
        let kx = cos(p.lat * .pi / 180) * 111320, ky = 111320.0
        var best = Spot(index: 0, meters: .infinity, along: 0)
        func scan(_ from: Int, _ to: Int) {
            let lo = max(0, from), hi = min(points.count - 1, to)
            guard lo < hi else { return }
            for i in lo..<hi {
                let ax = (points[i].lon - p.lon) * kx, ay = (points[i].lat - p.lat) * ky
                let dx = (points[i + 1].lon - p.lon) * kx - ax, dy = (points[i + 1].lat - p.lat) * ky - ay
                let len = dx * dx + dy * dy
                let t = len > 0 ? max(0, min(1, -(ax * dx + ay * dy) / len)) : 0
                let d = hypot(ax + dx * t, ay + dy * t)
                if d < best.meters { best = Spot(index: i, meters: d, along: cum[i] + (cum[i + 1] - cum[i]) * t) }
            }
        }
        scan(hint - 5, hint + 300)
        if best.meters > 200 { scan(0, points.count) }
        return best
    }

    /// Seconds into the drive at a distance along it.
    func time(at along: Double) -> Double {
        var a = (0.0, 0.0)
        for s in steps where s.offset > a.0 {
            if s.offset >= along { return a.1 + (s.time - a.1) * (along - a.0) / (s.offset - a.0) }
            a = (s.offset, s.time)
        }
        guard meters > a.0 else { return seconds }
        return a.1 + (seconds - a.1) * min(1, (along - a.0) / (meters - a.0))
    }

    /// The steps worth announcing: drops "Follow I-80" and keep-left prompts on the same highway.
    static func announced(_ steps: [Step]) -> [Step] {
        let plain: Set = ["STRAIGHT", "FOLLOW", "KEEP_STRAIGHT", "SWITCH_MAIN_ROAD", "SWITCH_PARALLEL_ROAD"]
        var out: [Step] = [], roads: [String] = [], street = ""
        for (i, s) in steps.enumerated() {
            let same = s.roads.contains(where: roads.contains) || (!s.street.isEmpty && s.street == street)
            let msg = s.msg.lowercased()
            let info = s.type == "DIRECTION_INFO" || plain.contains(s.maneuver) || ["follow", "continue", "stay"].contains(msg.split(whereSeparator: { !$0.isLetter }).first.map(String.init) ?? "")
            let onHighway = (s.maneuver.hasPrefix("KEEP_") || s.maneuver.hasPrefix("BEAR_")) && same
            if i == 0 || i == steps.count - 1 || s.arrives || s.maneuver.contains("WAYPOINT") || !(info || onHighway) { out.append(s) }
            if !s.roads.isEmpty { roads = s.roads }
            if !s.street.isEmpty { street = s.street }
        }
        return out
    }
}

/// Decides when to give each turn alert.
struct TurnAlerts {
    static let mile = 1609.344, foot = 0.3048
    struct Alert: Equatable {
        var say: String
        var kind: String
        var title: String
        var body: String
    }
    private var offset: Double?
    private var tiers: [Double] = []
    private var done: Set<Double> = []
    private var fired = false, now = false, first = false
    private var lastAt = -100.0

    static func tiers(speed: Double) -> [Double] {
        if speed >= 20 { return [2 * mile, mile, 0.5 * mile] }
        if speed >= 11 { return [0.5 * mile, 1000 * foot] }
        return [1000 * foot, 300 * foot]
    }
    private static func near(_ d: Double, _ x: Double) -> Bool { abs(d - x) <= x * 0.04 }
    private static func feet(_ d: Double) -> String { Int(max(100, (d / foot / 100).rounded() * 100)).formatted(.number.locale(Locale(identifier: "en_US"))) }
    private static func tenths(_ d: Double) -> String {
        let s = String(format: "%.1f", d / mile)
        return s.hasSuffix(".0") ? String(s.dropLast(2)) : s
    }
    static func spoken(_ d: Double) -> String {
        if near(d, 2 * mile) { return "2 miles" }
        if near(d, mile) { return "1 mile" }
        if near(d, 0.5 * mile) { return "half a mile" }
        return d >= 0.2 * mile ? "\(tenths(d)) miles" : "\(feet(d)) feet"
    }
    static func short(_ d: Double) -> String {
        if near(d, 0.5 * mile) { return "½ mi" }
        return d >= 0.2 * mile ? "\(tenths(d)) mi" : "\(feet(d)) ft"
    }

    /// Call often. `clock` is seconds from any fixed point.
    mutating func check(route: Route, along here: Double, speed: Double, voice: Bool, clock: Double) -> Alert? {
        guard let step = route.turns.first(where: { $0.offset > here + 8 }) else { return nil }
        let to = step.offset - here
        let fresh = offset != step.offset
        if fresh { offset = step.offset; now = false; fired = false }
        let wanted = Self.tiers(speed: speed)
        if fresh || (!fired && wanted.first != tiers.first) {
            tiers = wanted
            done = Set(wanted.filter { to < $0 - 40 })
            first = done.count == wanted.count && to > 150
        }
        func soon(_ d: Double) -> Alert {
            Alert(say: step.arrives ? "Your destination is in \(Self.spoken(d))" : "In \(Self.spoken(d)), \(step.msg)", kind: "soon",
                  title: "In \(Self.short(d))", body: step.arrives ? "Your destination" : step.msg)
        }
        if first, clock - lastAt > 3.5, to > 120, !now {
            first = false; fired = true; lastAt = clock
            return soon(to)
        }
        if let d = tiers.filter({ !done.contains($0) && to <= $0 }).min() {
            done.formUnion(tiers.filter { $0 >= d })
            first = false; fired = true; lastAt = clock
            return soon(d)
        }
        if !step.arrives, !now, to <= max(25, speed * (voice ? 3 : 1.4)) {
            now = true; first = false; lastAt = clock
            return Alert(say: step.msg, kind: "now", title: step.msg, body: step.street.isEmpty ? "Now" : "Now · \(step.street)")
        }
        return nil
    }
}
