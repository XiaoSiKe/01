import Foundation

/// A single reader preserves the order of partial and final model output. Pipes are
/// private to the app. The writer never blocks the audio or main thread.
final class Worker: @unchecked Sendable {
    private let task = Process()
    private let input = Pipe()
    private let output = Pipe()
    private let writer = DispatchQueue(label: "01.worker.write")
    private let reader = DispatchQueue(label: "01.worker.read")
    private let receive: @MainActor @Sendable (Data) -> Void
    private var pending = 0
    private let lock = NSLock()

    init(script: String, home: URL, resources: URL,
         receive: @escaping @MainActor @Sendable (Data) -> Void) throws {
        self.receive = receive
        task.executableURL = home.appendingPathComponent("runtime/bin/python")
        task.arguments = ["-I","-B","-u",resources.appendingPathComponent("Engine/" + script).path]
        task.currentDirectoryURL = home
        task.standardInput = input
        task.standardOutput = output
        task.standardError = FileHandle.nullDevice
        task.environment = [
            "HOME":NSHomeDirectory(), "ZERO_HOME":home.path, "LANG":"en_US.UTF-8",
            "PATH":"/usr/bin:/bin:/usr/sbin:/sbin", "TMPDIR":NSTemporaryDirectory(),
            "HF_HUB_OFFLINE":"1","TOKENIZERS_PARALLELISM":"false"
        ]
        try task.run()
        let file = output.fileHandleForReading
        reader.async {
            var buffer = Data()
            while true {
                let piece = file.availableData
                if piece.isEmpty { break }
                buffer.append(piece)
                while let end = buffer.firstIndex(of: 10) {
                    let line = Data(buffer[..<end])
                    buffer.removeSubrange(...end)
                    DispatchQueue.main.async { receive(line) }
                }
            }
            DispatchQueue.main.async { receive(Data()) }
        }
    }

    func send(_ packet: [String:Any], droppable: Bool = false) {
        guard var line = try? JSONSerialization.data(withJSONObject: packet) else { return }
        line.append(10)
        lock.lock()
        if droppable && pending > 32 { lock.unlock(); return }
        pending += 1
        lock.unlock()
        writer.async { [self, line] in
            if task.isRunning { try? input.fileHandleForWriting.write(contentsOf: line) }
            lock.lock()
            pending -= 1
            lock.unlock()
        }
    }

    func stop() {
        writer.async { [self] in
            try? input.fileHandleForWriting.close()
            if task.isRunning { task.terminate() }
        }
    }
}
