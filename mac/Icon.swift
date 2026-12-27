import AppKit

// One official 01PLAYER outline, including its original clear space, at every scale.
let iconset = URL(fileURLWithPath: CommandLine.arguments[1])
let resources = URL(fileURLWithPath: CommandLine.arguments[2])
let source = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("Web/mark.svg")
guard let mark = NSImage(contentsOf: source), mark.isValid else {
    fputs("无法加载 Web/mark.svg\n", stderr); exit(1)
}
mark.cacheMode = .never

func render(_ size: Int, dock: Bool, to destination: URL) throws {
    guard let context = CGContext(
        data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0,
        space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else { throw CocoaError(.fileWriteUnknown) }

    let side = CGFloat(size)
    let canvas = CGRect(x: 0, y: 0, width: side, height: side)
    let inset = dock ? (side * 0.094).rounded() : 0
    let tile = canvas.insetBy(dx: inset, dy: inset)
    if dock {
        let radius = tile.width * 0.225
        let mask = CGPath(roundedRect: tile, cornerWidth: radius, cornerHeight: radius, transform: nil)
        context.addPath(mask)
        context.clip()
        context.setFillColor(CGColor(gray: 0, alpha: 1))
        context.fill(tile)
        // A hairline around the tile keeps the black edge legible on a dark Dock.
        context.addPath(mask)
        context.setLineWidth(max(1, side / 130))
        context.setStrokeColor(CGColor(gray: 1, alpha: 0.18))
        context.strokePath()
    }

    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(cgContext: context, flipped: false)
    mark.draw(in: tile, from: .zero, operation: .sourceOver, fraction: 1)
    NSGraphicsContext.restoreGraphicsState()

    guard let image = context.makeImage(),
          let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])
    else { throw CocoaError(.fileWriteUnknown) }
    try png.write(to: destination)
}

for base in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let suffix = scale == 2 ? "@2x" : ""
        let filename = "icon_\(base)x\(base)\(suffix).png"
        try render(base * scale, dock: true, to: iconset.appendingPathComponent(filename))
    }
}
try render(48, dock: false, to: resources.appendingPathComponent("MenuMarkTemplate.png"))
