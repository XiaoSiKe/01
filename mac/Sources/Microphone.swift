import AVFoundation
import Foundation

/// All mutable capture state lives on the capture queue.
final class Microphone: NSObject, AVCaptureAudioDataOutputSampleBufferDelegate, @unchecked Sendable {
    private let queue = DispatchQueue(label: "01.input",qos:.userInitiated)
    private var session: AVCaptureSession?
    private var worker: Worker?
    private var lastMeter: TimeInterval = 0
    private var gotAudio = false
    private var batch = Data()
    private let report: @Sendable @MainActor (Double) -> Void

    init(report: @escaping @Sendable @MainActor (Double) -> Void) { self.report = report }

    func start(_ target: Worker) {
        queue.async { [self] in
            guard session == nil else { return }
            guard let device = AVCaptureDevice.default(for: .audio),
                  let source = try? AVCaptureDeviceInput(device:device) else { failure(); return }
            let s = AVCaptureSession()
            let output = AVCaptureAudioDataOutput()
            guard s.canAddInput(source) else { failure(); return }
            s.addInput(source)
            output.audioSettings = [
                AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 16_000,
                AVNumberOfChannelsKey: 1, AVLinearPCMBitDepthKey: 16,
                AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false,
                AVLinearPCMIsNonInterleaved: false
            ]
            guard s.canAddOutput(output) else { failure(); return }
            s.addOutput(output)
            output.setSampleBufferDelegate(self, queue: queue)
            self.worker = target
            self.session = s
            gotAudio = false
            s.startRunning()
            let id = ObjectIdentifier(s)
            queue.asyncAfter(deadline: .now()+4) { [weak self] in
                guard let self, let current = self.session, ObjectIdentifier(current) == id, !self.gotAudio else { return }
                self.failure()
            }
        }
    }

    private func failure() {
        DispatchQueue.main.async { [report] in report(-1) }
    }
    func stop() {
        queue.async { [self] in
            session?.stopRunning()
            session = nil
            batch.removeAll()
            worker = nil
        }
    }
    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        guard let session, session.outputs.first === output, let block = CMSampleBufferGetDataBuffer(sampleBuffer),
              let desc = CMSampleBufferGetFormatDescription(sampleBuffer),
              let asbd = CMAudioFormatDescriptionGetStreamBasicDescription(desc)?.pointee,
              asbd.mSampleRate == 16000, asbd.mChannelsPerFrame == 1, asbd.mBitsPerChannel == 16 else { return }
        let length = CMBlockBufferGetDataLength(block)
        guard length > 0 else { return }
        var data = Data(count:length)
        let ok = data.withUnsafeMutableBytes { bytes -> Bool in
            guard let ptr = bytes.baseAddress else { return false }
            return CMBlockBufferCopyDataBytes(block,atOffset:0,dataLength:length,destination:ptr)==kCMBlockBufferNoErr
        }
        guard ok else { return }
        gotAudio = true
        batch.append(data)
        guard batch.count >= 1024 else { return }
        worker?.send(["pcm":batch.base64EncodedString()],droppable:true)
        let now = ProcessInfo.processInfo.systemUptime
        if now-lastMeter > 0.083 {
            lastMeter = now
            let sum = batch.withUnsafeBytes { bytes in
                bytes.bindMemory(to:Int16.self).reduce(0.0) { $0 + Double($1)*Double($1) }
            }
            let rms = min(1.0,sqrt(sum/Double(batch.count/2))/4800)
            DispatchQueue.main.async { [report] in report(rms) }
        }
        batch.removeAll(keepingCapacity:true)
    }
}
