import Foundation
import AVFoundation
enum Sounds { static func file(_ samples: [Int16], rate: Double) -> Data {
    var d = Data(); func put<T: FixedWidthInteger>(_ v: T) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
    let n = UInt32(samples.count * 2)
    d.append(contentsOf: "RIFF".utf8); put(36 + n); d.append(contentsOf: "WAVEfmt ".utf8); put(UInt32(16)); put(UInt16(1)); put(UInt16(1)); put(UInt32(rate)); put(UInt32(rate) * 2); put(UInt16(2)); put(UInt16(16)); d.append(contentsOf: "data".utf8); put(n); samples.forEach { put($0) }; return d } }
let lines = ["In half a mile, turn right on Pagosa Street", "Take exit 102 on the right onto Interstate 76 West toward Denver", "Stay on US 285 South for 62 miles, then turn right on CO 112", "Okay, let's go! Directions to Pagosa Springs."]
NaturalVoice.shared.prepare([lines[3]])
var left = lines.count
for (i, l) in lines.enumerated() {
    let t = Date()
    NaturalVoice.shared.make(l) { url in
        let data = url.flatMap { try? Data(contentsOf: $0) } ?? Data()
        print("VT \(i) bytes \(data.count) after \(Date().timeIntervalSince(t))s")
        if i == 2 { print("WAV:" + data.base64EncodedString()) }
        left -= 1
        if left == 0 { print("VT ready again: \(NaturalVoice.shared.ready(lines[0]) != nil)"); exit(0) }
    }
}
RunLoop.main.run(until: Date(timeIntervalSinceNow: 240)); print("VT timed out"); exit(1)
