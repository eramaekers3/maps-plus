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
        /// How far along the route each street on the turn's side is, before the turn. Nil: not known.
        var sides: [Double]? = nil
        /// "use the right 2 lanes"
        var lane = ""
        var arrives: Bool { maneuver.contains("ARRIVE") }
        /// "Right on Pine Lake Rd": the turn, short enough for the Lock Screen.
        var short: String {
            if arrives { return "Arrive" }
            let m = maneuver
            let street = Words.oneName(street)
            if street.isEmpty || m.contains("EXIT") || m.contains("ROUNDABOUT") || m.contains("WAYPOINT") { return Words.oneName(msg) }
            if m.contains("UTURN") || m.contains("U_TURN") { return "U-turn on \(street)" }
            if m.contains("MOTORWAY") || m.contains("ENTER") { return "Onto \(street)" }
            let side = m.contains("LEFT") ? "left" : m.contains("RIGHT") ? "right" : ""
            if side.isEmpty { return Words.oneName(msg) }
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
                 roads: $0["roads"] as? [String] ?? [], sides: ($0["sides"] as? [NSNumber])?.map(\.doubleValue), lane: $0["lane"] as? String ?? "")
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

    /// The spot this far along the route.
    func point(at along: Double) -> (lon: Double, lat: Double) {
        guard let i = cum.firstIndex(where: { $0 >= along }) else { return points[points.count - 1] }
        guard i > 0, cum[i] > cum[i - 1] else { return points[i] }
        let t = (along - cum[i - 1]) / (cum[i] - cum[i - 1]), a = points[i - 1], b = points[i]
        return (a.lon + (b.lon - a.lon) * t, a.lat + (b.lat - a.lat) * t)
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

    /// The road you're on.
    func road(at here: Double) -> String {
        var road = ""
        for s in steps {
            if s.offset > here + 20 { break }
            if !s.street.isEmpty { road = Words.oneName(s.street) }
        }
        return road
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

/// How directions are worded.
enum Words {
    static let countWithin = 400.0, close = 150.0
    private static let nth = ["", "1st", "2nd", "3rd"]
    private static let words = ["St": "Street", "Dr": "Drive", "Rd": "Road", "Ave": "Avenue", "Blvd": "Boulevard", "Ln": "Lane", "Ct": "Court", "Pl": "Place", "Pkwy": "Parkway", "Hwy": "Highway", "Expy": "Expressway", "Cir": "Circle", "Ter": "Terrace", "Trl": "Trail", "Sq": "Square"]
    private static let ways = ["N": "North", "S": "South", "E": "East", "W": "West", "NE": "Northeast", "NW": "Northwest", "SE": "Southeast", "SW": "Southwest"]

    /// "S 16th St/NE-14" is "S 16th St"
    static func oneName(_ t: String) -> String {
        var t = t
        if let cut = t.range(of: "/.*?(?= toward |$)", options: .regularExpression) { t.removeSubrange(cut) }
        if let long = t.range(of: "Interstate Highway ") { t.replaceSubrange(long, with: "Interstate ") }
        return t
    }
    static func cap(_ t: String) -> String { t.prefix(1).uppercased() + t.dropFirst() }

    static func side(_ step: Route.Step) -> String {
        switch step.maneuver {
        case "TURN_LEFT", "SHARP_LEFT": return "left"
        case "TURN_RIGHT", "SHARP_RIGHT": return "right"
        default: return ""
        }
    }

    /// Which street on that side it is from here (1 to 3), or 0 when a distance is clearer.
    static func count(_ step: Route.Step, here: Double, speed: Double = 0) -> Int {
        guard let sides = step.sides, !side(step).isEmpty, step.offset - here <= countWithin else { return 0 }
        let passing = here + max(20, speed * 3)
        if sides.contains(where: { $0 > here - 5 && $0 <= passing }) { return 0 }
        let n = sides.filter { $0 > passing }.count + 1
        return n <= 3 ? n : 0
    }

    /// "turn right on John St", "take the 2nd right on John St"
    static func action(_ step: Route.Step, _ n: Int = 0) -> String {
        if step.arrives { return "arrive at your destination" }
        let side = side(step)
        if side.isEmpty { return step.msg.prefix(1).lowercased() + oneName(step.msg).dropFirst() }
        let street = oneName(step.street)
        return (n > 0 ? "take the \(nth[n]) \(side)" : "turn \(side)") + (street.isEmpty ? "" : " on \(street)")
    }

    /// Road names the way you'd say them: "S 16th St" is "South 16th Street" (but "N St" stays).
    static func aloud(_ text: String) -> String {
        let parts = text.components(separatedBy: " ").map { w -> (w: String, end: String) in
            w.hasSuffix(",") || w.hasSuffix(".") ? (String(w.dropLast()), String(w.suffix(1))) : (w, "")
        }
        return parts.enumerated().map { i, part in
            let w = part.w
            let next = part.end.isEmpty && i + 1 < parts.count ? parts[i + 1].w : ""
            let later = i + 2 < parts.count ? parts[i + 2].w : ""
            let named = { (t: String) in t.range(of: "^[A-Z]", options: .regularExpression) != nil && ways[t] == nil }
            var out = w
            // "N St" is a street called N; "N St Paul Ave" is north.
            if let way = ways[w] { out = words[next] != nil && !(next == "St" && named(later)) ? w : way }
            else if w == "St" || w == "Dr", named(next) { out = w == "St" ? "Saint" : "Doctor" }
            else if let word = words[w] { out = word }
            else if w.range(of: "^[A-Z]{1,2}-[0-9]", options: .regularExpression) != nil, let dash = w.firstIndex(of: "-") { out = w.replacingCharacters(in: dash...dash, with: " ") }
            return out + part.end
        }.joined(separator: " ")
    }
}

/// Decides when to give each turn alert, and says it. The same as checkAlerts in src/lib/alerts.js.
struct TurnAlerts {
    static let mile = 1609.344, foot = 0.3048
    struct Alert: Equatable {
        var say: String
        /// "soon", "now", "after" (just past a turn, what's next) or "arrive".
        var kind: String
        var title: String
        var body: String
    }
    private var offset: Double?
    private var tiers: [Double] = []
    private var done: Set<Double> = []
    private var fired = false, now = false, first = false, after = false, told = false
    private var hush = 0.0
    private var lastAt = -100.0

    static func tiers(speed: Double, voice: Bool) -> [Double] {
        if voice { return speed >= 20 ? [mile, 0.5 * mile] : speed >= 11 ? [1000 * foot] : [600 * foot] }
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
        if d >= 9.95 * mile { return "\(Int((d / mile).rounded())) miles" }
        return d >= 0.2 * mile ? "\(tenths(d)) miles" : "\(feet(d)) feet"
    }
    static func short(_ d: Double) -> String {
        if near(d, 0.5 * mile) { return "½ mi" }
        return d >= 0.2 * mile ? "\(tenths(d)) mi" : "\(feet(d)) ft"
    }

    /// What the voice will probably say over the next few turns, soonest first, so it can be made
    /// ahead of time. Works it out by driving there at town, road and highway speeds.
    static func coming(_ route: Route, from here: Double, turns count: Int = 3) -> [String] {
        let left = route.turns.filter { $0.offset > here + 8 }.prefix(count)
        guard let last = left.last else { return [] }
        var out: [(Double, String)] = []
        for speed in [31.0, 15, 9] {
            // From just before the last turn, so what's said right after it is included.
            var alerts = TurnAlerts(), at = max(0, here), clock = 0.0
            while at < last.offset {
                if let a = alerts.check(route: route, along: at, speed: speed, voice: true, clock: clock), !out.contains(where: { $0.1 == a.say }) { out.append((at, a.say)) }
                let next = route.turns.first { $0.offset > at + 8 }?.offset ?? last.offset
                // Nothing is said in the middle of a long stretch.
                let passed = route.turns.last { $0.offset <= at }?.offset ?? 0
                if next - at > 2.5 * mile, at - passed > 2000 { at = next - 2.2 * mile; clock += 60 } else { at += speed * 0.25; clock += 0.25 }
            }
        }
        return out.sorted { $0.0 < $1.0 }.map(\.1)
    }

    /// Call often. `clock` is seconds from any fixed point.
    mutating func check(route: Route, along here: Double, speed: Double, voice: Bool, clock: Double) -> Alert? {
        guard let i = route.turns.firstIndex(where: { $0.offset > here + 8 }) else { return nil }
        let step = route.turns[i]
        let prev = i > 0 ? route.turns[i - 1] : nil
        let to = step.offset - here
        let fresh = offset != step.offset
        if fresh {
            offset = step.offset; now = false; fired = false; told = false; hush = 0
            // Just past a turn (or setting off), unless this one was already said along with it.
            after = voice && prev.map { here < $0.offset + 60 && step.offset - $0.offset >= Words.close } ?? false
        }
        let wanted = Self.tiers(speed: speed, voice: voice)
        if fresh || (!fired && wanted.first != tiers.first) {
            tiers = wanted
            done = Set(wanted.filter { to < $0 - 40 })
            first = done.count == wanted.count && to > Words.close && !after && !told
        }
        let lane = step.lane.isEmpty ? "" : ", and \(step.lane)"
        func soon(_ d: Double, last: Bool) -> Alert {
            let n = Words.count(step, here: here, speed: speed)
            let does = Words.cap(Words.action(step, n))
            let say = step.arrives ? "Your destination is in \(Self.spoken(d))" : (n > 0 ? does : "In \(Self.spoken(d)), \(Words.action(step))") + (last ? lane : "")
            return Alert(say: Words.aloud(say), kind: "soon", title: "In \(Self.short(d))", body: step.arrives ? "Your destination" : does)
        }
        if after, let prev, here >= prev.offset + 15, clock - lastAt > 2.5 {
            after = false; told = true; lastAt = clock
            // Quiet for a bit, so the next heads-up doesn't come right on top of this.
            hush = here + max(90, speed * 9)
            let last = (tiers.min() ?? 0) >= step.offset - hush
            let n = Words.count(step, here: here, speed: speed)
            let road = route.road(at: here)
            let stay = "\(road.isEmpty ? "Continue" : "Stay on \(road)") for \(Self.spoken(to))"
            let does = Words.cap(Words.action(step, n))
            let say = step.arrives ? "\(stay) to your destination" : (n > 0 ? does : "\(stay), then \(Words.action(step))") + (last ? lane : "")
            return Alert(say: Words.aloud(say), kind: "after", title: "In \(Self.short(to))", body: step.arrives ? "Your destination" : does)
        }
        if first, clock - lastAt > 3.5, to > 120, !now {
            first = false; fired = true; lastAt = clock
            return soon(to, last: true)
        }
        if !after, let d = tiers.filter({ !done.contains($0) && to <= $0 }).min() {
            done.formUnion(tiers.filter { $0 >= d })
            first = false; fired = true
            if here >= hush {
                lastAt = clock
                return soon(d, last: d == tiers.min())
            }
        }
        if !step.arrives, !now, to <= max(25, speed * (voice ? 3 : 1.4)) {
            now = true; first = false; after = false; lastAt = clock
            let next = i + 1 < route.turns.count ? route.turns[i + 1] : nil
            let then = next.flatMap { $0.offset - step.offset < Words.close ? ", then \(Words.action($0, Words.count($0, here: step.offset)))" : nil } ?? ""
            let does = Words.cap(Words.action(step))
            return Alert(say: Words.aloud(does + then), kind: "now", title: does, body: step.street.isEmpty ? "Now" : "Now · \(Words.oneName(step.street))")
        }
        return nil
    }
}
