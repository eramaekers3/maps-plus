import AVFoundation

/// Turn alerts that never stop your music: chimes play over it, and spoken directions turn it
/// down while they talk. Both play with the phone on silent, like Apple Maps.
final class Sounds: NSObject, AVSpeechSynthesizerDelegate, AVAudioPlayerDelegate {
    static let shared = Sounds()
    private let voice = AVSpeechSynthesizer()
    private var player: AVAudioPlayer?
    private var pick: AVSpeechSynthesisVoice?

    @MainActor static func install(on web: Web) {
        shared.voice.delegate = shared
        // The nicest US English voice on this phone (better ones come from Settings > Accessibility).
        shared.pick = AVSpeechSynthesisVoice.speechVoices()
            .filter { $0.language == "en-US" && !$0.voiceTraits.contains(.isNoveltyVoice) && !$0.voiceTraits.contains(.isPersonalVoice) && $0.quality != .default }
            .max { $0.quality.rawValue < $1.quality.rawValue } ?? AVSpeechSynthesisVoice(language: "en-US")
        web.on("sound.chime") { args in shared.chime(args["kind"] as? String ?? "soon"); return nil }
        web.on("sound.speak") { args in shared.speak(args["text"] as? String ?? ""); return nil }
        web.on("sound.stop") { _ in shared.stop(); return nil }
    }

    func stop() {
        voice.stopSpeaking(at: .immediate)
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
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
        try? session.setActive(true)
        player = try? AVAudioPlayer(data: Self.wav(notes))
        player?.delegate = self
        player?.play()
    }

    func speak(_ text: String) {
        guard !text.isEmpty else { return }
        voice.stopSpeaking(at: .immediate)
        player?.stop()
        // `.playback` is what makes it heard with the phone on silent.
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playback, mode: .voicePrompt, options: [.mixWithOthers, .duckOthers])
            try session.setActive(true)
        } catch {
            // Something else had hold of the sound: once more, plainly.
            try? session.setCategory(.playback, options: [.duckOthers])
            try? session.setActive(true)
        }
        let words = AVSpeechUtterance(string: text)
        words.voice = pick
        words.volume = 1
        // Car stereos take a moment to wake up, which would swallow the first word.
        let car = session.currentRoute.outputs.contains { [.bluetoothA2DP, .bluetoothHFP, .bluetoothLE, .carAudio].contains($0.portType) }
        words.preUtteranceDelay = car ? 0.45 : 0.1
        voice.speak(words)
    }

    // Done talking: the music comes back up.
    private func finish() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
            guard !self.voice.isSpeaking, self.player?.isPlaying != true else { return }
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
    }
    func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) { finish() }
    func speechSynthesizer(_ s: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) { finish() }
    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) { finish() }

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
        var data = Data()
        func put<T: FixedWidthInteger>(_ v: T) { withUnsafeBytes(of: v.littleEndian) { data.append(contentsOf: $0) } }
        let bytes = UInt32(mix.count * 2)
        data.append(contentsOf: "RIFF".utf8); put(36 + bytes); data.append(contentsOf: "WAVEfmt ".utf8)
        put(UInt32(16)); put(UInt16(1)); put(UInt16(1)); put(UInt32(rate)); put(UInt32(rate) * 2); put(UInt16(2)); put(UInt16(16))
        data.append(contentsOf: "data".utf8); put(bytes)
        for v in mix { put(Int16(max(-1, min(1, v)) * 32000)) }
        return data
    }
}
