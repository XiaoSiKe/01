import AppKit
import UniformTypeIdentifiers
import WebKit

/// A second view in the existing window. This page only has the studio bridge,
/// never the assistant's microphone, knowledge base or action bridge.
@MainActor
final class Studio: NSObject, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    let view: WKWebView
    var onReturn: (() -> Void)?
    var onCue: ((SceneAudio.Cue) -> Void)?
    private let page: URL
    private var output: Output?
    private var choosingFile = false
    var busy: Bool { choosingFile || output != nil }

    init?(container: NSView) {
        guard let url=Bundle.main.url(forResource:"index",withExtension:"html",subdirectory:"Studio") else {return nil}
        page=url.standardizedFileURL
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically=false
        view=WKWebView(frame:container.bounds,configuration:config)
        super.init()
        view.configuration.userContentController.addScriptMessageHandler(self, contentWorld:.page, name:"studio")
        view.navigationDelegate=self
        view.uiDelegate=self
        view.autoresizingMask=[.width,.height]
        view.underPageBackgroundColor=NSColor(white:0.05,alpha:1)
        container.addSubview(view)
        view.loadFileURL(page,allowingReadAccessTo:page.deletingLastPathComponent())
    }

    func hide() {
        view.evaluateJavaScript("window.pauseStudio?.()")
        view.isHidden=true
    }

    func shutdown() {
        output?.cancel()
        output=nil
        view.configuration.userContentController.removeScriptMessageHandler(forName:"studio",contentWorld:.page)
    }

    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,
                 decisionHandler:@escaping @MainActor (WKNavigationActionPolicy)->Void) {
        let allowed=action.targetFrame?.isMainFrame==true && action.request.url?.standardizedFileURL==page
        decisionHandler(allowed ? .allow : .cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView:WKWebView) {
        output?.cancel()
        output=nil
        view.loadFileURL(page,allowingReadAccessTo:page.deletingLastPathComponent())
    }

    func webView(_ webView:WKWebView,runOpenPanelWith parameters:WKOpenPanelParameters,
                 initiatedByFrame frame:WKFrameInfo,
                 completionHandler:@escaping @MainActor ([URL]?)->Void) {
        guard frame.isMainFrame,frame.request.url?.standardizedFileURL==page,
              !view.isHidden,!busy,let window=view.window else {completionHandler(nil);return}
        let picker=NSOpenPanel()
        picker.canChooseFiles=true
        picker.canChooseDirectories=false
        picker.allowsMultipleSelection=false
        picker.allowedContentTypes=[.movie,.video,.json]
        choosingFile=true
        picker.beginSheetModal(for:window){ [weak self] response in
            self?.choosingFile=false
            completionHandler(response == .OK ? picker.urls : nil)
        }
    }

    func userContentController(_ userContentController:WKUserContentController,
                               didReceive message:WKScriptMessage,
                               replyHandler:@escaping @MainActor (Any?,String?)->Void) {
        guard message.frameInfo.isMainFrame,message.frameInfo.request.url?.standardizedFileURL==page,
              let msg=message.body as? [String:Any],let op=msg["op"] as? String else {
            replyHandler(nil,"无效的合成台请求。");return
        }
        do {
            switch op {
            case "preview":
                if !view.isHidden && !busy {onCue?(.unfold)}
            case "back":
                if !busy {onReturn?()}
            case "begin":
                guard !view.isHidden,!busy,let window=view.window,let name=msg["name"] as? String,
                      !name.contains("/"),name.count<100,
                      name.hasSuffix(".zip") || name.hasSuffix(".json")
                else {replyHandler(nil,"请先完成当前操作。");return}
                let panel=NSSavePanel()
                let isZip=name.hasSuffix(".zip")
                panel.allowedContentTypes=isZip ? [.zip] : [.json]
                panel.nameFieldStringValue=name
                panel.canCreateDirectories=true
                choosingFile=true
                panel.beginSheetModal(for:window){ [weak self] response in
                    self?.choosingFile=false
                    guard let self,response == .OK,let url=panel.url else {replyHandler(false,nil);return}
                    do {
                        self.output=try Output(destination:url,limit:isZip ? 0xff000000 : 65536)
                        replyHandler(true,nil)
                    } catch { replyHandler(nil,"无法写入所选目录。") }
                }
                return
            case "append":
                guard let output,let text=msg["content"] as? String,text.utf8.count<=1_500_000,
                      let data=Data(base64Encoded:text) else {
                    replyHandler(nil,"缺少有效的导出数据。");return
                }
                try output.append(data)
            case "complete":
                guard let output else {replyHandler(nil,"导出已取消。");return}
                try output.finish()
                self.output=nil
                onCue?(.seal)
            case "abort":
                output?.cancel()
                output=nil
            default:
                replyHandler(nil,"不支持的操作。");return
            }
            replyHandler(true,nil)
        } catch {
            output?.cancel()
            output=nil
            replyHandler(nil,"保存失败，请检查写入权限和磁盘空间。")
        }
    }

    /// The web view supplies bytes, never a destination path. Do not modify an
    /// existing file until the user has confirmed the path and the export is complete.
    private final class Output {
        let destination:URL
        let partial:URL
        let file:FileHandle
        let limit:UInt64
        var count:UInt64=0

        init(destination:URL,limit:UInt64) throws {
            self.destination=destination
            self.limit=limit
            let path=destination.deletingLastPathComponent().appendingPathComponent(".lingyi-\(UUID().uuidString).partial")
            partial=path
            try Data().write(to:path,options:.withoutOverwriting)
            do {file=try FileHandle(forWritingTo:path)}
            catch {try? FileManager.default.removeItem(at:path);throw error}
        }

        func append(_ data:Data) throws {
            guard count+UInt64(data.count)<=limit else {throw CocoaError(.fileWriteOutOfSpace)}
            try file.write(contentsOf:data)
            count+=UInt64(data.count)
        }

        func finish() throws {
            guard count>0 else {throw CocoaError(.fileWriteUnknown)}
            try file.synchronize()
            try file.close()
            let fm=FileManager.default
            if fm.fileExists(atPath:destination.path) {
                _=try fm.replaceItemAt(destination,withItemAt:partial)
            } else {
                try fm.moveItem(at:partial,to:destination)
            }
        }

        func cancel() {
            try? file.close()
            try? FileManager.default.removeItem(at:partial)
        }
    }
}
