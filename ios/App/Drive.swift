import ActivityKit
import CoreLocation
import UIKit

/// Keeps a drive going when maps+ isn't on screen: follows the route, gives the turn alerts,
/// plans a new way if you leave it, and keeps the Lock Screen and Dynamic Island up to date.
///
/// The page starts it and hands over every route. While maps+ is open the page gives the alerts
/// itself; this keeps count so nothing is said twice when you switch away.
@MainActor
final class Drive {
    static let shared = Drive()
    private struct Stop { var lat: Double; var lon: Double; var offset: Double }

    private var route: Route?
    private var stops: [Stop] = []
    private var destination = ""
    private var avoid: [String] = []
    private var sound = "chime"
    private var banners = false

    private var alerts = TurnAlerts()
    private var buzz = Buzz()
    private var readyFor = -1.0
    private var index = 0
    private var along = 0.0
    /// Driven on routes before this one, so the bar doesn't start over at a reroute.
    private var driven = 0.0
    private var speed = 0.0
    private var at = 0.0
    private var offRoute = 0
    private var rerouting = false
    private var lastReroute = -100.0
    private var timer: Timer?
    private var activity: Activity<DriveAttributes>?
    private var shown: DriveAttributes.ContentState?
    private var shownAt = -100.0

    private var clock: Double { ProcessInfo.processInfo.systemUptime }
    private var away: Bool { UIApplication.shared.applicationState == .background }

    func install(on web: Web) {
        Location.shared.onFix = { fix in MainActor.assumeIsolated { self.moved(fix) } }
        web.on("drive.update") { args in self.update(args); return nil }
        web.on("drive.end") { _ in self.end(); return nil }
        endOldActivities()
    }

    private func update(_ args: [String: Any]) {
        guard let raw = args["route"] as? [String: Any], let next = Route(raw) else { return }
        sound = args["sound"] as? String ?? "chime"
        banners = args["banners"] as? Bool ?? false
        avoid = args["avoid"] as? [String] ?? []
        stops = (args["stops"] as? [[String: Any]] ?? []).compactMap {
            guard let lat = $0["lat"] as? Double, let lon = $0["lon"] as? Double else { return nil }
            return Stop(lat: lat, lon: lon, offset: ($0["offset"] as? NSNumber)?.doubleValue ?? next.meters)
        }
        let name = args["destination"] as? String ?? "Your destination"
        if name != destination {
            driven = 0
            along = 0
            if activity != nil { closeActivity() }
        }
        destination = name
        follow(next)
        if sound == "voice" { Sounds.shared.prepare(); getReady() }
        Location.shared.background = true
        if timer == nil {
            let t = Timer(timeInterval: 0.25, repeats: true) { _ in MainActor.assumeIsolated { self.tick() } }
            RunLoop.main.add(t, forMode: .common)
            timer = t
        }
        refresh(force: true)
    }

    private func follow(_ next: Route) {
        // The same route again (a setting changed): keep your place in it.
        let same = route.map { $0.points.count == next.points.count && $0.meters == next.meters } ?? false
        if !same, route != nil { driven += along }
        route = next
        if same { return }
        alerts = TurnAlerts()
        index = 0
        along = 0
        at = clock
        offRoute = 0
        if let fix = Location.shared.manager.location { place(fix) }
    }

    /// A new look: draws the card again.
    func restyle() { refresh(force: true) }

    func end() {
        timer?.invalidate()
        timer = nil
        route = nil
        driven = 0
        Location.shared.background = false
        closeActivity()
        WatchLink.shared.end()
    }

    private func place(_ fix: CLLocation) {
        guard let route else { return }
        let spot = route.project((fix.coordinate.longitude, fix.coordinate.latitude), hint: index)
        speed = max(0, fix.speed)
        if spot.meters > 60 {
            if fix.horizontalAccuracy < 50 { offRoute += 1 }
            return
        }
        offRoute = 0
        if spot.index >= index - 3 {
            index = spot.index
            along = spot.along
            at = clock
        }
    }

    private func moved(_ fix: CLLocation) {
        guard let route else { return }
        place(fix)
        // The page handles arriving and new routes while it's open.
        guard away else { return }
        let here = (lon: fix.coordinate.longitude, lat: fix.coordinate.latitude)
        if index >= route.points.count - 5, let last = route.points.last, Route.distance(here, last) < 80 {
            give(TurnAlerts.Alert(say: "You have arrived.", kind: "arrive", title: "You’ve arrived", body: destination))
            end()
            return
        }
        if offRoute >= 4 { reroute(from: here) }
    }

    private func tick() {
        guard let route else { return }
        let here = along + speed * min(3, clock - at)
        if offRoute == 0, let alert = alerts.check(route: route, along: here, speed: speed, voice: sound == "voice", clock: clock), away {
            give(alert)
        }
        if let next = route.turns.first(where: { $0.offset > here + 8 }), next.offset != readyFor { getReady() }
        if offRoute == 0, let step = route.turns.first(where: { $0.offset > here + 8 }), let kind = buzz.check(turn: step.offset, to: step.offset - here, speed: speed) {
            buzzed(kind, step)
        }
        refresh()
    }

    /// A turn is close: buzz the watch. If the watch app isn't open, the Live Activity does it,
    /// which puts the turn on the watch's screen too.
    private func buzzed(_ kind: Buzz.Kind, _ step: Route.Step) {
        refresh(force: true, buzz: (kind, Self.side(step)))
        // In another app, the turn alert itself already opens the Live Activity.
        guard !away, WatchLink.shared.paired, !WatchLink.shared.live else { return }
        let title = kind == .now ? step.short : "In \(TurnAlerts.short(toTurn))"
        refresh(force: true, pop: TurnAlerts.Alert(say: "", kind: "soon", title: title, body: kind == .now ? "Now" : step.short))
    }

    /// The next turns' words get made while there's time.
    private func getReady() {
        guard let route, sound == "voice" else { return }
        let here = along
        readyFor = route.turns.first { $0.offset > here + 8 }?.offset ?? 0
        DispatchQueue.global(qos: .utility).async { NaturalVoice.shared.prepare(TurnAlerts.coming(route, from: here)) }
    }
    func newVoice() { getReady() }

    /// How far to the next turn, right now.
    private var toTurn: Double {
        guard let route else { return .infinity }
        let here = along + speed * min(3, clock - at)
        return (route.turns.first { $0.offset > here + 8 }?.offset ?? .infinity) - here
    }
    /// Close enough to the turn for the small Dynamic Island to widen: about half a minute.
    private var near: Bool { toTurn <= max(300, speed * 30) }

    private func give(_ alert: TurnAlerts.Alert) {
        if sound == "voice" { Sounds.shared.speak(alert.say) } else if sound == "chime" { Sounds.shared.chime(alert.kind) }
        // The Dynamic Island opens up for a turn that's coming up (a banner on phones without one),
        // which takes the place of a notification.
        if activity != nil, alert.kind != "arrive" {
            if alert.kind != "after" || near { refresh(force: true, pop: alert) }
        } else if banners { Task { try? await Notices.show(id: "turn", title: alert.title, body: alert.body, sound: false) } }
    }

    // Quietly plans a new way from here, through the same server the page uses.
    private func reroute(from here: (lon: Double, lat: Double)) {
        guard !rerouting, clock - lastReroute > 12, let old = route else { return }
        let left = stops.filter { $0.offset > along + 30 }
        guard !left.isEmpty else { return }
        rerouting = true
        lastReroute = clock
        Task {
            defer { rerouting = false }
            var request = URLRequest(url: AppConfig.url.appending(path: "api/route"), timeoutInterval: 15)
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            let points = [["lat": here.lat, "lon": here.lon]] + left.map { ["lat": $0.lat, "lon": $0.lon] }
            request.httpBody = try? JSONSerialization.data(withJSONObject: ["points": points, "alternatives": false, "avoid": avoid])
            guard let (data, _) = try? await URLSession.shared.data(for: request),
                  let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let raw = (json["routes"] as? [[String: Any]])?.first, let next = Route(raw),
                  // The page may have ended the drive or changed the route while this was loading.
                  let current = route, current.meters == old.meters, away else { return }
            let legs = raw["legs"] as? [[String: Any]] ?? []
            stops = left.enumerated().map { i, stop in
                var stop = stop
                let end = i < legs.count ? (legs[i]["end"] as? NSNumber)?.intValue : nil
                stop.offset = end.flatMap { next.cum.indices.contains($0) ? next.cum[$0] : nil } ?? next.meters
                return stop
            }
            follow(next)
            refresh(force: true)
        }
    }

    // MARK: Lock Screen and Dynamic Island

    private func refresh(force: Bool = false, pop: TurnAlerts.Alert? = nil, buzz: (Buzz.Kind, Buzz.Side)? = nil) {
        guard let route, force || clock - shownAt >= 1.5 else { return }
        let here = min(route.meters, along + speed * min(3, clock - at))
        guard let step = route.turns.first(where: { $0.offset > here + 8 }) ?? route.turns.last else { return }
        let after = route.turns.first { $0.offset > step.offset }
        let left = max(0, route.meters - here)
        let seconds = max(0, route.seconds - route.time(at: here))
        var state = DriveAttributes.ContentState(
            distance: TurnAlerts.short(max(0, step.offset - here)),
            turn: step.arrives ? "Arrive at \(destination)" : step.msg,
            street: step.arrives ? destination : Words.oneName(step.street),
            symbol: Self.symbol(step.maneuver),
            arrive: Date().addingTimeInterval(seconds),
            milesLeft: (left / TurnAlerts.mile * 10).rounded() / 10,
            short: step.arrives ? destination : Self.short(step, Words.count(step, here: here, speed: speed)),
            then: after?.then ?? "",
            part: ((driven + here) / max(1, driven + route.meters) * 100).rounded() / 100,
            theme: ThemeBridge.now,
            near: near
        )
        // Hold the arrival time still until it moves by half a minute.
        if let shown, abs(shown.arrive.timeIntervalSince(state.arrive)) < 30 { state.arrive = shown.arrive }
        WatchLink.shared.send(nextTurn(state, route, from: step.offset), buzz: buzz, fresh: force && buzz == nil && pop == nil)
        guard state != shown || pop != nil else { return }
        let content = ActivityContent(state: state, staleDate: Date().addingTimeInterval(300))
        if let activity {
            // Silent: maps+ says or chimes the turn itself.
            let open = pop.map { AlertConfiguration(title: "\($0.title)", body: "\($0.body)", sound: .named("quiet.wav")) }
            Task { await activity.update(content, alertConfiguration: open) }
        } else if !away, ActivityAuthorizationInfo().areActivitiesEnabled {
            activity = try? Activity.request(attributes: DriveAttributes(destination: destination), content: content)
            // One alert at the start brings the directions up on the watch by themselves.
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) {
                guard self.activity != nil, WatchLink.shared.paired else { return }
                self.refresh(force: true, pop: TurnAlerts.Alert(say: "", kind: "soon", title: "Directions to \(self.destination)", body: self.shown?.short ?? ""))
            }
        }
        shown = state
        shownAt = clock
    }

    private func nextTurn(_ s: DriveAttributes.ContentState, _ route: Route, from offset: Double) -> NextTurn {
        var t = NextTurn()
        t.distance = s.distance
        t.symbol = s.symbol
        t.short = s.short
        t.then = s.then
        t.arrive = s.arrive
        t.milesLeft = s.milesLeft
        t.destination = destination
        t.near = s.near == true
        t.turns = route.turns.filter { $0.offset >= offset }.prefix(12).map { step in
            let p = route.point(at: step.offset)
            return NextTurn.Turn(lat: p.lat, lon: p.lon, symbol: Self.symbol(step.maneuver), short: step.arrives ? destination : step.short, side: Self.side(step))
        }
        return t
    }

    private static func side(_ step: Route.Step) -> Buzz.Side {
        if step.arrives { return .arrive }
        return step.maneuver.contains("LEFT") ? .left : step.maneuver.contains("RIGHT") ? .right : .other
    }

    /// "2nd right on John St" once it can be counted.
    private static func short(_ step: Route.Step, _ n: Int) -> String {
        n > 0 ? String(Words.action(step, n).dropFirst("take the ".count)) : step.short
    }

    private func closeActivity() {
        let old = activity
        activity = nil
        shown = nil
        Task { await old?.end(nil, dismissalPolicy: .immediate) }
    }

    /// Left over from a drive that was cut off (the app was closed).
    private func endOldActivities() {
        for old in Activity<DriveAttributes>.activities { Task { await old.end(nil, dismissalPolicy: .immediate) } }
    }

    private static func symbol(_ maneuver: String) -> String {
        let m = maneuver
        if m.contains("ARRIVE") { return "flag.checkered" }
        if m.contains("WAYPOINT") { return "mappin.circle.fill" }
        if m.contains("UTURN") || m.contains("U_TURN") { return "arrow.uturn.left" }
        if m.contains("ROUNDABOUT") { return "arrow.triangle.turn.up.right.circle.fill" }
        if m.hasPrefix("KEEP_") || m.hasPrefix("BEAR_") || m.contains("EXIT") || m.contains("ENTER") || m.contains("MOTORWAY") {
            return m.contains("LEFT") ? "arrow.up.left" : "arrow.up.right"
        }
        if m.contains("LEFT") { return "arrow.turn.up.left" }
        if m.contains("RIGHT") { return "arrow.turn.up.right" }
        return "arrow.up"
    }
}
