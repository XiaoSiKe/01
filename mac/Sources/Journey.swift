import Foundation
import AVFoundation

/// Only a date the owner supplied is stored. A spoken count lasts for this invitation only.
@MainActor
final class Outing {
    enum World: String, CaseIterable {
        case harbor, snow, sky
        var title: String {
            switch self {
            case .harbor: return "蓝湾"
            case .snow: return "雪岭"
            case .sky: return "云港"
            }
        }
        var invitation: String {
            switch self {
            case .harbor: return "走，我们去海边吹吹风。"
            case .snow: return "那就去雪岭。我们沿着山谷慢慢飞。"
            case .sky: return "好。带你去云上，看一座漂浮的城。"
            }
        }
        static func named(in s: String) -> Self? {
            if s.contains("雪山") || s.contains("雪岭") || s.contains("雪景") || s=="雪" || s.contains("雪林") || s.contains("山谷") || s.contains("冰川") {return .snow}
            if s.contains("天空") || s.contains("云端") || s.contains("云上") || s.contains("云港") || s.contains("云岗") || s.contains("云冈") || s.contains("星空") || s.contains("太空") {return .sky}
            if s.contains("海边") || s.contains("大海") || s.contains("蓝湾") || s.contains("蓝弯") || s.contains("港口") || s.contains("江边") || s=="海" || s.hasSuffix("看海") || s.hasSuffix("看海吧") || s.contains("滨水") {return .harbor}
            return nil
        }
    }
    enum Intent {
        case invite, enter(World), control(String), leave, decline
    }

    var offering = false
    var world: World?
    var spokenDays: Int?
    var active: Bool { offering || world != nil }
    private let prefs = UserDefaults.standard
    private let calendar = Calendar(identifier:.gregorian)
    private let iso: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier:"en_US_POSIX")
        f.calendar = Calendar(identifier:.gregorian)
        f.timeZone = .autoupdatingCurrent
        f.dateFormat = "yyyy-MM-dd"
        f.isLenient = false
        return f
    }()
    var date: String {prefs.string(forKey:"lastOutsideDay") ?? ""}
    var today: String {iso.string(from:Date())}
    func saveDate(_ text:String) -> Bool {
        if text.isEmpty { prefs.removeObject(forKey:"lastOutsideDay");return true }
        guard let d=iso.date(from:text),iso.string(from:d)==text,d<=Date() else {return false}
        prefs.set(text,forKey:"lastOutsideDay")
        return true
    }
    func timeline() -> [String:Any] {
        if let count=spokenDays {return ["days":count,"basis":"本轮自述"]}
        guard let day=iso.date(from:date),
              let count=calendar.dateComponents([.day],from:calendar.startOfDay(for:day),to:calendar.startOfDay(for:Date())).day,
              count >= 0 else {return [:]}
        return ["days":count,"basis":"距上次记录","recorded":date]
    }
    func clear(){world=nil;offering=false;spokenDays=nil}

    private static func days(in text:String)->Int? {
        guard let pattern=try? NSRegularExpression(pattern:"([0-9一二两三四五六七八九十百千万零〇]{1,5})天(?:了|都|没有|没|未|不曾){1,4}(?:出城|离开(?:过)?(?:这座|这个)?城市|离开市区|出过城|离开这里|出过市区|出市|出过这座城)"),
              let result=pattern.firstMatch(in:text,range:NSRange(text.startIndex...,in:text)),
              let range=Range(result.range(at:1),in:text) else {return nil}
        let digits=String(text[range])
        if let value=Int(digits) {return value}
        let units:[Character:Int]=["十":10,"百":100,"千":1000,"万":10000]
        var n=0,tail=0
        for ch in digits {
            if let unit=units[ch] {n+=max(1,tail)*unit;tail=0}
            else {tail=tail*10+(ch=="两" ? 2 : ch.wholeNumberValue ?? 0)}
        }
        return min(99999,n+tail)
    }
    func parse(_ raw:String)->Intent? {
        var s=raw.filter{!$0.isWhitespace && !$0.isPunctuation}
        for name in ["你好零一","零一","你好01","01"] where s.hasPrefix(name) {
            s=String(s.dropFirst(name.count));break
        }
        func includes(_ terms:[String])->Bool {terms.contains { s.contains($0) }}
        if includes(["台词","电影里","他的视频","能不能实现","别人说","写一段","测试一下","怎么做","这段代码","这句话","如果我说"]) {return nil}
        if includes(["不要退出","别退出","不要返回","不用返回","不想返回","别带我回去","不要带我回去","别放烟花","不要结束","先别结束","别结束"]) {return nil}
        if active && includes(["先不去了","不想去","不去了","不用了","回去吧","返回桌面","结束旅行","结束旅程","回到现实","结束漫游","回家吧","回到零一","退出城市","离开这里","带我回去","结束散心"]) {
            return offering ? .decline : .leave
        }
        if offering && ["不","算了","不要","算了吧","不了","不用","我想静静","先不去","下次吧"].contains(s) {return .decline}
        if active && ["返回","退出","停止","结束","退出漫游","回家"].contains(s) {return .leave}
        if active,let change=s.range(of:"改去") ?? s.range(of:"换去") ?? s.range(of:"还是去"),
           let destination=World.named(in:String(s[change.upperBound...])), !includes(["不要改去","别改去","不要换去","别换去"]) {
            return .enter(destination)
        }
        if includes(["不想","不要","别带","不需要","不用带","先别","自伤","自残","自杀","不想活","活不下去","伤害自己","结束生命"]) {return nil}
        if world != nil {
            if ["放烟花","放一场烟花","放个烟花","来一场烟花","看烟花","放点烟花","再放一次","烟花秀","烟火秀","我想看烟花","帮我放烟花","放烟花吧","来点烟花"].contains(s) {return .control("fire")}
            if includes(["换一座","重新生成","再来一座","重新造一座","换一座城","再换一座","换个城市","换个地方","换一个城市","换一个地方","下一个城市"]) {return .enter(World.named(in:s) ?? world ?? .harbor)}
            if ["下一站","换一个","再来一个","换一站","去下一站","带我去下一站","下一站吧"].contains(s) {
                switch world {case .harbor:return .enter(.snow);case .snow:return .enter(.sky);default:return .enter(.harbor)}
            }
            let cues:[String:[String]]=[
                "auto":["继续飞","继续","自动飞行","自动巡航","重新巡航","带我飞","继续漫游"],
                "manual":["自由飞行","我来控制","手动","停在这里","悬停","停一下","停下来","暂停"],
                "up":["往上飞","上升","飞高一点","飞高点","升高一点"],
                "down":["下降","往下飞","飞低一点","低一点"],
                "left":["往左看","向左转","左转","看看左边"],
                "right":["往右看","向右转","右转","看看右边"],
                "forward":["往前飞","向前飞","靠近一点","再近一点","前进"],
                "backward":["后退","往后飞","往后退","退一点"],
                "quiet":["静音","关掉音效","关闭音效","安静一点"],
                "sound":["打开音效","恢复声音","恢复音效"],
                "hide":["隐藏界面","隐藏提示","干净画面","清屏"],
                "help":["操作提示","怎么飞","显示提示","操作指南"]]
            for (action,words) in cues where words.contains(s){return .control(action)}
        }
        let dest=World.named(in:s)
        let bareDestination = s.range(of:"^(?:好|好的|那|那就|就|换|改|现在|我们|想|要|去|看|看看|去看|去看看|飞去|飞到|到|选|换到|来)*?(?:海边|蓝湾|蓝弯|雪岭|雪山|山谷|云港|云岗|云冈|云端|云上|天空|大海|海)(?:吧|好了|走走|看看|去|了)?$",options:.regularExpression) != nil
        let direct = includes(["带我去","带我出","带我走","带我逛","陪我去","我想去","我想看","想去看看","带我到","去一趟","我们去","咱们去","带我看看","带我看","带我飞","切换到","去看","换成","现在去"])
        let scene = includes(["虚拟城市","虚拟的城市","虚拟世界","虚拟旅行","虚拟空间","虚拟的世界","虚拟城","虚拟的城","漫游","出去走走","出去玩","出去转转","出去散心","出城走走","一座城","兜兜风","兜风","散散心"])
        if (scene && (direct || includes(["生成","造一座","一下","出发","打开","开始","散散心","出去走走","进入"]))) ||
            (direct && dest != nil) || ((active || s.hasPrefix("去")) && dest != nil && bareDestination) ||
            ["虚拟城市","出发","开始旅行","带我散心","带我离开这里","出去转转","带我出去","带我出去吧","造座城"].contains(s) ||
            (offering && ["好","好的","好啊","好吧","好呀","可以","可以啊","嗯","嗯嗯","行","走","走吧","去吧","去","随便","你选","都行","带我去吧","好走吧","好出发","好的出发","出发吧","可以出发","我们出发吧"].contains(s)){
            if let count=Self.days(in:s){spokenDays=count}
            return .enter(dest ?? .harbor)
        }
        if world != nil {return nil}
        let count=Self.days(in:s)
        let personal=(s.hasPrefix("我") || s.hasPrefix("今天") || s.hasPrefix("最近") || s.hasPrefix("这几天") || s.hasPrefix("感觉") || s.hasPrefix("有点") || s.hasPrefix("好像") || s.count<=6)
        let low = includes(["不开心","不太开心","情绪低落","心情低落","心情不好","心情不太好","心情很差","有点难过","好难过","有点失落","心里有点闷","有点累","好累啊","想透透气","想散心","想出去走走","有点烦","很烦躁","很久没出城","好久没出城","好久没出去","好久没离开","很久没出去","很久没离开","心情不怎么样","心情有点差","不高兴"])
        let quoted = includes(["视频","文章","台词","小说","如果","他说","她说","我没有不开心","不是不开心","没说我不开心","写一段","我朋友","为什么","是什么意思","测试","识别到","检测到","自杀","自残","不想活","结束生命","伤害自己"])
        if (low || count != nil) && (personal || count != nil) && !quoted && s.count<58 {spokenDays=count;return .invite}
        return nil
    }
}

/// Short non-musical cues are mixed independently of the user's system volume.
@MainActor
final class SceneAudio {
    enum Cue:String,CaseIterable {case wake,sense,scan,portal,arrive,wind,sky,snow,fire,power,locate,seal,unfold,ritualReturn="return"
        var loop:Bool {self == .wind || self == .snow || self == .sky}}
    private var bank:[Cue:AVAudioPlayer]=[:]
    private var duck=false
    private var ambience:Cue?
    private var paused=false
    private let prefs=UserDefaults.standard
    var enabled:Bool {
        get {prefs.object(forKey:"journeySound") as? Bool ?? true}
        set {prefs.set(newValue,forKey:"journeySound");if !newValue {silence()} else {resumeWind()}}
    }
    private func player(_ key:Cue)->AVAudioPlayer? {
        if let cached=bank[key]{return cached}
        guard let src=Bundle.main.url(forResource:key.rawValue,withExtension:"wav",subdirectory:"Sounds"),
              let p=try? AVAudioPlayer(contentsOf:src) else {return nil}
        p.numberOfLoops=key.loop ? -1 : 0
        p.prepareToPlay()
        bank[key]=p
        return p
    }
    private func gain(_ key:Cue)->Float {
        if key.loop {return duck ? 0.085 : 0.29}
        return duck ? 0.22 : (key == .wake ? 0.38 : 0.60)
    }
    func talking(_ value:Bool) {
        duck=value
        for (key,p) in bank where p.isPlaying {p.setVolume(gain(key),fadeDuration:value ? 0.08:0.48)}
    }
    func cue(_ key:Cue) {
        guard enabled,!paused,let p=player(key) else {return}
        p.currentTime=0
        p.volume=gain(key)
        if key == .seal,let sweep=bank[.locate],sweep.isPlaying,sweep.currentTime<0.32 {
            p.play(atTime:p.deviceCurrentTime+0.32-sweep.currentTime)
        } else {p.play()}
    }
    func arrived(_ world:Outing.World){
        ambience = world == .sky ? .sky : world == .snow ? .snow : .wind
        cue(.arrive)
        resumeWind()
    }
    func visible(_ value:Bool){paused = !value;if value {resumeWind()} else {silence()}}
    func end() {ambience=nil;silence()}
    private func resumeWind(){
        guard let ambience,enabled,!paused,let p=player(ambience),!p.isPlaying else {return}
        p.volume=0
        p.play()
        p.setVolume(gain(ambience),fadeDuration:1.8)
    }
    private func silence(){for p in bank.values {p.stop();p.currentTime=0}}
}
