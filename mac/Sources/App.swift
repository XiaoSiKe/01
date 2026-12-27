import AppKit
import AVFoundation
import WebKit
import ServiceManagement

@MainActor
private final class StageWindow: NSWindow {
    var exitStage: (() -> Bool)?
    override func sendEvent(_ event: NSEvent) {
        if event.type == .keyDown && event.keyCode == 53 && exitStage?() == true {return}
        super.sendEvent(event)
    }
}

@main
@MainActor
final class LingYi: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    let root = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/零一")
    let prefs = UserDefaults.standard
    private var panel: StageWindow!
    private var web: WKWebView!
    private var studio: Studio?
    private var inStudio:Bool { studio?.view.isHidden == false }
    private var status: NSStatusItem!
    private var micMenu = NSMenuItem()
    private var loginMenu = NSMenuItem()
    private var brain: Worker?
    private var ear: Worker?
    private var synth: Process?
    private let speech = VoiceOutput()
    private let outing = Outing()
    private let soundscape = SceneAudio()
    private var outingSerial = 0
    private var sfxMenu = NSMenuItem()
    private var talking: Bool {phase=="speaking"}
    private var timer: Task<Void,Never>?
    private var fallback: Task<Void,Never>?
    private var pure = false
    private var wasHidden=false
    private var initialRect: NSRect?
    private var manualStage = false
    private var mood: Int { prefs.integer(forKey:"mood") }
    private var closing = false
    private var webReady = false
    private var firstLaunch = true
    private var briefing = false
    private var greetingSent = false
    private var bootMenu = NSMenuItem()
    private var bootVoice:Bool {prefs.bool(forKey:"briefingSpeech")}
    private let hasTrip=Bundle.main.url(forResource:"city",withExtension:"js",subdirectory:"Web") != nil
    private let hasStudio=Bundle.main.url(forResource:"index",withExtension:"html",subdirectory:"Studio") != nil
    private var brainReady = false
    private var earReady = false
    private var locked = false
    private var capturing = false
    private var micState = "loading"
    private var phase = "idle"
    private var pending = false
    private var fromVoice = false
    private var turn = 0
    private var spoken = ""
    private var stats: [String:Any] = [:]
    private var lastMessage = ""
    private var timerEnd: Date?
    private lazy var microphone = Microphone { [weak self] level in self?.meter(level) }
    private var wantsVoice: Bool { prefs.bool(forKey:"voice") }
    private var readAloud: Bool { prefs.bool(forKey:"speak") }

    static func main() {
        signal(SIGPIPE,SIG_IGN)
        let app = NSApplication.shared
        let delegate = LingYi()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        withExtendedLifetime(delegate) { app.run() }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        prefs.register(defaults:["voice":true,"speak":true,"briefingSpeech":true])
        NSApp.appearance = NSAppearance(named:.darkAqua)
        menus()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.userContentController.add(self,name:"lingyi")
        web = WKWebView(frame:.zero,configuration:config)
        web.navigationDelegate = self
        web.underPageBackgroundColor = .black
        panel = StageWindow(contentRect:NSRect(x:0,y:0,width:1140,height:762),
                         styleMask:[.titled,.closable,.miniaturizable,.resizable,.fullSizeContentView],
                         backing:.buffered,defer:false)
        panel.exitStage={ [weak self] in
            guard let self else {return false}
            if self.inStudio {return self.returnFromStudio()}
            if self.briefing {self.stop();return true}
            if self.outing.active {return false}
            guard self.pure else {return false}
            self.endStage()
            return true
        }
        panel.title="零一"
        panel.titleVisibility = .hidden
        panel.titlebarAppearsTransparent = true
        panel.backgroundColor = NSColor(white:0.023,alpha:1)
        panel.isReleasedWhenClosed = false
        panel.minSize=NSSize(width:750,height:570)
        let container=NSView(frame:panel.contentView?.bounds ?? panel.frame)
        panel.contentView=container
        web.frame=container.bounds
        web.autoresizingMask=[.width,.height]
        container.addSubview(web)
        panel.delegate=self
        panel.center()
        panel.setFrameAutosaveName("LingYiWindow")
        guard let folder=Bundle.main.resourceURL else { NSApp.terminate(nil);return }
        let page=folder.appendingPathComponent("Web/index.html")
        web.loadFileURL(page,allowingReadAccessTo:page.deletingLastPathComponent())
        present()
        let d=DistributedNotificationCenter.default()
        d.addObserver(self,selector:#selector(lock),name:NSNotification.Name("com.apple.screenIsLocked"),object:nil)
        d.addObserver(self,selector:#selector(unlock),name:NSNotification.Name("com.apple.screenIsUnlocked"),object:nil)
        let space=NSWorkspace.shared.notificationCenter
        space.addObserver(self,selector:#selector(lock),name:NSWorkspace.sessionDidResignActiveNotification,object:nil)
        space.addObserver(self,selector:#selector(unlock),name:NSWorkspace.sessionDidBecomeActiveNotification,object:nil)
        space.addObserver(self,selector:#selector(sleepMac),name:NSWorkspace.willSleepNotification,object:nil)
        space.addObserver(self,selector:#selector(resumeMac),name:NSWorkspace.didWakeNotification,object:nil)
        launch()
    }

    private func launch() {
        guard let folder=Bundle.main.resourceURL else { return }
        do {
            speech.level = { [weak self] value in
                self?.event("output",["value":value])
            }
            speech.readinessChanged = { [weak self] in self?.snapshot() }
            speech.connect(home:root,resources:folder)
            brain = try Worker(script:"assistant01.py",home:root,resources:folder) { [weak self] in self?.handleBrain($0) }
            ear = try Worker(script:"listen.py",home:root,resources:folder) { [weak self] in self?.handleEar($0) }
        } catch { problem("运行环境未就绪，请重新运行安装脚本。") }
    }

    @objc func present() {
        guard !locked else { return }
        if panel.isMiniaturized {panel.deminiaturize(nil)}
        NSApp.activate(ignoringOtherApps:true)
        panel.makeKeyAndOrderFront(nil)
        soundscape.visible(!inStudio)
        event("visibility",["visible":!inStudio])
    }
    func applicationShouldHandleReopen(_ sender: NSApplication,hasVisibleWindows flag: Bool)->Bool { present();return true }
    func windowDidChangeOcclusionState(_ notification: Notification) {
        let visible = !inStudio && panel.occlusionState.contains(.visible)
        if !visible && briefing && panel.isMiniaturized {stop()}
        soundscape.visible(panel.occlusionState.contains(.visible) && !locked)
        event("visibility",["visible":visible])
    }
    func windowShouldClose(_ sender:NSWindow)->Bool {
        if inStudio && studio?.busy==true {NSSound.beep();return false}
        return true
    }
    func windowWillClose(_ notification: Notification) {
        returnFromStudio()
        endStage()
        soundscape.visible(false)
        event("visibility",["visible":false])
    }

    private func item(_ name:String,_ action:Selector,_ key:String="")->NSMenuItem {
        let i=NSMenuItem(title:name,action:action,keyEquivalent:key)
        i.target=self
        return i
    }
    private func menus(){
        let bar=NSMenu()
        let main=NSMenu()
        main.addItem(item("显示零一",#selector(present)))
        main.addItem(item("重播开机简报",#selector(brief)))
        main.addItem(item("开始说话",#selector(talk),"j"))
        main.addItem(item("停止回答",#selector(endStage),"." ))
        main.addItem(item("切换纯动效",#selector(toggleStage),"k"))
        main.addItem(item("更换形态",#selector(changeMood),"l"))
        main.addItem(item("带我出去走走",#selector(quickTravel),"g"))
        main.addItem(item("悬屏合成台",#selector(toggleStudio),"i"))
        main.addItem(item("新对话",#selector(clear),"n"))
        main.addItem(.separator())
        main.addItem(withTitle:"隐藏零一",action:#selector(NSApplication.hide(_:)),keyEquivalent:"h")
        main.addItem(withTitle:"关闭窗口",action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")
        main.addItem(withTitle:"退出零一",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        bar.addItem(withTitle:"零一",action:nil,keyEquivalent:"").submenu=main
        let edit=NSMenu(title:"编辑")
        for (n,k,s) in [("撤销","z","undo:"),("剪切","x","cut:"),("复制","c","copy:"),("粘贴","v","paste:"),("全选","a","selectAll:")] {
            edit.addItem(withTitle:n,action:NSSelectorFromString(s),keyEquivalent:k)
        }
        bar.addItem(withTitle:"编辑",action:nil,keyEquivalent:"").submenu=edit
        NSApp.mainMenu=bar
        status=NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength)
        if let button=status.button,
           let url=Bundle.main.url(forResource:"MenuMarkTemplate",withExtension:"png"),
           let image=NSImage(contentsOf:url) {
            image.size = NSSize(width:22,height:22)
            image.isTemplate = true
            button.image = image
            button.imagePosition = .imageLeading
            button.setAccessibilityLabel("零一")
        }
        let menu=NSMenu()
        menu.addItem(item("返回零一",#selector(home)))
        menu.addItem(item("开始说话",#selector(talk)))
        menu.addItem(item("切换纯动效",#selector(toggleStage)))
        menu.addItem(item("更换形态",#selector(changeMood)))
        menu.addItem(item("停止回答",#selector(endStage)))
        menu.addItem(item("带我出去走走",#selector(quickTravel)))
        sfxMenu=item("交互音效与环境声",#selector(toggleSounds))
        sfxMenu.state=soundscape.enabled ? .on:.off
        menu.addItem(sfxMenu)
        bootMenu=item("开机语音简报",#selector(toggleBootVoice))
        bootMenu.state=bootVoice ? .on:.off
        menu.addItem(bootMenu)
        menu.addItem(item("重播开机简报",#selector(brief)))
        micMenu=item("语音唤醒",#selector(toggleMic))
        menu.addItem(micMenu)
        loginMenu=item("登录时打开",#selector(toggleLogin))
        loginMenu.state=SMAppService.mainApp.status == .enabled ? .on:.off
        menu.addItem(loginMenu)
        menu.addItem(.separator())
        menu.addItem(item("查看本机资料目录",#selector(openRoot)))
        menu.addItem(item("打开悬屏合成台",#selector(openStudio)))
        menu.addItem(withTitle:"退出零一",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        status.menu=menu
        updateMenu()
    }
    @objc private func toggleBootVoice(){
        prefs.set(!bootVoice,forKey:"briefingSpeech")
        bootMenu.state=bootVoice ? .on:.off
        if briefing && !bootVoice {stop()}
        snapshot()
    }
    @objc private func brief(){
        guard webReady,!locked,!inStudio,!pending else {return}
        if pure {endStage()}
        if talking || briefing || phase=="listening" {stop()}
        present()
        briefing=true
        greetingSent=false
        snapshot()
        event("briefing")
        soundscape.cue(.power)
    }
    private func dismissBriefing(){
        guard briefing else {return}
        briefing=false
        soundscape.end()
        event("briefEnd")
    }
    private func greet(){
        guard briefing,!greetingSent,brainReady,!locked,!pending else {return}
        greetingSent=true
        guard readAloud,bootVoice,phase=="idle",panel.isVisible,panel.occlusionState.contains(.visible) else {return}
        let name=stats["name"] as? String ?? ""
        let welcome=name.isEmpty ? "你好。" : "\(name)，欢迎回来。"
        let n=stats["count"] as? Int ?? 0
        let data=n==0 ? "本机资料库还是空的。" : "已载入\(n)项本机资料。"
        speak(welcome+data,follow:false)
    }
    @objc func toggleLogin(){
        do {
            let app=SMAppService.mainApp
            if app.status == .enabled { try app.unregister() }
            else { try app.register() }
            loginMenu.state=app.status == .enabled ? .on:.off
            if app.status == .requiresApproval {SMAppService.openSystemSettingsLoginItems()}
        }catch {present();notice("无法更新登录项，请在系统设置的登录项中添加零一。")}
    }
    private func updateMenu(){
        micMenu.state=wantsVoice ? .on:.off
        let label = status.button?.image == nil ? "零一" : ""
        status.button?.title = label + (micState=="on" ? "◦" : "")
        status.button?.toolTip = micState=="on" ? "零一 · 本机语音唤醒已开启" : "零一 · 麦克风未开启"
    }
    @objc func changeMood(){theme((mood+1)%3)}
    private func theme(_ value:Int){
        guard (0...2).contains(value) else {return}
        guard !inStudio else {return}
        if value != mood {soundscape.cue(.unfold)}
        prefs.set(value,forKey:"mood")
        event("theme",["value":value])
    }
    @objc func toggleStage(){
        guard returnFromStudio() else {return}
        if pure {endStage();return}
        if briefing {stop()}
        manualStage=true
        immerse(blast:true)
    }
    private func immerse(blast:Bool=false){
        guard !locked else {return}
        if !pure {
            wasHidden = !panel.isVisible || panel.isMiniaturized
            present()
            pure=true
            if !panel.styleMask.contains(.fullScreen), let screen=panel.screen {
                initialRect=panel.frame
                if NSApp.isActive {NSApp.presentationOptions=[.autoHideDock,.autoHideMenuBar]}
                for button in [NSWindow.ButtonType.closeButton,.miniaturizeButton,.zoomButton] {
                    panel.standardWindowButton(button)?.isHidden=true
                }
                panel.setFrame(screen.frame,display:true)
            }
        }
        if blast {soundscape.cue(.wake)}
        event("stage",["active":true,"blast":blast])
    }
    private func restore(){
        cancelTrip()
        guard pure else {return}
        pure=false;manualStage=false
        if let old=initialRect {
            NSApp.presentationOptions=[]
            panel.setFrame(old,display:true)
            for button in [NSWindow.ButtonType.closeButton,.miniaturizeButton,.zoomButton] {
                panel.standardWindowButton(button)?.isHidden=false
            }
        }
        initialRect=nil
        event("stage",["active":false])
    }
    @objc private func endStage(){
        restore()
        stop()
    }
    @objc private func home() {
        returnFromStudio()
        present()
    }
    @objc private func toggleStudio(){
        if inStudio {returnFromStudio()} else {openStudio()}
    }
    @objc private func openStudio(){
        guard !locked,let container=panel.contentView else {return}
        present()
        if inStudio {return}
        guard !pending else {notice("请先结束正在进行的回答。");return}
        if studio == nil {
            studio=Studio(container:container)
            studio?.onReturn={ [weak self] in self?.returnFromStudio() }
            studio?.onCue={ [weak self] cue in
                guard let self,self.inStudio,!self.locked else {return}
                self.soundscape.cue(cue)
            }
        }
        guard let studio else {notice("未找到悬屏合成台资源。");return}
        endStage()
        haltMic("studio")
        soundscape.cue(.unfold)
        event("visibility",["visible":false])
        web.isHidden=true
        studio.view.isHidden=false
        panel.makeFirstResponder(studio.view)
    }
    @discardableResult
    private func returnFromStudio()->Bool {
        guard inStudio, let studio else {return true}
        guard !studio.busy else {return false}
        studio.hide()
        web.isHidden=false
        panel.makeFirstResponder(web)
        soundscape.visible(true)
        if !closing && !locked {soundscape.cue(.ritualReturn)}
        event("visibility",["visible":true])
        if !closing && !locked {startMic()}
        return true
    }
    @objc func openRoot() { NSWorkspace.shared.open(root) }
    @objc func lock(){
        locked=true
        if inStudio {studio?.view.evaluateJavaScript("window.pauseStudio?.()")}
        endStage();haltMic("paused")
        soundscape.visible(false)
    }
    @objc func unlock(){locked=false;soundscape.visible(panel.occlusionState.contains(.visible));startMic()}
    @objc func sleepMac(){endStage();haltMic("paused")}
    @objc func resumeMac(){if !locked {startMic()}}
    @objc func clear(){guard !inStudio else {return};endStage();lastMessage="";brain?.send(["cmd":"clear"]);event("clear")}
    @objc func toggleMic(){
        if AVCaptureDevice.authorizationStatus(for:.audio) == .denied && micState=="denied" {
            if let url=URL(string:"x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone"){NSWorkspace.shared.open(url)}
            return
        }
        if micState=="error" {haltMic("off");startMic();return}
        prefs.set(!wantsVoice,forKey:"voice")
        if wantsVoice {startMic()} else {endStage();haltMic("off")}
        updateMenu()
    }
    func applicationDidBecomeActive(_ notification: Notification) {
        if micState=="denied" && AVCaptureDevice.authorizationStatus(for:.audio) == .authorized {startMic()}
    }
    private func startMic(){
        guard !inStudio else {return}
        guard wantsVoice else {haltMic("off");return}
        guard !capturing,earReady,!locked else {return}
        switch AVCaptureDevice.authorizationStatus(for:.audio){
        case .authorized:
            guard let ear else {return}
            capturing=true
            micState="starting"
            ear.send(["mode":talking ? "talking" : pending ? "busy" : "sleep"])
            microphone.start(ear)
            snapshot()
        case .notDetermined:
            guard micState != "waiting" else {return}
            micState="waiting";snapshot()
            AVCaptureDevice.requestAccess(for:.audio){[weak self] _ in
                Task { @MainActor in self?.startMic() }
            }
        default:haltMic("denied")
        }
    }
    private func haltMic(_ state:String){
        capturing=false
        microphone.stop()
        ear?.send(["mode":"sleep"])
        micState=state
        snapshot()
    }
    private func meter(_ level:Double){
        guard capturing else {return}
        if level<0 {restore();haltMic("error");notice("没有收到麦克风输入，检查设备后点麦克风重试。");return}
        if micState != "on" {micState="on";snapshot()}
        if panel.occlusionState.contains(.visible) {event("level",["value":level])}
    }
    private func snapshot(){
        updateMenu()
        let values:[String:Any]=["ear":earReady,"tts":speech.voiceReady,"travel":hasTrip,"studio":hasStudio,
                                 "bootVoice":bootVoice,"phase":phase,"mic":micState,"speak":readAloud,"ready":brainReady,"stats":stats,
                                 "timerEnd":timerEnd.map{$0.timeIntervalSince1970*1000} ?? 0,"error":lastMessage]
        event("state",values)
        // Operational diagnostics only. No audio, transcripts, titles or identities.
        let health:[String:Any]=["mic":micState,"ready":brainReady,"voice":earReady,"model":stats["model"] as? Bool ?? false,
                                 "items":stats["count"] as? Int ?? 0,"process":ProcessInfo.processInfo.processIdentifier]
        if let data=try? JSONSerialization.data(withJSONObject:health) {
            try? data.write(to:root.appendingPathComponent("status.json"),options:.atomic)
        }
    }
    private func event(_ type:String,_ payload:[String:Any]=[:]){
        guard webReady else {return}
        var msg=payload
        msg["type"]=type
        guard let data=try? JSONSerialization.data(withJSONObject:msg),let json=String(data:data,encoding:.utf8) else {return}
        web.evaluateJavaScript("window.receive01("+json+")")
    }
    private func notice(_ text:String){event("notice",["text":text])}
    private func problem(_ text:String){lastMessage=text;snapshot();notice(text)}
    private func setPhase(_ value:String) {
        phase=value
        soundscape.talking(value=="speaking")
        event("phase",["value":value])
    }

    private func handleEar(_ data:Data) {
        guard !closing else {return}
        if data.isEmpty {earReady=false;haltMic("error");problem("语音引擎未运行，请检查语音模型后重新打开零一。");return}
        guard let e=try? JSONSerialization.jsonObject(with:data) as? [String:Any],let kind=e["type"] as? String else {return}
        if kind=="ready"{earReady=true;startMic();snapshot();return}
        guard !locked,capturing else {return}
        switch kind {
        case "bands":
            if phase=="listening"{event("bands",e)}
        case "clap":
            if pure {
                endStage()
                panel.orderOut(nil)
            }else{
                stop()
                immerse(blast:true)
                if readAloud {speak("我在。",follow:true)} else {listen()}
            }
        case "heard":
            if !pending && !talking {setPhase("listening")}
        case "miss":
            if !pending && !talking {setPhase("idle")}
        case "sleep":
            stop()
            if outing.offering {
                endStage()
                return
            }
            if outing.world != nil && e["explicit"] as? Bool == true {endStage();return}
            if !manualStage && outing.world==nil {
                let hide = pure && wasHidden
                restore()
                if hide {panel.orderOut(nil)}
            }
        case "wake":
            if talking && spoken.contains("零一") {return}
            if pending || briefing {stop()}
            immerse(blast:!pure)
            if readAloud {speak("我在。",follow:true)} else {listen()}
        case "ask":
            if let text=e["text"] as? String {
                if talking && spoken.contains(text) {return}
                if pending || briefing || talking {stop()}
                let command=text.trimmingCharacters(in:.punctuationCharacters.union(.whitespaces))
                if outing.world != nil && ["停下","停在这","等一下"].contains(command) {
                    showTrip(.control("manual"),voice:true)
                    return
                }
                if ["停止","停下","退出","收起来","结束对话","关掉","闭嘴","别说了","休息吧"].contains(command){endStage();return}
                if handleOuting(text,voice:true) {return}
                if outing.offering {cancelTrip()}
                immerse(blast:!pure)
                if ["切换形态","换一个","换个形态","换个颜色","换个样子","换一个形态","换一种"].contains(command){changeMood();listen();return}
                if ["光丝","光丝模式","黑色模式","切换黑色"].contains(command){theme(0);listen();return}
                if ["白描","白描模式","白色模式","切换白色","换成白色"].contains(command){theme(1);listen();return}
                if ["光环","玻璃环","换成光环","玻璃模式","切换光环"].contains(command){theme(2);listen();return}
                if ["查看结果","显示结果","显示资料","看结果","看看结果","查看对话"].contains(command){endStage();return}
                ask(text,voice:true)
            }
        default:break
        }
    }
    private func listen(){
        guard micState=="on",!locked else {setPhase("idle");ear?.send(["mode":"sleep"]);return}
        ear?.send(["mode":"active"])
        setPhase("listening")
    }
    @objc func talk(){
        guard returnFromStudio() else {return}
        present()
        if !wantsVoice || micState=="denied" || micState=="error" {toggleMic();return}
        guard micState=="on" else {notice("请先允许麦克风访问，或在下方输入文字。");return}
        stop()
        immerse(blast:!pure)
        listen()
    }
    private func hush(){
        speech.cancel()
        if let s=synth,s.isRunning {s.terminate()}
        synth=nil
        spoken=""
    }
    @objc func stop(){
        hush()
        dismissBriefing()
        if pending {brain?.send(["cmd":"cancel","turn":turn]);turn += 1}
        pending=false
        fallback?.cancel()
        ear?.send(["mode":"sleep"])
        setPhase("idle")
        event("stop")
    }

    private func speak(_ raw:String,follow:Bool){
        hush()
        guard !locked else {return}
        let output=String(raw.prefix(410)).replacingOccurrences(of:"[*#_~>]",with:"",options:.regularExpression)
        spoken=output
        ear?.send(["mode":"talking"])
        setPhase("speaking")
        speech.play(output) { [weak self] ok in
            guard let self else {return}
            if !ok {self.systemSpeech(output,follow:follow);return}
            self.spoken=""
            if follow {self.listen()} else {self.setPhase("idle");self.ear?.send(["mode":"sleep"])}
        }
    }
    private func systemSpeech(_ output:String,follow:Bool) {
        let job=Process(),input=Pipe()
        job.executableURL=URL(fileURLWithPath:"/usr/bin/say")
        job.arguments=["-v","Tingting","-r","205","-f","-"]
        job.standardInput=input
        job.standardError=FileHandle.nullDevice
        job.terminationHandler={ [weak self] result in
            DispatchQueue.main.async {
                guard let self,self.synth === result else {return}
                self.synth=nil
                self.spoken=""
                if result.terminationStatus != 0 {self.notice("语音输出异常，请检查系统是否已安装中文语音。")}
                if follow {self.listen()} else {self.setPhase("idle");self.ear?.send(["mode":"sleep"])}
            }
        }
        do {
            ear?.send(["mode":"talking"])
            try job.run()
            synth=job
            spoken=output
            setPhase("speaking")
            try input.fileHandleForWriting.write(contentsOf:Data(output.utf8))
            try input.fileHandleForWriting.close()
        }catch {hush();notice("系统朗读不可用。");if follow {listen()} else {setPhase("idle")}}
    }

    private func ask(_ raw:String,voice:Bool){
        let q=raw.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !q.isEmpty,!inStudio else {return}
        let localCommand = q.trimmingCharacters(in:.punctuationCharacters.union(.whitespaces))
        if ["打开悬屏合成台","打开合成台","悬屏合成台","去合成台"].contains(localCommand) {openStudio();return}
        if briefing {stop()}
        if !pending && !voice && handleOuting(q,voice:false) {return}
        if !pending,let world=outing.world,["这是哪里","我在哪","我在哪里","这里是哪","现在在哪","现在是哪里","这是哪座城市","我们在哪","我们在哪里"].contains(localCommand){
            let answer="我们在虚拟城市「\(world.title)」。想换个风景，告诉我「下一站」。"
            event("question",["text":q])
            event("answer",["text":answer,"label":"城市漫游"])
            if voice && readAloud {speak(answer,follow:true)} else if voice {listen()}
            return
        }
        guard brainReady else {notice("本机模型还在载入，请稍后再试。");if voice{listen()};return}
        if pending {return}
        hush()
        fromVoice=voice;pending=true
        ear?.send(["mode":"busy"])
        setPhase("thinking")
        event("question",["text":q])
        turn += 1
        brain?.send(["cmd":"ask","text":q,"voice":voice,"turn":turn,"world":outing.world?.title ?? ""])
        fallback?.cancel()
        fallback=Task { [weak self] in
            try? await Task.sleep(for:.seconds(85))
            guard !Task.isCancelled,let self,self.pending else {return}
            self.endStage();self.notice("这次响应超时，可以缩短问题再试。")
        }
    }
    // Scenes can be requested by speech, typing or a menu item, never by a model reply.
    @objc private func quickTravel(){
        guard !locked,webReady,returnFromStudio() else {return}
        if pending {stop()}
        showTrip(.enter(.harbor),voice:false)
    }
    @objc private func toggleSounds(){
        soundscape.enabled.toggle()
        sfxMenu.state=soundscape.enabled ? .on:.off
        journeySettings()
    }
    private func journeySettings(_ info:String="") {
        event("tripPrefs",["date":outing.date,"today":outing.today,"sound":soundscape.enabled,"info":info])
    }
    private func cancelTrip(){
        guard outing.active else {return}
        outingSerial += 1
        outing.clear()
        soundscape.end()
        event("tripEnd")
    }
    private func handleOuting(_ raw:String,voice:Bool)->Bool {
        guard let request=outing.parse(raw) else {return false}
        showTrip(request,voice:voice)
        return true
    }
    private func showTrip(_ request:Outing.Intent,voice:Bool) {
        guard !locked else {return}
        switch request {
        case .leave,.decline:
            endStage()
            soundscape.cue(.ritualReturn)
            if case .decline = request, voice && readAloud {
                speak("好。我在这儿。",follow:false)
            }
        case .control(let action):
            if action=="quiet" || action=="sound" {
                if soundscape.enabled != (action=="sound") {toggleSounds()}
            } else {event("tripMove",["action":action])}
            hush()
            if voice {listen()} else {ear?.send(["mode":"sleep"]);setPhase("idle")}
        case .invite,.enter:
            let hadTrip=outing.active
            let hadWorld=outing.world != nil
            stop()
            soundscape.end()
            if pure {present()}
            immerse()
            outingSerial += 1
            var payload=outing.timeline()
            payload["serial"]=outingSerial
            let line:String
            if case .enter(let world)=request {
                outing.offering=false
                outing.world=world
                payload["world"]=world.rawValue
                payload["seed"]=Int.random(in:1...2147483600)
                payload["transition"]=hadWorld ? "jump" : hadTrip ? "depart" : "full"
                line=world.invitation
            } else {
                outing.offering=true
                outing.world=nil
                payload["transition"]="offer"
                if let days=payload["days"] as? Int,days>0 {
                    let reply=outing.spokenDays != nil ? "你说，已经有\(days)天没出城了。" : "离上次记下的出城，已经有\(days)天了。"
                    line="我在。"+reply+"想去海边吹吹风，还是去看看雪山？"
                } else {
                    line="我在。先歇一会儿吧。要不要去海边吹吹风，或者去看看雪山？"
                }
            }
            if !hadTrip {soundscape.cue(.sense)}
            event("tripStart",payload)
            if voice && readAloud {speak(line,follow:true)}
            else if voice {listen()}
        }
    }
    private func countdown(_ seconds:Int){
        timer?.cancel()
        timerEnd=seconds>0 ? Date().addingTimeInterval(Double(seconds)):nil
        snapshot()
        guard seconds>0 else {return}
        timer=Task{[weak self] in
            try? await Task.sleep(for:.seconds(seconds))
            guard !Task.isCancelled,let self else {return}
            self.timerEnd=nil;self.snapshot()
            if !self.locked {
                self.present()
                self.notice("计时结束")
                if self.readAloud && !self.pending && !self.talking {self.speak("时间到了。",follow:false)}
                else {NSSound.beep()}
            }
        }
    }
    private func handleBrain(_ data:Data){
        guard !closing else {return}
        if data.isEmpty {brainReady=false;stop();problem("对话服务未启动，请检查运行环境并重启零一。");return}
        guard let e=try? JSONSerialization.jsonObject(with:data) as? [String:Any],let kind=e["type"] as? String else {return}
        if let id=e["turn"] as? Int, id != turn {return}
        switch kind {
        case "ready":brainReady=true;snapshot()
        case "stats":stats=e;snapshot()
        case "modelError":problem("本机对话模型未载入，仍可执行本地指令。")
        case "answer","failure":
            if kind=="failure" && e["turn"] == nil {
                event("operationError",e);return
            }
            guard pending else {if kind=="failure"{notice("操作没有完成，请检查本机资料设置。")};return}
            pending=false
            fallback?.cancel()
            event("answer",e)
            if e["failed"] as? Bool != true,let label=e["label"] as? String,
               !["本机对话","本机参考"].contains(label) {soundscape.cue(.seal)}
            if let seconds=e["timer"] as? Int {countdown(seconds)}
            if fromVoice && readAloud && e["quiet"] as? Bool != true {speak(e["text"] as? String ?? "完成了。",follow:true)}
            else if fromVoice && e["quiet"] as? Bool != true {
                if outing.world==nil && !manualStage {restore()}
                listen()
            }
            else {setPhase("idle");ear?.send(["mode":"sleep"]);if !manualStage && outing.world==nil {restore()}}
        case "search":if pending {event(kind,e);soundscape.cue(.locate)}
        case "stream":if pending {event(kind,e)}
        case "browse":event(kind,e)
        case "refreshed","file":
            event(kind,e)
            if e["failed"] as? Bool != true {soundscape.cue(.seal)}
        default:break
        }
    }

    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,
                 decisionHandler:@escaping @MainActor (WKNavigationActionPolicy)->Void) {
        guard let url=action.request.url else {decisionHandler(.cancel);return}
        if url.isFileURL,let dir=Bundle.main.resourceURL?.appendingPathComponent("Web") {
            decisionHandler(url.deletingLastPathComponent().standardizedFileURL.path == dir.standardizedFileURL.path ? .allow:.cancel)
        }else{decisionHandler(.cancel)}
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webReady=false
        endStage()
        webView.reload()
    }
    func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage){
        guard message.frameInfo.isMainFrame,message.frameInfo.request.url?.isFileURL==true,
              let msg=message.body as? [String:Any],let cmd=msg["cmd"] as? String else {return}
        switch cmd {
        case "ready":
            webReady=true;snapshot();event("theme",["value":mood]);event("stage",["active":pure]);journeySettings()
            if firstLaunch {firstLaunch=false;brief()}
        case "brief":brief()
        case "briefEnd":if briefing {if talking {stop()} else {dismissBriefing()}}
        case "greet":greet()
        case "briefCue":
            guard briefing,!locked else {return}
            if msg["cue"] as? String=="index" {soundscape.cue(.locate)}
            else if msg["cue"] as? String=="ready" {soundscape.cue(.seal)}
        case "shelf":if !locked && !inStudio {soundscape.cue(.unfold)}
        case "bootVoice":toggleBootVoice()
        case "trip":
            guard !locked,let world=msg["world"] as? String else {return}
            if pending && outing.active {stop()}
            guard !pending else {return}
            if world=="offer" {showTrip(.invite,voice:false)}
            else if let selected=Outing.World(rawValue:world) {showTrip(.enter(selected),voice:false)}
        case "tripDate":
            if let date=msg["date"] as? String {
                let ok=outing.saveDate(date)
                journeySettings(ok ? "已更新" : "请选择今天或更早的日期")
            }
        case "tripControl":
            guard outing.active,let key=msg["action"] as? String else {return}
            if key=="back" {showTrip(.leave,voice:false)}
            else if key=="cancel" {showTrip(.decline,voice:false)}
            else if key=="repeat",let world=outing.world {showTrip(.enter(world),voice:false)}
            else if key=="audio" {toggleSounds()}
            else if key=="failed" {endStage();notice("城市画面没有载入。请检查图形加速。")}
        case "tripCue":
            guard outing.active,(msg["serial"] as? Int)==outingSerial,!locked else {return}
            switch msg["cue"] as? String {
            case "scan": soundscape.cue(.scan)
            case "portal": soundscape.cue(.portal)
            case "arrive": if let world=outing.world {soundscape.arrived(world)}
            case "fire":soundscape.cue(.fire)
            default: break
            }
        case "soundToggle":toggleSounds()
        case "studio":openStudio()
        case "stage":toggleStage()
        case "exit":endStage()
        case "theme":if let value=msg["value"] as? Int {theme(value)}
        case "ask":if let q=msg["text"] as? String {ask(String(q.prefix(1800)),voice:false)}
        case "talk":talk()
        case "mic":toggleMic()
        case "speak":
            prefs.set(!readAloud,forKey:"speak")
            if !readAloud && talking {endStage()}
            snapshot()
        case "read":if !pending,let text=msg["text"] as? String {speak(text,follow:false)}
        case "clear":clear()
        case "stop":stop()
        case "drag":if let event=NSApp.currentEvent,event.type == .leftMouseDown {panel.performDrag(with:event)}
        case "root":openRoot()
        case "refresh","browse","forget","file":
            guard !locked,!inStudio else {return}
            if cmd=="refresh" {soundscape.cue(.locate)}
            brain?.send(msg)
        default:break
        }
    }

    func applicationWillTerminate(_ notification: Notification) {
        closing=true
        studio?.shutdown()
        restore()
        hush()
        timer?.cancel()
        fallback?.cancel()
        microphone.stop()
        speech.disconnect()
        brain?.stop()
        ear?.stop()
        try? FileManager.default.removeItem(at:root.appendingPathComponent("status.json"))
    }
}
