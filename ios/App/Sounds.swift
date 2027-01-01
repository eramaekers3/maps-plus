import AVFoundation
import UIKit

/// Turn alerts that never stop your music: chimes play over it, and spoken directions turn it
/// down while they talk. Both play with the phone on silent, like Apple Maps.
///
/// The iPhone's own "speak this" call can say nothing at all without reporting a problem (some
/// downloaded voices are silent inside apps, and stopping one sentence can swallow the next). So
/// each sentence is turned into a recording first, checked that it isn't silent, and then played
/// the same way as the chimes. The natural voice (NaturalVoice.swift) does the talking; the
/// iPhone's own voice only steps in if that isn't ready in time, and a chime if nothing works.
final class Sounds: NSObject, AVSpeechSynthesizerDelegate, AVAudioPlayerDelegate {
    static let shared = Sounds()
    private var player: AVAudioPlayer?
    /// Turns words into a recording. A fresh one each time, so one that's stuck can't block the next.
    private var maker: AVSpeechSynthesizer?
    /// Speaks straight to the speaker, when recordings don't work on this phone.
    private let direct = AVSpeechSynthesizer()
    private var directStarted = false
    private var turn = 0
    private var voices: [AVSpeechSynthesisVoice?] = []
    /// The first voice known to work here.
    private var good = 0
    private var warm = false

    @MainActor static func install(on web: Web) {
        shared.direct.delegate = shared
        web.on("sound.chime") { args in shared.chime(args["kind"] as? String ?? "soon"); return nil }
        web.on("sound.speak") { args in shared.speak(args["text"] as? String ?? "", wait: args["wait"] as? Double ?? 1.6); return nil }
        web.on("sound.voice") { args in NaturalVoice.shared.name = args["name"] as? String ?? "heart"; Drive.shared.newVoice(); return nil }
        web.on("sound.stop") { _ in shared.stop(); return nil }
        // Says something and reports what happened, so "I can't hear it" has an answer.
        web.on("sound.test") { args in
            let how = await withCheckedContinuation { done in
                shared.speak(args["text"] as? String ?? "This is how directions will sound!", wait: 12) { done.resume(returning: $0) }
            }
            let session = AVAudioSession.sharedInstance()
            return ["how": how, "volume": Double(session.outputVolume), "output": session.currentRoute.outputs.first?.portName ?? ""]
        }
    }

    /// Gets a voice ready ahead of time: the first sentence is the slow one.
    func prepare() {
        guard !warm else { return }
        warm = true
        loadVoices()
        find("Ready", good, within: 5) { _ in }
    }

    private func loadVoices() {
        guard voices.isEmpty else { return }
        let all = AVSpeechSynthesisVoice.speechVoices().filter {
            $0.language == "en-US" && !$0.voiceTraits.contains(.isNoveltyVoice) && !$0.voiceTraits.contains(.isPersonalVoice)
        }
        // The nicest one on this phone (better ones come from Settings > Accessibility), then the built-in ones.
        let nice = all.filter { $0.quality != .default }.max { $0.quality.rawValue < $1.quality.rawValue }
        let plain = AVSpeechSynthesisVoice(language: "en-US")
        let other = all.first { $0.quality == .default && $0.identifier != plain?.identifier }
        voices = [nice, plain, other].compactMap { $0 }.map { Optional($0) } + [nil]
    }

    func stop() {
        turn += 1
        if direct.isSpeaking { direct.stopSpeaking(at: .immediate) }
        player?.stop()
        finish()
    }

    func chime(_ kind: String) {
        let notes: [(Double, Double, Double)] // pitch, start, length: the same tones as the web app
        switch kind {
        case "now": notes = [(1046.5, 0, 0.35)]
        case "alert": notes = [(784, 0, 0.3), (988, 0.13, 0.3), (1175, 0.26, 0.3)]
        case "arrive": notes = [(784, 0, 0.45), (1046.5, 0.16, 0.45), (1318.5, 0.32, 0.45)]
        default: notes = [(784, 0, 0.28), (1046.5, 0.14, 0.28)]
        }
        play(Self.wav(notes), over: [.mixWithOthers])
    }

    /// `wait`: how long the natural voice gets before the iPhone's own says it instead.
    func speak(_ text: String, wait: Double = 1.6, done: ((String) -> Void)? = nil) {
        guard !text.isEmpty else { done?("nothing"); return }
        turn += 1
        if direct.isSpeaking { direct.stopSpeaking(at: .immediate) }
        player?.stop()
        let mine = turn
        if let url = NaturalVoice.shared.ready(text), playNatural(url) { done?("natural"); return }
        var settled = false
        NaturalVoice.shared.make(text) { url in
            guard !settled else { return }
            settled = true
            guard mine == self.turn else { done?("replaced"); return }
            if let url, self.playNatural(url) { done?("natural") } else { self.speakPlain(text, mine, done) }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + wait) {
            guard !settled else { return }
            settled = true
            guard mine == self.turn else { done?("replaced"); return }
            self.speakPlain(text, mine, done)
        }
    }

    private func playNatural(_ url: URL) -> Bool {
        guard let data = try? Data(contentsOf: url), data.count > 44 else { return false }
        open([.duckOthers])
        // A bit of silence first, in front of the recording.
        let rate = data.subdata(in: 24..<28).withUnsafeBytes { Double($0.loadUnaligned(as: UInt32.self)) }
        let body = data.dropFirst(44), quiet = Data(count: Int(rate * lead) * 2)
        return play(Self.file(quiet + body, rate: rate), over: [.duckOthers])
    }

    /// Car stereos take a moment to wake up, which would swallow the first word.
    private var lead: Double {
        let slow: [AVAudioSession.Port] = [.bluetoothA2DP, .bluetoothHFP, .bluetoothLE, .carAudio, .usbAudio]
        return AVAudioSession.sharedInstance().currentRoute.outputs.contains { slow.contains($0.portType) } ? 0.5 : 0.12
    }

    #if DEBUG
    func speakPlainCheck(_ done: @escaping (String) -> Void) { turn += 1; speakPlain("Turn right", turn, done) }
    #endif

    private func speakPlain(_ text: String, _ mine: Int, _ done: ((String) -> Void)?) {
        loadVoices()
        find(text, good, within: 2) { sound in
            guard mine == self.turn else { done?("replaced"); return } // a newer alert took over
            guard let sound else { return self.sayDirectly(text, mine) { done?($0) } }
            self.open([.duckOthers])
            if self.play(sound.wav(silence: self.lead), over: [.duckOthers]) { done?("played") } else { self.sayDirectly(text, mine) { done?($0) } }
        }
    }

    /// The first voice, from `i` on, that makes a recording you can hear.
    private func find(_ text: String, _ i: Int, within seconds: Double, _ done: @escaping (Recording?) -> Void) {
        guard i < voices.count else { return done(nil) }
        record(text, with: voices[i], within: seconds) { sound in
            guard let sound else { return self.find(text, i + 1, within: seconds, done) }
            self.good = i
            done(sound)
        }
    }

    /// The direct way. No delay before it and nothing stopped mid-sentence: both can make it say nothing.
    private func sayDirectly(_ text: String, _ mine: Int, _ done: @escaping (String) -> Void) {
        open([.duckOthers])
        directStarted = false
        let words = AVSpeechUtterance(string: text)
        words.voice = AVSpeechSynthesisVoice(language: "en-US")
        direct.speak(words)
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
            guard mine == self.turn else { return done("replaced") }
            if self.directStarted { return done("direct") }
            self.direct.stopSpeaking(at: .immediate)
            self.chime("soon")
            done("chime")
        }
    }

    // MARK: Making a recording

    private final class Recording {
        private let lock = NSLock()
        private var samples: [Float] = []
        private var rate = 22050.0
        var count: Int { lock.lock(); defer { lock.unlock() }; return samples.count }

        func add(_ buffer: AVAudioPCMBuffer) {
            let n = Int(buffer.frameLength), step = buffer.stride
            lock.lock()
            defer { lock.unlock() }
            rate = buffer.format.sampleRate
            if let d = buffer.floatChannelData { for i in 0..<n { samples.append(d[0][i * step]) } }
            else if let d = buffer.int16ChannelData { for i in 0..<n { samples.append(Float(d[0][i * step]) / 32768) } }
            else if let d = buffer.int32ChannelData { for i in 0..<n { samples.append(Float(d[0][i * step]) / 2147483648) } }
        }
        /// Loudest point. Near zero: this voice doesn't work here.
        var peak: Float { lock.lock(); defer { lock.unlock() }; return samples.reduce(0) { max($0, abs($1)) } }
        /// Brought up to full volume, to be heard over the road.
        func wav(silence: Double) -> Data {
            let up = min(4, 0.95 / max(0.01, peak))
            lock.lock()
            defer { lock.unlock() }
            return Sounds.file([Int16](repeating: 0, count: Int(silence * rate)) + samples.map { Int16(max(-1, min(1, $0 * up)) * 32000) }, rate: rate)
        }
    }

    /// Calls back once, on the main thread: a recording that isn't silent, or nil.
    private func record(_ text: String, with voice: AVSpeechSynthesisVoice?, within seconds: Double, _ done: @escaping (Recording?) -> Void) {
        let words = AVSpeechUtterance(string: text)
        words.voice = voice
        let sound = Recording(), speaker = AVSpeechSynthesizer()
        maker = speaker
        var over = false
        func end(_ whole: Bool) {
            guard !over else { return }
            over = true
            _ = speaker // kept until it's finished
            done(whole && sound.peak > 0.02 ? sound : nil) // never half a sentence
        }
        speaker.write(words) { buffer in
            guard let buffer = buffer as? AVAudioPCMBuffer else { return }
            // An empty piece means that was all of it. In case that never comes, so does a pause.
            if buffer.frameLength == 0 { return DispatchQueue.main.async { end(true) } }
            sound.add(buffer)
            let so = sound.count
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { if sound.count == so { end(true) } }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { end(false) }
    }

    // MARK: Playing

    private func open(_ options: AVAudioSession.CategoryOptions) {
        // `.playback` is what makes it heard with the phone on silent.
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .default, options: options)
        try? session.setActive(true)
    }

    @discardableResult
    private func play(_ data: Data, over options: AVAudioSession.CategoryOptions) -> Bool {
        open(options)
        player?.stop()
        guard let next = try? AVAudioPlayer(data: data) else { return false }
        player = next
        next.delegate = self
        next.volume = 1
        next.prepareToPlay()
        if next.play() { return true }
        // Something else had hold of the sound: let go and try once more.
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        open(options)
        return next.play()
    }

    // Done: the music comes back up.
    private func finish() {
        let mine = turn
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
            guard mine == self.turn, !self.direct.isSpeaking, self.player?.isPlaying != true else { return }
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
    }
    func speechSynthesizer(_ s: AVSpeechSynthesizer, didStart utterance: AVSpeechUtterance) { DispatchQueue.main.async { self.directStarted = true } }
    func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) { DispatchQueue.main.async { self.finish() } }
    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) { DispatchQueue.main.async { self.finish() } }

    private static func wav(_ notes: [(Double, Double, Double)]) -> Data {
        let rate = 44100.0
        let seconds = (notes.map { $0.1 + $0.2 }.max() ?? 0) + 0.03
        var mix = [Double](repeating: 0, count: Int(seconds * rate))
        for (pitch, start, length) in notes {
            for i in 0..<Int(length * rate) {
                let t = Double(i) / rate
                let attack = min(1, t / 0.015)
                let fade = exp(-5.5 * max(0, t - 0.015) / length)
                let end = min(1, (length - t) / 0.01)
                let at = Int(start * rate) + i
                if at < mix.count { mix[at] += sin(2 * .pi * pitch * t) * attack * fade * end * 0.4 }
            }
        }
        return file(mix.map { Int16(max(-1, min(1, $0)) * 32000) }, rate: rate)
    }

    static func file(_ samples: [Int16], rate: Double) -> Data {
        file(samples.withUnsafeBufferPointer { Data(buffer: $0) }, rate: rate)
    }
    /// 16-bit sound as a WAV file.
    private static func file(_ body: Data, rate: Double) -> Data {
        var data = Data()
        func put<T: FixedWidthInteger>(_ v: T) { withUnsafeBytes(of: v.littleEndian) { data.append(contentsOf: $0) } }
        let bytes = UInt32(body.count)
        data.append(contentsOf: "RIFF".utf8); put(36 + bytes); data.append(contentsOf: "WAVEfmt ".utf8)
        put(UInt32(16)); put(UInt16(1)); put(UInt16(1)); put(UInt32(rate)); put(UInt32(rate) * 2); put(UInt16(2)); put(UInt16(16))
        data.append(contentsOf: "data".utf8); put(bytes)
        data.append(body)
        return data
    }
}
