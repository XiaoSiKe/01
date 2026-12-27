// Run with swift Tests/SceneCheck.swift from mac/. Real WebKit, synthetic bridge,
// no microphone, local data or sound. Only external dependency is a Mac display.
import AppKit
import WebKit
import Foundation

@MainActor
final class Check: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    let window=NSWindow(contentRect:NSRect(x:0,y:0,width:960,height:640),styleMask:[.borderless],backing:.buffered,defer:false)
    var page:WKWebView!
    var events=[[String:Any]]()
    var loaded=false
    func userContentController(_ sender: WKUserContentController,didReceive message: WKScriptMessage) {
        if let obj=message.body as? [String:Any] {events.append(obj)}
    }
    func webView(_ webView: WKWebView,didFinish navigation:WKNavigation!){loaded=true}
    func evaluate(_ code:String) async throws -> String {
        let value=try await page.evaluateJavaScript("String("+code+")")
        return value as? String ?? ""
    }
    func check(_ condition:String) async throws {
        let value=try await evaluate(condition)
        guard value=="true" else {
            let info=try await evaluate("JSON.stringify([document.body.className,window.testErrors,document.querySelector('.trip')?.className,window.draws,document.hidden,document.querySelector('.trip-space')?.style.opacity,window.pose,performance.now(),document.URL])")
            print("FAIL",condition,value,info,events.suffix(5));exit(1)
        }
    }
    func waitUntil(_ condition:String,seconds:Double=14) async throws {
        let end=Date().addingTimeInterval(seconds)
        while Date()<end {
            if try await evaluate(condition)=="true"{return}
            try await Task.sleep(for:.milliseconds(100))
        }
        try await check(condition)
    }
    func snap(_ name:String) async throws {
        guard let folder=ProcessInfo.processInfo.environment["SCENE_SNAPSHOTS"] else {return}
        let img=try await page.takeSnapshot(configuration:nil)
        if let data=img.tiffRepresentation,let bitmap=NSBitmapImageRep(data:data),
           let jpg=bitmap.representation(using:.jpeg,properties:[.compressionFactor:0.88]){
            try jpg.write(to:URL(fileURLWithPath:folder).appendingPathComponent(name+".jpg"))
        }
    }
    func run() async throws {
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let js="""
        window.testErrors=[];window.draws=0;
        window.addEventListener('error',e=>testErrors.push(e.message+' @'+e.lineno));
        window.addEventListener('unhandledrejection',e=>testErrors.push(String(e.reason)));
        window.addEventListener('DOMContentLoaded',()=>{
          const build=create01City;
          window.create01City=c=>{
            const city=build(c), draw=city.draw;
            city.draw=data=>{
              const pose=draw(data);
              if(pose){window.draws++;window.pose={...pose}}
              return pose
            };
            return city
          };
          window.testMsg=(type,data={})=>receive01({type,...data});
          window.trip=(world,serial,transition='jump')=>{
            window.draws=0;
            testMsg('stage',{active:true});
            testMsg('tripStart',{world,seed:324924+serial,serial,transition})
          }
        });
        """
        let controller=config.userContentController
        controller.addUserScript(WKUserScript(source:js,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        controller.add(self,name:"lingyi")
        page=WKWebView(frame:window.contentView!.bounds,configuration:config)
        page.navigationDelegate=self
        window.contentView=page
        window.center();window.level = .floating
        window.orderFrontRegardless()
        let url=URL(fileURLWithPath:CommandLine.arguments.dropFirst().first ?? "Web/index.html").standardizedFileURL
        page.loadFileURL(url,allowingReadAccessTo:url.deletingLastPathComponent())
        for _ in 0..<80 where !loaded {try await Task.sleep(for:.milliseconds(100))}
        try await check("typeof receive01==='function' && !testErrors.length")
        _=try await evaluate("testMsg('state',{ready:true,travel:true,studio:true,ear:true,tts:true,bootVoice:true,mic:'on',phase:'idle',speak:true,timerEnd:0,stats:{model:true,semantic:true,name:'行者',byline:'一号玩家',role:'社区发起人',count:31,passages:82,groups:{文章:18,视频:13,记忆:0}}})")
        _=try await evaluate("testMsg('briefing')")
        try await waitUntil("document.querySelector('#briefing').classList.contains('resolved')")
        try await Task.sleep(for:.milliseconds(640))
        try await check("document.querySelector('.boot-count').textContent==='31' && document.querySelectorAll('.boot-modules .online').length===6")
        try await snap("boot")
        guard events.filter({$0["cmd"] as? String=="greet"}).count==1 else {print("FAIL greeting");exit(1)}
        _=try await evaluate("testMsg('briefEnd')")
        try await Task.sleep(for:.milliseconds(900))
        try await check("document.querySelector('#briefing').hidden && !testErrors.length")
        try await snap("home")
        _=try await evaluate("document.querySelector('#libBtn').click()")
        _=try await evaluate("testMsg('browse',{tag:'',items:Array.from({length:9},(_,i)=>({title:'沿海旅行手记　·　'+(i+1),tag:'文章',path:'/test/'+i}))})")
        try await Task.sleep(for:.milliseconds(580))
        try await check("document.querySelectorAll('#files .item').length===9")
        try await snap("shelf")
        _=try await evaluate("document.querySelector('#library').close()")
        _=try await evaluate("(testMsg('stage',{active:true}),testMsg('question',{text:'找三条成片'}),testMsg('answer',{label:'成片',text:'找到了。',items:['潮汐观测','候鸟来信','白昼灯塔'].map(title=>({title,tag:'视频'}))}))")
        try await Task.sleep(for:.milliseconds(670))
        try await snap("results")
        try await check("!document.querySelector('#activity').hidden")
        _=try await evaluate("testMsg('clear')")
        _=try await evaluate("testMsg('tripPrefs',{sound:true})")
        print("OK boot, home, library, results")
        _=try await evaluate("trip(null,1,'offer')")
        try await waitUntil("document.querySelector('.ask-trip')!==null")
        _=try await evaluate("trip('harbor',2,'depart')")
        for (index,world) in ["harbor","snow","sky"].enumerated(){
            if index>0 {
                _=try await evaluate("(trip('harbor',22),trip('\(world)',\(index+2)))")
            }
            try await waitUntil("window.draws>5&&!!document.querySelector('.can-fly')")
            try await check("!testErrors.length && document.querySelector('.trip-space').width>500")
            _=try await evaluate("testMsg('tripMove',{action:'chat'})")
            try await check("document.activeElement.matches('.trip-dialogue input')")
            _=try await evaluate("testMsg('tripMove',{action:'chat'})")
            _=try await evaluate("(testMsg('question',{text:'这里是哪'}),testMsg('answer',{label:'城市漫游',text:'正在漫游'}))")
            try await check("document.querySelector('.trip-dialogue output').textContent==='正在漫游'")
            _=try await evaluate("testMsg('tripMove',{action:'manual'})")
            try await Task.sleep(for:.milliseconds(230))
            _=try await evaluate("(window.at=pose.bearing,testMsg('tripMove',{action:'right'}))")
            try await waitUntil("Math.abs(pose.bearing-at)>.12")
            _=try await evaluate("testMsg('tripMove',{action:'fire'})")
            try await Task.sleep(for:.milliseconds(150))
            for cue in ["portal","arrive","fire"] {
                let n=events.filter{($0["serial"] as? Int)==index+2 && ($0["cue"] as? String)==cue}.count
                guard n==1 else {print("FAIL cue",world,cue,n);exit(1)}
            }
            _=try await evaluate("testMsg('tripMove',{action:'auto'})")
            try await check("document.querySelector('.trip-mode').textContent==='自动巡航'")
            _=try await evaluate("testMsg('visibility',{visible:false})")
            _=try await evaluate("window.at=draws")
            try await Task.sleep(for:.milliseconds(250))
            try await check("at===draws")
            _=try await evaluate("testMsg('visibility',{visible:true})")
            try await waitUntil("draws>at+8")
            try await snap(world)
            print("OK",world,try await evaluate("draws"),"frames")
        }
        _=try await evaluate("testMsg('tripEnd')")
        _=try await evaluate("trip('harbor',10,'full')")
        try await waitUntil("draws>60 && +document.querySelector('.trip-space').style.opacity>.99",seconds:15)
        try await check("!testErrors.length && !document.querySelector('.trip-failed')")
        try await snap("approach")
        try await waitUntil("pose.y<27",seconds:24)
        try await snap("cruise")
        for (i,world) in ["snow","sky"].enumerated(){
            _=try await evaluate("trip('\(world)',\(i+30))")
            try await waitUntil("draws>45 && pose.y<27",seconds:22)
            try await check("document.querySelector('.trip-space').getContext('webgl2').getError()===0")
            try await snap("cruise-"+world)
            _=try await evaluate("window.at=pose.z")
            try await waitUntil("Math.abs(pose.z-at)>2")
            print("OK cruising",world)
        }
        _=try await evaluate("testMsg('tripEnd')")
        try await check("document.querySelector('.trip').hidden && !testErrors.length")
        print("OK full flight, pause/resume, teardown")
    }
}
Task { @MainActor in
    do {try await Check().run();exit(0)}
    catch {print("FAIL",error);exit(1)}
}
NSApplication.shared.run()
