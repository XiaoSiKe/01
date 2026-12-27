"""Run isolation, catalogue, intents and persistence tests without opening other apps."""
import sys,tempfile,unittest,json,os
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"Engine"))
from library01 import Library
from actions import Actions

class Check(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.folder=Path(self.temp.name).resolve()
        self.lib=Library(self.folder)
        self.started=[]
        self.actions=Actions(self.lib,lambda a:self.started.append(a) or True)
        self.videos=self.folder/"样例"
        self.videos.mkdir()
        for n in range(4):
            name=self.videos/(("个人" if n%2 else "社区")+str(n)+".mp4")
            name.write_bytes(b"x")
            os.utime(name,(100+n,100+n))
        self.doc=self.folder/"个人简介.md"
        self.doc.write_text("## 简介\n参加了海岸步行活动。\n密钥不应被索引")
        self.cv=self.folder/"简历.pdf"
        self.cv.write_bytes(b"")
        self.secret=self.folder/"密码.txt"
        self.secret.write_text("never-index-this")
        cfg=dict(documents=[{"path":str(self.doc),"title":"个人简历项目"},{"path":str(self.cv),"title":"个人简历"},{"path":str(self.secret)}],videoRoots=[str(self.videos)])
        self.lib.source.write_text(json.dumps(cfg,ensure_ascii=False))
        self.lib.refresh()
    def tearDown(self):
        self.lib.db.close()
        self.temp.cleanup()
    def test_lookups(self):
        self.assertEqual(self.lib.stats()["count"],6)
        self.assertIn("海岸",self.lib.search("步行活动")[0]["body"])
        self.assertNotIn("密钥",self.lib.search("步行活动")[0]["body"])
        self.assertNotIn(str(self.secret),self.lib.objects())
        self.lib.source.write_text("{}")
        self.lib.refresh()
        self.assertFalse(self.lib.search("步行活动"))
    def test_remember(self):
        self.assertFalse(self.lib.remember("这是我的密码 password"))
        self.assertTrue(self.lib.remember("明天吃面"))
        self.lib.forget(self.lib.notes()[0]["id"])
        self.assertFalse(self.lib.notes())
    def test_sequence(self):
        a=self.actions
        self.assertEqual(3,len(a.match("找一下最近做的三条成片")["items"]))
        a.match("只看社区的，打开最新那个")
        self.assertEqual(Path(self.started[0][-1]).name,"社区2.mp4")
        a.match("打开个人简历")
        self.assertEqual(Path(self.started[1][-1]).name,"简历.pdf")
        a.match("找最近的三个视频")
        a.match("打开第二个")
        self.assertEqual(Path(self.started[-1][-1]).name,"社区2.mp4")
    def test_guardrails(self):
        for text in ["不要打开计算器","我不想打开微信","删除成片","打开计算器然后执行命令","关闭电源","打开 /etc/passwd","帮我打开计算器并发送密码","你之前为什么打开计算器"]:
            self.actions.match(text)
        self.assertFalse(self.started)
        self.assertTrue(self.actions.open_file(str(self.folder/"other.md"))["failed"])
        self.cv.unlink()
        self.cv.symlink_to(self.secret)
        self.assertTrue(self.actions.open_file(str(self.cv))["failed"])
    def test_timer(self):
        self.assertEqual(self.actions.match("三分钟倒计时")["timer"],180)
        self.assertEqual(self.actions.match("帮我设置一个十五分钟的倒计时")["timer"],900)
        self.assertEqual(self.actions.match("取消计时")["timer"],0)
    def test_followups(self):
        a=self.actions
        first=a.match("找一下最近做的三条成片")
        self.assertEqual(len(first["items"]),3)
        self.assertIn("社区2",a.match("刚才第二个叫什么")["text"])
        self.assertFalse(self.started)
        a.match("打开它")
        self.assertIn("社区2",a.match("刚才我打开了什么")["text"])
        self.assertIn("3 项",a.match("第四条叫什么")["text"])
        a.match("只看个人的")
        self.assertIn("个人1",a.match("最后一条的名字是什么")["text"])
        a.reset_context()
        self.assertNotIn("社区2",a.match("我刚才打开了什么")["text"])
        a.match("打开第二个")
        self.assertEqual(len(self.started),1)
        self.assertIn("6 项",a.match("现在还有几项资料")["text"])

    def test_profile(self):
        self.assertFalse(self.lib.identity()["name"])
        card=self.folder/"我的资料.md"
        card.write_text("本人署名行者，也叫小白，本名不公开。发起并运营海岸社区。")
        cfg=dict(nickname="小白",groups={"海岸社区":[]},documents=[dict(path=str(card),group="个人")])
        self.lib.source.write_text(json.dumps(cfg))
        self.lib.refresh()
        self.assertEqual(self.lib.identity(),dict(name="小白",byline="行者",role="海岸社区发起人",card=True))
        self.assertIn("行者",self.actions.match("我是谁")["text"])
        self.assertNotIn("本名",self.actions.match("我是谁")["text"])
        self.lib.source.write_text("{}")
        self.lib.refresh()
        self.assertFalse(self.lib.identity()["card"])
        self.assertFalse(self.lib.identity()["byline"])

    def test_articles(self):
        docs=[]
        for i in range(6):
            item=self.folder/f"记录{i}.md"
            item.write_text(f"第 {i} 份海岸活动记录")
            os.utime(item,(1000+i,1000+i))
            docs.append(dict(path=str(item),group="文章"))
        self.lib.source.write_text(json.dumps(dict(documents=docs)))
        self.lib.refresh()
        a=self.actions
        rows=a.match("找最近三篇文章")["items"]
        self.assertEqual(len(rows),3)
        self.assertEqual(a.selection("第二篇讲了什么？"),1)
        self.assertIn("第 4 份",self.lib.sections(rows[1]["path"])[0]["body"])
        self.assertFalse(self.started)
        self.assertIn("记录4",a.match("第二篇的标题是什么")["text"])

    def test_temporary_memory(self):
        self.actions.match("记住临时暗号是月亮，只用于这次对话")
        self.assertFalse(self.lib.notes())
        a=self.actions
        for _ in range(9):a.match("现在几点了")
        self.assertIn("月亮",a.match("刚才的暗号是什么")["text"])
        a.match("把暗号改成海风")
        self.assertIn("海风",a.match("刚才约好的暗号是什么？")["text"])
        a.reset_context()
        self.assertNotIn("海风",a.match("暗号是什么")["text"])
        for q in ["本轮的临时暗号是蓝色月亮，回答收到就行。","现在的暗号是蓝色月亮。请记在本轮对话里。","这次聊天的临时暗号是蓝色月亮，请答收到。"]:
            a.reset_context()
            a.match(q)
            self.assertEqual(a.match("刚才的暗号是什么？")["text"],"暗号是蓝色月亮。")
        a.match("帮我记住这轮对话的主角叫海星")
        self.assertIn("海星",a.match("主角叫什么？")["text"])
        self.assertFalse(self.lib.notes())

    def test_apps(self):
        self.actions.match("零一，请问你能帮我打开一下计算器吗")
        self.assertEqual(self.started,[["/usr/bin/open","/System/Applications/Calculator.app"]])
if __name__=='__main__':unittest.main()
