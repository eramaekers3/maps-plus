import Foundation

// Checks the phone's directions math against drive.json, which the web app's code made.
let json = try JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))) as! [String: Any]
var failed = 0
func check(_ ok: Bool, _ what: String) { if !ok { failed += 1; print("::error::\(what)") } }
func num(_ v: Any?) -> Double { (v as! NSNumber).doubleValue }

let route = Route(json["route"] as! [String: Any])!
let turns = json["turns"] as! [String]
check(route.turns.map(\.msg) == turns, "turns differ: \(route.turns.map(\.msg)) vs \(turns)")

for s in json["spots"] as! [[String: Any]] {
    let p = s["p"] as! [Double]
    let spot = route.project((p[0], p[1]), hint: 0)
    check(spot.index == Int(num(s["index"])) && abs(spot.meters - num(s["meters"])) < 0.5 && abs(spot.along - num(s["along"])) < 0.5, "spot \(p): \(spot) vs \(s)")
    if spot.meters < 60 { check(abs(route.time(at: spot.along) - num(s["time"])) < 3, "time at \(p): \(route.time(at: spot.along)) vs \(s["time"]!)") }
}

let speeds = json["speeds"] as! [[Double]]
for (voice, key) in [(false, "alerts"), (true, "voice")] {
    var alerts = TurnAlerts(), got: [(Double, TurnAlerts.Alert)] = []
    var here = 0.0, clock = 0.0
    while here < route.meters - 10 {
        let speed = speeds.first { here < $0[0] }![1]
        here += speed * 0.25
        if let a = alerts.check(route: route, along: here, speed: speed, voice: voice, clock: clock) { got.append((clock, a)) }
        clock += 0.25
    }
    let want = json[key] as! [[String: Any]]
    check(got.count == want.count, "\(key): \(got.count) alerts, expected \(want.count)")
    for (g, w) in zip(got, want) {
        let same = g.0 == num(w["clock"]) && g.1.say == w["say"] as? String && g.1.kind == w["kind"] as? String && g.1.title == w["title"] as? String && g.1.body == w["body"] as? String
        check(same, "\(key) at \(g.0)s \(g.1) vs \(w)")
    }
}
for pair in json["names"] as! [[String]] { check(Words.aloud(pair[0]) == pair[1], "\(Words.aloud(pair[0])) vs \(pair[1])") }
let shorts = route.turns.map(\.short)
check(shorts == ["Leave from O St", "Left on 27th St", "Onto I-80", "Take exit 409 on the right onto S 84th St toward Lincoln", "Left on Oak Rd", "Right on 3rd St", "Left on Elm St", "Arrive"], "short turns: \(shorts)")
check(route.turns[1].then == "Then left on 27th St", "then: \(route.turns[1].then)")
// The watch buzzes twice for a turn: when it's close, and at it. Once for one right after another.
var wrist = Buzz(), felt: [String] = []
for to in stride(from: 2000.0, to: 0, by: -8) { if let k = wrist.check(turn: 1, to: to, speed: 31) { felt.append("\(k.rawValue) \(Int(to))") } }
for to in stride(from: 50.0, to: 0, by: -3) { if let k = wrist.check(turn: 2, to: to, speed: 9) { felt.append("\(k.rawValue) \(Int(to))") } }
check(felt == ["close 616", "now 120", "now 35"], "buzzes: \(felt)")
let mid = route.point(at: route.cum[20] + 1)
check(Route.distance(mid, route.points[20]) < 3, "point along the route: \(mid)")
// Everything the voice says on this drive was made ahead of time.
var ahead = Set<String>()
for t in route.turns { ahead.formUnion(TurnAlerts.coming(route, from: t.offset + 1)) }
let missing = (json["voice"] as! [[String: Any]]).map { $0["say"] as! String }.filter { !ahead.contains($0) }
print("Made ahead: \(ahead.count), missed: \(missing)")
check(missing.count <= 2, "not ready in time: \(missing)")
print(failed == 0 ? "Every alert and turn matches" : "\(failed) didn't match")
exit(failed == 0 ? 0 : 1)
