import CryptoKit
import Foundation

/// The expressive voice (Kokoro, which runs on the phone: free, and no signal needed).
///
/// It takes a second or so to make a sentence, and directions can't wait. But what's coming up is
/// known, so the sentences for the next few turns are made ahead of time and kept.
final class NaturalVoice {
    static let shared = NaturalVoice()
    private let work = DispatchQueue(label: "voice", qos: .userInitiated)
    private let lock = NSLock()
    private var engine: OpaquePointer?
    private var urgent: [(String, (URL?) -> Void)] = []
    private var ahead: [String] = []
    private var running = false
    private var used = Date()

    /// The voices to pick from, by the page's names.
    private static let voices = ["heart": 3, "bella": 2, "michael": 16, "puck": 18, "emma": 21]
    var name: String {
        get { UserDefaults.standard.string(forKey: "voice") ?? "heart" }
        set { UserDefaults.standard.set(Self.voices[newValue] == nil ? "heart" : newValue, forKey: "voice") }
    }

    private static let folder = Bundle.main.url(forResource: "Voice", withExtension: nil)
    private static let store: URL = {
        let u = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appending(path: "voice")
        try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true)
        return u
    }()
    private func file(_ text: String) -> URL {
        let key = SHA256.hash(data: Data("2|\(name)|\(text)".utf8)).prefix(12).map { String(format: "%02x", $0) }.joined()
        return Self.store.appending(path: "\(key).wav")
    }

    /// Already made?
    func ready(_ text: String) -> URL? {
        let u = file(text)
        return FileManager.default.fileExists(atPath: u.path) ? u : nil
    }

    /// Make this one now. Calls back on the main thread.
    func make(_ text: String, _ done: @escaping (URL?) -> Void) {
        lock.lock()
        urgent.append((text, done))
        lock.unlock()
        go()
    }

    /// What will probably be said next, soonest first. Replaces the last list.
    func prepare(_ texts: [String]) {
        lock.lock()
        ahead = texts.filter { ready($0) == nil }
        lock.unlock()
        go()
    }

    private func go() {
        lock.lock()
        defer { lock.unlock() }
        guard !running, !(urgent.isEmpty && ahead.isEmpty) else { return }
        running = true
        work.async { self.run() }
    }

    private func run() {
        while true {
            lock.lock()
            let now = urgent.isEmpty ? nil : urgent.removeFirst()
            let text = now?.0 ?? (ahead.isEmpty ? nil : ahead.removeFirst())
            if text == nil { running = false }
            lock.unlock()
            guard let text else { break }
            let url = ready(text) ?? create(text)
            if let done = now?.1 { DispatchQueue.main.async { done(url) } }
        }
        // It takes a lot of memory: let go of it on long stretches with nothing to say.
        used = Date()
        work.asyncAfter(deadline: .now() + 45) {
            self.lock.lock()
            let idle = !self.running && Date().timeIntervalSince(self.used) > 44
            self.lock.unlock()
            if idle, let e = self.engine { SherpaOnnxDestroyOfflineTts(e); self.engine = nil }
        }
    }

    private func open() -> OpaquePointer? {
        if let engine { return engine }
        guard let folder = Self.folder else { return nil }
        var held: [UnsafeMutablePointer<CChar>] = []
        func c(_ s: String) -> UnsafePointer<CChar>? { let p = strdup(s)!; held.append(p); return UnsafePointer(p) }
        defer { held.forEach { free($0) } }
        var config = SherpaOnnxOfflineTtsConfig() // all zeros
        config.model.kokoro.model = c(folder.appending(path: "model.onnx").path)
        config.model.kokoro.voices = c(folder.appending(path: "voices.bin").path)
        config.model.kokoro.tokens = c(folder.appending(path: "tokens.txt").path)
        config.model.kokoro.data_dir = c(folder.appending(path: "espeak-ng-data").path)
        config.model.kokoro.length_scale = 1
        config.model.kokoro.lang = c("en-us")
        config.model.provider = c("cpu")
        config.model.num_threads = 2
        config.max_num_sentences = 1
        config.silence_scale = 0.2
        engine = SherpaOnnxCreateOfflineTts(&config)
        return engine
    }

    /// Road numbers the way people say them: "CO 112" is "Colorado 112", "US 285 S" is "U.S. 285 South".
    private static func said(_ text: String) -> String {
        let states = ["US": "U.S.", "CO": "Colorado", "NE": "Nebraska", "KS": "Kansas", "NM": "New Mexico", "WY": "Wyoming", "IA": "Iowa", "MO": "Missouri", "SD": "South Dakota", "OK": "Oklahoma", "TX": "Texas", "UT": "Utah", "AZ": "Arizona"]
        var t = text
        for (short, long) in states { t = t.replacingOccurrences(of: "\\b\(short) (?=[0-9])", with: "\(long) ", options: .regularExpression) }
        return t
    }

    private func create(_ text: String) -> URL? {
        guard let engine = open() else { return nil }
        let text = Self.said(text)
        let end = text.last.map { ".!?".contains($0) } == true ? text : text + "."
        guard let sound = SherpaOnnxOfflineTtsGenerate(engine, end, Int32(Self.voices[name] ?? 3), 1.05) else { return nil }
        defer { SherpaOnnxDestroyOfflineTtsGeneratedAudio(sound) }
        let n = Int(sound.pointee.n)
        guard n > 2000, let from = sound.pointee.samples else { return nil }
        let samples = Array(UnsafeBufferPointer(start: from, count: n))
        let peak = samples.reduce(Float(0)) { max($0, abs($1)) }
        guard peak > 0.02 else { return nil }
        let up = min(4, 0.95 / peak)
        let data = Sounds.file(samples.map { Int16(max(-1, min(1, $0 * up)) * 32000) }, rate: Double(sound.pointee.sample_rate))
        let url = file(text)
        try? data.write(to: url, options: .atomic)
        return ready(text)
    }

    /// Keeps the saved sentences from piling up.
    func tidy() {
        work.async {
            let keys: Set<URLResourceKey> = [.contentModificationDateKey]
            let all = (try? FileManager.default.contentsOfDirectory(at: Self.store, includingPropertiesForKeys: Array(keys))) ?? []
            guard all.count > 400 else { return }
            let old = all.sorted { ((try? $0.resourceValues(forKeys: keys))?.contentModificationDate ?? .distantPast) < ((try? $1.resourceValues(forKeys: keys))?.contentModificationDate ?? .distantPast) }
            old.prefix(all.count - 250).forEach { try? FileManager.default.removeItem(at: $0) }
        }
    }
}
