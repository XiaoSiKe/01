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
    def test_apps(self):
        self.actions.match("零一，请问你能帮我打开一下计算器吗")
        self.assertEqual(self.started,[["/usr/bin/open","/System/Applications/Calculator.app"]])
if __name__=='__main__':unittest.main()
