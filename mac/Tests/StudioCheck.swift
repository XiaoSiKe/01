// swift Tests/StudioCheck.swift Studio/index.html
// Use WebKit to exercise calibration and PNG sequence generation. The test sink
// accepts no paths from the page and never opens a save panel.
import WebKit
import AppKit

@MainActor
final class StudioCheck:NSObject,WKScriptMessageHandlerWithReply {
    let window=NSWindow(contentRect:NSRect(x:0,y:0,width:1120,height:740),styleMask:[.borderless],backing:.buffered,defer:false)
    let folder=FileManager.default.temporaryDirectory.appendingPathComponent("ly-test-"+UUID().uuidString)
    private var file:FileHandle?
    private var completed=0
    private var page:WKWebView!
    func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage,
                               replyHandler:@escaping @MainActor (Any?,String?)->Void) {
        do {
            let msg=message.body as! [String:Any]
            switch msg["op"] as? String {
            case "begin":
                let dest=folder.appendingPathComponent(completed==0 ? "calibration.json":"layer.zip")
                try Data().write(to:dest,options:.withoutOverwriting)
                file=try FileHandle(forWritingTo:dest)
            case "append":try file!.write(contentsOf:Data(base64Encoded:msg["content"] as! String)!)
            case "complete":try file!.close();file=nil;completed+=1
            case "abort":try file?.close();file=nil
            default:break
            }
            replyHandler(true,nil)
        } catch {replyHandler(nil,error.localizedDescription)}
    }
    func wait(_ condition:String) async throws {
        for _ in 0..<500 {
            if try await page.evaluateJavaScript("Boolean("+condition+")") as? Bool == true {return}
            try await Task.sleep(for:.milliseconds(100))
        }
        throw NSError(domain:"StudioCheck",code:1,userInfo:[NSLocalizedDescriptionKey:"Timed out waiting for "+condition])
    }
    func run(_ pageURL:URL) async throws {
        try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:false)
        defer{try? FileManager.default.trashItem(at:folder,resultingItemURL:nil)}
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addScriptMessageHandler(self,contentWorld:.page,name:"studio")
        page=WKWebView(frame:window.contentView!.bounds,configuration:config)
        window.contentView=page
        window.center();window.level = .floating;window.orderFrontRegardless()
        page.loadFileURL(pageURL,allowingReadAccessTo:pageURL.deletingLastPathComponent())
        try await wait("window.pauseStudio && !document.getElementById('export').disabled")
        _=try await page.evaluateJavaScript("""
          const el=id=>document.getElementById(id);
          el('duration').value=4;el('duration').dispatchEvent(new Event('change'));
          el('size').value='1280';el('fps').value='24';
          el('save').click()
        """)
        try await wait("document.getElementById('hint').textContent.includes('已保存')")
        let calibration=try Data(contentsOf:folder.appendingPathComponent("calibration.json"))
        let saved=try JSONSerialization.jsonObject(with:calibration) as! [String:Any]
        guard saved["duration"] as? Int==4,(saved["panels"] as? [Any])?.count==2 else {throw CocoaError(.fileReadCorruptFile)}
        _=try await page.evaluateJavaScript("document.getElementById('export').click()")
        try await wait("document.getElementById('hint').textContent.includes('透明序列已生成')")
        let unzip=Process()
        unzip.currentDirectoryURL=folder
        unzip.executableURL=URL(fileURLWithPath:"/usr/bin/unzip")
        unzip.arguments=["-q","layer.zip"]
        try unzip.run();unzip.waitUntilExit()
        guard completed==2,unzip.terminationStatus==0 else {throw CocoaError(.fileReadCorruptFile)}
        let frames=try FileManager.default.contentsOfDirectory(atPath:folder.path).filter{$0.hasSuffix(".png")}.sorted()
        guard frames.count==96 else {throw CocoaError(.fileReadCorruptFile)}
        let frame=NSBitmapImageRep(data:try Data(contentsOf:folder.appendingPathComponent(frames[48])))!
        guard frame.hasAlpha,frame.pixelsWide==1280,frame.pixelsHigh==720,
              frame.colorAt(x:640,y:360)?.alphaComponent==0 else {throw CocoaError(.fileReadCorruptFile)}
        var left=0,right=0
        for y in stride(from:0,to:720,by:10) {
            for x in stride(from:0,to:1280,by:10) where (frame.colorAt(x:x,y:y)?.alphaComponent ?? 0)>0.03 {
                if x<430 {left+=1}
                if x>850 {right+=1}
            }
        }
        guard left>10,right>10 else {throw CocoaError(.fileReadCorruptFile)}
        print("OK calibration, 96 RGBA frames at 1280 × 720 / 24 fps, visible left/right, transparent centre",left,right)
    }
}
Task { @MainActor in
    do {
        try await StudioCheck().run(URL(fileURLWithPath:CommandLine.arguments.dropFirst().first ?? "Studio/index.html").standardizedFileURL)
        exit(0)
    } catch {print("FAIL",error.localizedDescription);exit(1)}
}
NSApplication.shared.run()
