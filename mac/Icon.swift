import AppKit

let folder=URL(fileURLWithPath:CommandLine.arguments[1])
let cs=CGColorSpaceCreateDeviceRGB()
for base in [16,32,128,256,512] {
    for mult in [1,2] {
        let n=base*mult
        guard let g=CGContext(data:nil,width:n,height:n,bitsPerComponent:8,bytesPerRow:0,space:cs,bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue) else {exit(1)}
        g.scaleBy(x:CGFloat(n)/1024,y:CGFloat(n)/1024)
        let rect=CGRect(x:62,y:62,width:900,height:900)
        let path=CGPath(roundedRect:rect,cornerWidth:209,cornerHeight:209,transform:nil)
        g.addPath(path);g.clip()
        g.setFillColor(CGColor(red:0.018,green:0.022,blue:0.04,alpha:1))
        g.fill(rect)
        g.addPath(path);g.setLineWidth(11);g.setStrokeColor(CGColor(gray:0.45,alpha:0.56));g.strokePath()
        g.translateBy(x:512,y:512)
        g.concatenate(CGAffineTransform(a:1,b:0,c:0.19,d:1,tx:0,ty:0))
        g.setShadow(offset:.zero,blur:52,color:CGColor(red:0.12,green:0.36,blue:1,alpha:0.8))
        g.addEllipse(in:CGRect(x:-260,y:-283,width:520,height:566))
        g.setLineWidth(91);g.replacePathWithStrokedPath()
        g.setStrokeColor(CGColor(gray:1,alpha:1))
        g.saveGState();g.clip()
        if let gradient=CGGradient(colorsSpace:cs,colors:[CGColor(red:0.54,green:0.41,blue:1,alpha:1),CGColor(red:0.21,green:0.54,blue:1,alpha:1),CGColor(gray:1,alpha:1),CGColor(red:0.9,green:0.95,blue:1,alpha:1)] as CFArray,locations:[0,0.28,0.72,1]){
            g.drawLinearGradient(gradient,start:CGPoint(x:240,y:-265),end:CGPoint(x:-200,y:248),options:[.drawsBeforeStartLocation,.drawsAfterEndLocation])
        }
        g.restoreGState()
        g.setFillColor(CGColor(gray:1,alpha:1))
        g.move(to:CGPoint(x:-88,y:94))
        for (x,y) in [(-20,149),(54,149),(54,-146),(-21,-146),(-21,67),(-88,19)]{
            g.addLine(to:CGPoint(x:x,y:y))
        }
        g.closePath();g.fillPath()
        guard let im=g.makeImage(),let data=NSBitmapImageRep(cgImage:im).representation(using:.png,properties:[:]) else {exit(1)}
        let suffix=mult==2 ? "@2x.png" : ".png"
        try data.write(to:folder.appendingPathComponent("icon_\(base)x\(base)"+suffix))
    }
}
