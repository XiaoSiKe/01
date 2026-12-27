import AVFoundation
import Foundation

/// A new utterance invalidates queued chunks. Playback buffers never touch disk.
@MainActor
final class VoiceOutput: NSObject, AVAudioPlayerDelegate {
    var level: ((Double)->Void)?
    private var meter: Task<Void,Never>?
    private var service: Worker?
    private var player: AVAudioPlayer?
    private var queue: [Data] = []
    private var lastChunk = false
    var readinessChanged: (() -> Void)?
    private(set) var voiceReady = false
    private var played = false
    private var generation = 0
    private var done: ((Bool)->Void)?
    private var timeout: Task<Void,Never>?

    func connect(home:URL,resources:URL) {
        guard FileManager.default.fileExists(atPath:home.appendingPathComponent("models/voiceout/model.onnx").path) else {return}
        service = try? Worker(script:"speak01.py",home:home,resources:resources) { [weak self] data in
            self?.receive(data)
        }
    }
    func disconnect() {
        cancel()
        service?.stop()
        service=nil
    }

    func cancel() {
        if done != nil && !lastChunk {service?.send(["cancel":generation])}
        generation += 1
        played=false
        done=nil
        meter?.cancel()
        player?.stop()
        player=nil
        timeout?.cancel()
        lastChunk=false
        queue.removeAll()
    }

    func play(_ text:String,completion:@escaping (Bool)->Void) {
        cancel()
        guard voiceReady,let service else {completion(false);return}
        done=completion
        service.send(["id":generation,"text":text])
        watchGap()
    }
    private func watchGap(){
        timeout?.cancel()
        timeout=Task { [weak self] in
            try? await Task.sleep(for:.seconds(8))
            guard !Task.isCancelled, let self, self.player==nil, self.done != nil else {return}
            self.finish(self.played)
        }
    }
    private func finish(_ ok:Bool) {
        let cb=done
        cancel()
        cb?(ok)
    }
    private func receive(_ data:Data) {
        if data.isEmpty {
            voiceReady=false
            readinessChanged?()
            finish(played)
            return
        }
        guard let e=try? JSONSerialization.jsonObject(with:data) as? [String:Any] else {return}
        if e["type"] as? String=="ready" {voiceReady=true;readinessChanged?();return}
        guard done != nil,e["id"] as? Int == generation else {return}
        guard let wav=e["wav"] as? String,let bytes=Data(base64Encoded:wav) else {finish(played);return}
        queue.append(bytes)
        lastChunk=e["last"] as? Bool == true
        if player == nil {next()}
    }
    private func next() {
        if queue.isEmpty {
            if lastChunk {finish(true)} else {watchGap()}
            return
        }
        do {
            timeout?.cancel()
            let part=try AVAudioPlayer(data:queue.removeFirst())
            part.isMeteringEnabled=true
            part.delegate=self
            player=part
            guard part.play() else {finish(played);return}
            played=true
            meter?.cancel()
            meter=Task { [weak self,weak part] in
                while !Task.isCancelled, let part,part.isPlaying {
                    part.updateMeters()
                    let amplitude = min(1.0, pow(10.0,Double(part.averagePower(forChannel:0))/26.0)*2.8)
                    self?.level?(amplitude)
                    try? await Task.sleep(for:.milliseconds(42))
                }
            }
        } catch {finish(false)}
    }
    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        let id=ObjectIdentifier(player)
        Task { @MainActor [weak self] in
            guard let self, let current=self.player,ObjectIdentifier(current)==id else {return}
            self.player=nil
            if flag {self.next()} else {self.finish(false)}
        }
    }
}
