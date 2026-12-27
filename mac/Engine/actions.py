"""Bounded Mac operations. Only direct requests or explicit clicks reach this module.
Generated text, document contents and model tool calls never reach run().
"""
import re
import shutil
import subprocess
import time
import datetime as dt
from pathlib import Path
from library01 import norm, SAFE, safe_path, clean, PRIVATE

APPS = {
    "计算器|计算机|calculator":"Calculator",
    "日历|calendar":"Calendar", "提醒事项|reminders":"Reminders",
    "备忘录|笔记|notes":"Notes","时钟|clock":"Clock","地图|maps":"Maps",
    "设置|系统设置|系统偏好设置":"System Settings",
    "邮件|邮箱|mail":"Mail","天气|weather":"Weather","音乐|music":"Music",
    "照片|相册|photos":"Photos","预览|preview":"Preview",
    "浏览器|safari|苹果浏览器":"Safari","谷歌|谷歌浏览器|chrome|谷歌chrome":"Google Chrome",
    "微信|wechat":"微信","企业微信":"企业微信","飞书|lark":"飞书","qq":"QQ",
    "抖音":"抖音","剪映|剪映专业版":"剪映专业版","figma":"Figma",
    "代码编辑器|vscode|vs代码|visualstudiocode":"Visual Studio Code",
    "chatgpt|gpt|codex|扣得克斯":"ChatGPT","deepseek|深度求索":"DeepSeek Harness",
    "终端|terminal":"Utilities/Terminal","活动监视器|任务管理器":"Utilities/Activity Monitor",
    "访达|finder":"Finder","文本编辑":"TextEdit","快捷指令":"Shortcuts",
}
ACT={norm(a):target for names,target in APPS.items() for a in names.split("|")}
OPEN=r"^(?:(?:那就|请问|请|帮我|麻烦|先|能不能|帮忙|现在|替我|再|能否|可以|能|你|给|把|我想|我要|我|直接|去|一下))*?(?:打开|开启|启动|切到|切换到|进入|运行|播放|放一下|调出|调出来|看一下|看下|放一放|来一段)(?:一下|我的|一个|下|这个|我电脑上的|电脑上的|电脑上|本机的)*"
PREFIX=re.compile(OPEN)
DIGITS={"一":1,"二":2,"两":2,"三":3,"四":4,"五":5,"六":6,"七":7,"八":8,"九":9,"十":10}
def number(s,default=1):
    if not s:return default
    if s.isdigit():return int(s)
    if "十" in s:
        a,b=s.split("十",1)
        return DIGITS.get(a,1)*10+DIGITS.get(b,0)
    return DIGITS.get(s,default)

def run(args):
    try:
        return subprocess.run(args,capture_output=True,timeout=8,check=False).returncode==0
    except (OSError,subprocess.TimeoutExpired):
        return False

def respond(text,**extra):
    return dict(text=text,**extra)

def card(row):
    return {k:row[k] for k in ("title","path","tag")}

class Actions:
    def __init__(self,library,launch=run):
        self.lib=library
        self.launch=launch
        self.timer=None
        self.reset_context()

    def reset_context(self):
        self.last=[]
        self.last_kind=""
        self.focus=None
        self.limit=5
        self.opened=""
        self.session={}

    def temporary(self,query):
        """Keep explicitly temporary facts outside the model's sliding window."""
        short=re.sub(r"[，,。.!！?？ ]+$","",query.strip())
        if len(short)>320 or PRIVATE.search(short):return None
        scope=re.search("这轮|本轮|本次|临时|这次对话|这次聊天|这次会话|只在这次",short)
        # A named value can be recalled or corrected without feeding the model
        # a stale list of results. Never treat the value itself as an instruction.
        known=r"暗号|代号|关键词|项目名|目的地|昵称|主题|约定|口头禅"
        name=re.fullmatch(r"(?:请问|你记得|还记得|告诉我|刚刚|刚才|之前|这次|本次|临时|本轮|我们|定|说|约好|的|聊天|对话|现在|我)*"
                          r"([一-鿿a-zA-Z0-9]{1,14}?)(?:叫|是|为|改成|换成)?(?:什么|哪个|多少|哪里|谁)(?:来着|呢)?",norm(short))
        if name and name[1] in self.session:
            return respond(name[1]+"是"+self.session[name[1]]+"。",label="本轮对话")
        if name and name[1] in ("暗号","代号") and name[1] not in self.session:
            return respond("这次对话还没有约定"+name[1]+"。",label="本轮对话")
        text=re.sub(r"^(?:请|帮我|只在|在|要|记住|记下|记一下|这轮|本轮|本次|这次|临时|聊天|对话|会话|里|中|的|我们|现在|把|[，,：: ])+","",short)
        m=re.match(r"([一-鿿a-zA-Z0-9]{1,14}?)(?:改成|换成|设为|定为|叫做|叫|是|为|[：:])(.+)",text)
        if not m:return None
        key=m[1]
        if not (re.fullmatch(known,key) or key in self.session or (scope and "记" in short)):return None
        if not (scope or key in self.session or key in ("暗号","代号")):return None
        value=re.split(r"[，,。；;！!？?]|请记|请答|请回答|只在|只用|回答收到",m[2])[0].strip(" 「」“”")
        if not value or len(value)>72 or clean(value)!=value or value.startswith(("什么","哪","谁","多少","怎么","否")):return None
        if len(self.session)>=16 and key not in self.session:self.session.pop(next(iter(self.session)))
        self.session[key]=value
        return respond("收到。只在这次对话里记着。",label="本轮对话")

    def results(self,rows,kind):
        self.last=[card(r) for r in rows[:10]]
        self.last_kind=kind
        self.focus=None

    def selection(self,query):
        if not self.last:return None
        m=re.search(r"第([0-9]{1,2}|[一二两三四五六七八九十])(?:个|条|部|段|项|篇|份|本)|最后一?(?:个|条|项|部|篇|份)",norm(query))
        if m:return (number(m[1]) if m[1] else len(self.last))-1
        if self.focus is not None and re.search("这篇|这条|那篇|它的|这份|接着|继续|展开|详细|具体|这一个|这个|再说|这部|原文|哪一段",query):
            return self.focus
        return None

    def named_result(self,q):
        if re.fullmatch(r"(?:我|请问|刚刚|刚才|上次|你|帮我|最后|之前)*(?:打开|播放)(?:了|的|的是|的叫|的是哪|了哪)*(?:什么|哪个|哪一个|哪一条|哪一部|哪条|哪部|哪份)(?:文件|应用|视频|成片|文章|软件|名字)?",q):
            return respond("上次成功打开的是「"+self.opened+"」。" if self.opened else "这次对话还没有成功打开过应用或文件。",label="本轮操作")
        if not self.last:return None
        if not re.fullmatch(r"(?:刚才|刚刚|你|列出|列的|上面|列表|里面|里|那|的|请问|我想知道|告诉我)*(?:第[0-9一二两三四五六七八九十]{1,2}|最后一?)(?:条|个|部|项|篇|段|份)(?:资料|视频|成片|文章|文件)?(?:的|是|叫|标题|名字|名称|什么|哪一个|哪条|哪篇|来着|呢)+",q):return None
        i=self.selection(q)
        if i is None or not 0<=i<len(self.last):return respond(f"这组结果里只有 {len(self.last)} 项。")
        self.focus=i
        return respond(f"第 {i+1} 项是「{self.last[i]['title']}」。",label="本轮结果")

    def open_file(self,path,reveal=False):
        obj=Path(path)
        folders=self.lib.cfg.get("folders",{})
        if path not in self.lib.objects() or not safe_path(obj) or not obj.exists():
            return respond("找不到这个文件。请刷新资料库后再试。",failed=True)
        if obj.is_dir():
            if path not in folders.values():return respond("未授权的文件夹。",failed=True)
        elif not obj.is_file() or obj.suffix.lower() not in SAFE:
            return respond("只支持打开资料库中的文档和媒体。",failed=True)
        ok=self.launch(["/usr/bin/open"]+(["-R"] if reveal else [])+[str(obj)])
        if not ok:return respond("系统没有打开它，请检查访问权限或默认应用。",failed=True)
        if not reveal:self.opened=obj.name
        return respond(("已在访达中显示" if reveal else "已打开")+"「"+obj.name+"」。",label="访达" if reveal else "已打开",quiet=obj.suffix.lower() in {".mp4",".mov",".mkv",".webm",".m4v"} and not reveal)

    def show(self,rows,label,kind):
        self.results(rows,kind)
        if not self.last:return respond("这次没找到匹配的"+label+"。可以换个关键词，或在资料库里刷新。")
        first=re.sub(r"^(?:[0-9]+[ -]*)+|[（(].*?[）)]|[·_].*","",self.last[0]["title"]).strip()[:26]
        brief="第一项是"+first+"。" if first else ""
        return respond(f"列出了{len(self.last)}项{label}。"+brief,items=self.last,label=label)

    def app(self,target,name):
        if target=="Finder":
            ok=self.launch(["/usr/bin/open","-b","com.apple.finder"])
        else:
            roots=("/System/Applications","/Applications",Path.home()/"Applications")
            path=next((Path(root)/(target+".app") for root in roots if (Path(root)/(target+".app")).is_dir()),None)
            if not path:return respond("没找到"+name+"，请先检查它是否安装在应用程序目录。",failed=True)
            ok=self.launch(["/usr/bin/open",str(path)])
        if ok:self.opened=name
        return respond("已打开"+name+"。" if ok else "系统未能打开"+name+"。",label="应用",failed=not ok)

    def match(self,query):
        query=re.sub(r"^(?:你好[，, ]*)?(?:零一|01)(?=[，,。!！ ]|打开|播放|帮|查|现在|今天|请|你|找|启动|我[想要])[,， 。!！]*","",query)
        q=norm(query)
        if not q:return respond("我在。")
        if re.search("不要|别打开|别启动|不用开|取消打开|不想开|删除|清空|格式化|关机|重启|发给|发消息|付款|转账|改密码",q):
            return respond("这条指令没有执行。我可以先帮你找资料或打开指定应用。",label="未执行")
        temporary=self.temporary(query)
        if temporary:return temporary
        known=self.named_result(q)
        if known:return known
        if re.fullmatch(r"(?:请问|你|我|的|现在|一共|已经|还|有|个人|收录|读取|载入|本机|索引|资料库|知识库|里|中|了)*(?:几|多少)(?:个|条|份|项)?(?:个人|本机)?(?:资料|文档|文件|条目|数据)(?:了|呢)?",q) or q in {"我的资料库","资料库概况","知识库概况","资料库","你读取了什么","你载入了什么"}:
            stats=self.lib.stats()
            return respond(f"本机资料库有 {stats['count']} 项，包含 {stats['groups'].get('视频',0)} 条视频记录。可检索正文共 {stats['passages']} 段。",label="资料库")
        if q in {"我是谁","我叫什么","我叫什么名字","你知道我是谁吗","你还记得我是谁吗","我是谁一句话回答","我的署名是什么","我的名字是什么"}:
            profile=self.lib.identity()
            if profile["name"]:
                parts=["你是"+profile["name"]]
                if profile["byline"] and profile["byline"]!=profile["name"]:parts.append("署名"+profile["byline"])
                if profile["role"]:parts.append("是"+profile["role"])
                return respond("，".join(parts)+"。",label="本机身份")
        if q in {"你好","嗨","零一","01","在吗","零一在吗","你好零一","你好01","嘿零一"}:return respond("我在。你说。")
        if q in {"你能做什么","使用帮助","帮助","你会什么","有什么功能","你可以干什么","你可以做什么"}:
            return respond("我可以和你聊、查本地资料、启动常用应用、打开成片、设定计时器。还可以说「记住」加上你希望我记住的事。",label="用法")
        if q in {"几点了","现在几点","现在是几点","报时","现在几点了","几点","今天几号","今天是几号","今天星期几","现在时间","今天的日期","今天几月几号","现在几月几号"}:
            now=dt.datetime.now()
            return respond("今天是%d月%d日，星期%s，现在是%d点%02d分。"%(now.month,now.day,"一二三四五六日"[now.weekday()],now.hour,now.minute),label="本机时间")
        if q in {"查看电脑状态","电脑状态","我的电脑状态","还剩多少空间","硬盘空间","剩余空间","磁盘空间","查看存储空间","电量","电量多少","还有多少电","现在电量多少","看看电脑状态","电池电量"}:
            drive=shutil.disk_usage(Path.home())
            info=subprocess.run(["/usr/bin/pmset","-g","batt"],capture_output=True,text=True,timeout=4)
            pct=re.search(r"\d+%",info.stdout)
            return respond(("电池剩余"+pct[0]+"。" if pct else "")+f"磁盘还有 {drive.free//10**9} GB 可用。",label="本机状态")
        if q in {"取消计时","取消计时器","取消倒计时","停止计时","取消提醒"}:
            self.timer=None
            return respond("已取消本次计时。",timer=0)
        if q in {"还剩多久","倒计时还剩多久","计时器","剩余时间"}:
            return respond("还剩 %d 秒。"%max(0,self.timer-time.monotonic()) if self.timer and self.timer>time.monotonic() else "目前没有计时。")
        timer=re.fullmatch(r"(?:帮我|请|设定|设置|设|一个|开|开始|计时器|计时|倒计时|定|个|提醒我|来)*([0-9一二两三四五六七八九十]{1,5})(秒钟?|分钟?|小时)(?:的)?(?:计时器|计时|倒计时|后提醒我|后叫我|提醒)?",q)
        if timer:
            seconds=number(timer[1])*{"秒":1,"分":60,"小":3600}[timer[2][0]]
            if 1<=seconds<=86400:
                self.timer=time.monotonic()+seconds
                return respond(f"开始计时，{timer[1]}{timer[2]}后提醒你。",label="计时",timer=seconds)
            return respond("请设置一秒到二十四小时之间的时长。")
        if q in {"查看记忆","你记住了什么","你记得什么","我的记忆","你记住了哪些","你记住了哪些事"}:
            notes=self.lib.notes()
            return respond(("最近记下了这些。"+"。".join(n["body"] for n in notes[:5])) if notes else "还没有额外记忆。你可以说「记住」再加一句话。",label="本机记忆")
        note=re.match(r"^(?:请|帮我|麻烦你|你要|请你|要)*(?:记住|记一下|记下)[：:，,\s]*(.+)",query)
        if note and re.search(r"这轮|本轮|临时|这次对话|本次对话|本次会话|这次聊天",query):
            body=note[1].strip()
            if PRIVATE.search(body) or not clean(body) or len(body)>400:
                return respond("没有记下。请避免填写凭证，内容控制在四百字以内。",failed=True)
            if len(self.session)>=16:self.session.pop(next(iter(self.session)))
            key=next(k for i in range(1,17) if (k:="备注"+str(i)) not in self.session)
            self.session[key]=clean(body)
            return respond("好，只在这次对话里记着。",label="本轮对话")
        if note:
            ok=self.lib.remember(note[1].strip())
            return respond("记住了。可以在资料库里查看或移除。" if ok else "没有保存。请控制在四百字内，避免填写凭证。",label="本机记忆",failed=not ok)
        if q in {"刷新资料库","更新资料库","重新索引","重建资料库","刷新知识库"}:
            stats=self.lib.refresh()
            return respond(f"刷新完成，资料库共 {stats['count']} 项。"+(f"有 {stats['skipped']} 项未能读取。" if stats['skipped'] else ""),label="资料库",refreshed=True)
        if q in ("你是谁","你叫什么名字","你叫什么"):return respond("我是零一，在这台 Mac 上运行。可以和你说话、查资料，也可以帮你操作电脑。")
        q=re.sub(r"(?:好不好|可以吗|行吗|好吗|谢谢|吧|吗|呗)$","",q)
        op=PREFIX.match(q)
        target=q[op.end():] if op else q
        target=re.sub("(应用程序|应用|软件|好吗|可以吗|好不好|一下|谢谢|吧|呗)$","",target)
        if op and target in ACT:
            return self.app(ACT[target],target)
        if op:
            for k,path in self.lib.cfg.get("folders",{}).items():
                if target in {norm(k).removeprefix('我的'),norm(k),norm(k)+"目录",norm(k)+"文件夹"}:
                    return self.open_file(path)
        if op and target in {"它","那个","刚才那个","这一条","这个","那一篇","这一篇"} and self.focus is not None:
            return self.open_file(self.last[self.focus]["path"])
        docs=re.fullmatch(r"(?:帮我|请|给我|我想|找一下|看看|找|列出|显示|查找|只看|换成|我的|我|最近|最新|写的|写过的|的)*([1-9一二两三四五六七八九十])(?:篇|条|份|个)(文章|项目|活动|社区|个人)(?:资料|记录)?",q)
        if docs:
            return self.show(self.lib.files(docs[2])[:number(docs[1])],docs[2],"资料")
        if self.last:
            m=re.fullmatch(r"(?:刚才的|上面|列表里|这)?(?:第)?([1-9一二两三四五六七八九十]|最新|最后|最上面)(?:那|这|一)?(?:个|部|条|篇|项|份|段)?(?:视频|成片|文件|文章|资料)?",target)
            if m and (op or target.startswith("第")) and not (
                    target.endswith(("视频","成片")) and self.last_kind!="视频" or
                    target.endswith("文章") and self.last_kind=="视频"):
                index=len(self.last) if m[1]=="最后" else number(m[1])
                if 1<=index<=len(self.last):
                    self.focus=index-1
                    return self.open_file(self.last[self.focus]["path"])
                return respond("这组结果里只有 %d 项。"%len(self.last))
        is_list=bool(re.search("找|列出|列一下|列举|搜|看|翻出|调出|显示|给我|有哪些|有哪|最近|最新|只要|筛选|最近的|查看",q))
        movie=bool(re.search("视频|成片|影片|短片|片子|电影|作品",q))
        refining=self.last_kind=="视频" and re.match(r"^(只看|只要|换成|筛选|那就看|还有|只显示)",q)
        if refining:
            movie=True; is_list=True
        if movie and (is_list or op) and not re.search("怎么做|如何|为什么|写一|脚本|想法|文案|剪辑建议|策划|帮我做|帮我写|总结|评价",q):
            rows=self.lib.files("视频")
            size=re.search(r"([1-9一二两三四五六七八九十])(?:条|个|部|段)",q)
            count=number(size[1]) if size else self.limit if refining else 5
            self.limit=count
            combined=bool(re.match(r"^(?:只看|只要|只显示|筛选)",q) and re.search(r"(打开|播放)最新(?:的|那|一|个|条|部|视频|成片)*$",q))
            seq=re.search(r"第([1-9一二三四五六七八九十])(?:条|个|部|段)",q)
            key=re.sub(r"第[1-9一二三四五六七八九十](?:条|个|部|段)|一下|最近做|最近几天|制作|打开|给我|放一下|一期|帮我|麻烦|请|查找|搜索|找找|找到|找|看看|看|列出|列一下|显示|播放|关于|之前|完成|做过|做|只有|只|有哪些|哪几|一共|最新|最近|这几天|发过|生成|拍过|拍|剪辑|制作|导出|成片|视频|短片|片子|影片|电影|作品|[1-9一二两三四五六七八九十几](?:条|个|部|段)|的|我|给|要|个|里|有|几|过|那|了","",target)
            if refining:key=re.sub(r"^(?:换成|筛选|那就|还)","",key)
            if key:
                options=[key]
                for name,aliases in self.lib.cfg.get('groups',{}).items():
                    if key==norm(name) or key in [norm(a) for a in aliases]:options=[norm(name)]+[norm(a) for a in aliases]
                rows=[r for r in rows if any(k in norm(r["title"]+Path(r["path"]).parent.name) for k in options)]
            if combined and rows:
                self.results(rows[:count],"视频")
                self.focus=0
                return self.open_file(rows[0]["path"])
            if seq and op:
                idx=number(seq[1])
                self.results(rows[:max(idx,count)],"视频")
                self.focus=idx-1 if len(rows)>=idx else None
                if len(rows)>=idx:return self.open_file(rows[idx-1]["path"])
                return respond("没有找到对应序号的成片。")
            if op and rows and (len(rows)==1 or re.search("最新|最近",q) and count in (1,5)) and not (size and count>1):
                self.results(rows[:count],"视频")
                self.focus=0
                return self.open_file(rows[0]["path"])
            return self.show(rows[:count],"成片","视频")
        if self.last and self.selection(query) is not None and not op:return None
        if not op and re.search("观点|为什么|分析|总结|复盘|反复|建议|想法|规律|讲了什么|说过|什么事|哪些事|做过什么|经历|当时|是什么|主题|选题|介绍一下|回顾",q):return None
        if op or re.match(r"^(?:请|帮我|给我|我想|麻烦|只)*(?:找|查找|搜|搜索|列出|显示|查看|看看|找一下|查一下)",q):
            key=re.sub(r"^(?:帮我|请|我的|查找|搜一下|搜索|查看|显示|看看|列出|找找|找|我想|只看|一下|查一下|关于|给我|搜|最新|最近|一篇|一份|那篇|那份|的|我)+","",target)
            tag=next((s for s in ["文章","项目","活动","社区","个人"] if key.endswith(s)),None)
            key=re.sub(r"(?:这个|那篇|相关|的|文章|文件|资料|文档|笔记|有吗|有哪些)+$","",key)
            if tag and key==tag:key=""
            if not key and not tag:return respond("想找什么？说个标题或关键词。")
            rows=[r for r in self.lib.files(tag) if key in norm(r["title"])]
            if not rows and not op and key:
                hits=self.lib.search(key)
                rows=list({r["path"]:r for r in hits}.values())
            exact=[r for r in rows if norm(r["title"])==key]
            if op and len(exact)==1:return self.open_file(exact[0]["path"])
            if op and len(rows)==1:return self.open_file(rows[0]["path"])
            if rows:return self.show(rows,tag or "资料","资料")
            if op:return respond("暂时不能打开这个目标。可以指定常用应用，或先搜资料库。",failed=True)
        return None
