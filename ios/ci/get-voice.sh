#!/bin/bash
# Gets the natural voice (Kokoro, open source) and what runs it (sherpa-onnx), too big to keep in
# the repo. Run from ios/, before xcodegen.
set -euo pipefail
mkdir -p Vendor build && cd Vendor
get() { # <url> <sha256> <file>
  curl -fsSL --retry 4 "$1" -o "$3"
  echo "$2  $3" | shasum -a 256 -c - >/dev/null
  tar xjf "$3" && rm "$3"
}
base=https://github.com/k2-fsa/sherpa-onnx/releases/download
[ -d sherpa-onnx.xcframework ] || {
  get $base/v1.13.0/sherpa-onnx-v1.13.0-ios.tar.bz2 4911894a171fd814812196987a482a8ac160635928a309b89b1b29939d412d9e engine.tar.bz2
  mv build-ios/sherpa-onnx.xcframework . && mv build-ios/ios-onnxruntime/1.17.1/onnxruntime.xcframework . && rm -rf build-ios
}
[ -d Voice ] || {
  get $base/tts-models/kokoro-multi-lang-v1_0.tar.bz2 554078e536e7f426be00f3bda601307dbc26b3baa3607af962abe61fe167c25c voice.tar.bz2
  mkdir -p Voice && cd kokoro-multi-lang-v1_0
  mv model.onnx voices.bin tokens.txt espeak-ng-data LICENSE ../Voice/ && cd .. && rm -rf kokoro-multi-lang-v1_0
}
echo "Voice ready: $(du -sh Voice | cut -f1)"
