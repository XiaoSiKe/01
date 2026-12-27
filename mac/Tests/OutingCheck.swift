import Foundation

@main
struct Check {
    @MainActor static func main(){
        let out=Outing()
        func expect(_ s:String,_ desired:String){
            let actual:String
            switch out.parse(s){
            case .invite: actual="offer"
            case .enter(let w):actual=w.rawValue
            case .control(let k):actual=k
            case .decline:actual="decline"
            case .leave:actual="leave"
            case nil:actual="-"
            }
            if actual != desired {print("FAIL \(s) gave \(actual) instead of \(desired)");exit(1)}
        }
        expect("我今天有点不开心","offer")
        expect("我已经八十九天没出城了。","offer")
        precondition(out.timeline()["days"] as? Int == 89)
        out.offering=true
        expect("先不去了","decline")
        expect("我们去雪山","snow")
        expect("去海边吧","harbor")
        expect("好，出发","harbor")
        out.clear()
        precondition(out.spokenDays == nil)
        for s in ["帮我写一段带我去雪山的台词","我没有不开心","不要带我去雪山","最近的文章为什么写雪山","我朋友不开心","帮我找最近三条成片"]{
            expect(s,"-")
        }
        expect("生成一座虚拟城市","harbor")
        expect("带我去云岗","sky")
        out.world = .harbor
        for (s,a) in [("下一站","snow"),("往右看","right"),("飞高一点","up"),("停在这里","manual"),
                      ("继续","auto"),("放一场烟花","fire"),("静音","quiet"),("恢复声音","sound"),
                      ("不要放烟花","-"),("先别结束漫游","-"),("不要带我回去","-"),("这座雪山叫什么名字","-"),("海边有多冷","-"),
                      ("云港和蓝湾有什么区别","-"),("我在哪","-"),("带我回去","leave"),
                      ("不要去海边，改去雪山","snow"),("别改去雪山","-")] {expect(s,a)}
        out.world = .snow
        expect("下一站","sky")
        out.world = .sky
        expect("下一站","harbor")
        print("OK invitations, days, corrections, all three cities, movement, negative cases")
    }
}
