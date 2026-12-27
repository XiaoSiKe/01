"""Local-only, explicit sources. Never crawl the home directory or execute indexed text."""
from __future__ import annotations
import json
import os
import re
import sqlite3
import unicodedata
from pathlib import Path

HOME = Path(os.environ.get("ZERO_HOME", Path.home() / "Library/Application Support/零一"))
TEXT = {".md", ".txt"}
MOVIES = {".mp4", ".mov", ".m4v", ".webm", ".mkv"}
SAFE = TEXT | MOVIES | {".pdf", ".png", ".jpg", ".jpeg", ".docx"}
DENY = re.compile(r"(^\.|password|token|passphrase|recovery.codes|api.key|credentials|id_\w+|private.key|秘钥|密钥|凭证|密码|证件|签名|验证码|恢复码|个人重要资料)",re.I)
PRIVATE = re.compile(r"(?i)(?:api[_ -]?key|password|access[_ -]?token|bearer |BEGIN (?:RSA |EC )?PRIVATE|密钥|令牌|账号密码|(?:sk|ghp)[_-][a-z0-9]{12})")

def norm(s):
    return re.sub(r"[^a-z0-9\u3400-\u9fff]","",unicodedata.normalize("NFKC",s).lower())

def safe_path(path):
    return path.is_absolute() and not any(DENY.search(a) for a in path.parts) and path.resolve()==path

def clean(line):
    if PRIVATE.search(line):
        return ""
    line = re.sub(r"!?\[([^\]]*)\]\([^)]*\)",r"\1",line)
    line = re.sub(r"https?://\S+|[\w.+-]+@[\w.-]+|(?<!\d)\d{7,}(?:[Xx])?", "…", line)
    line = re.sub(r"[/~]Users/[^\s，。]+","…",line)
    return line.strip(" #*>|\n").replace("**","").replace(chr(96),"").strip()

def chunks(text):
    section=""
    lines=[]
    total=0
    for line in text.splitlines():
        if line.startswith("#"):
            if lines: yield section, "\n".join(lines)
            section,lines,total=clean(line)[:80],[],0
            continue
        line=clean(line)
        if not line or not norm(line):continue
        for part in re.findall(r".{1,330}(?:[。！？]|$)|.{1,330}",line):
            if total+len(part)>430 and lines:
                yield section,"\n".join(lines)
                lines,total=[],0
            total+=len(part)
            lines.append(part)
    if lines:yield section,"\n".join(lines)

def terms(text):
    # Index Chinese character pairs, Latin words and single-character searches.
    out=[]
    for token in re.findall(r"[a-z0-9]+|[\u3400-\u9fff]+",text.lower()):
        if token.isascii() or len(token)==1:
            out.append(token)
        else:
            out.extend(token[i:i+2] for i in range(len(token)-1))
    return out

class Library:
    def __init__(self, root=HOME):
        self.root=root
        self.root.mkdir(mode=0o700,parents=True,exist_ok=True)
        self.source=root/"sources.json"
        if not self.source.exists():
            self.source.write_text(json.dumps({"nickname":"","documents":[],"links":[],"folders":{},"videoRoots":[]},ensure_ascii=False,indent=2))
        self.db=sqlite3.connect(root/"knowledge.sqlite3")
        self.db.row_factory=sqlite3.Row
        self.db.executescript("""
        PRAGMA secure_delete=ON;
        CREATE TABLE IF NOT EXISTS source(path TEXT PRIMARY KEY, title TEXT, tag TEXT, stamp INTEGER);
        CREATE VIRTUAL TABLE IF NOT EXISTS passage USING fts5(topic, words, path UNINDEXED, body UNINDEXED, heading UNINDEXED);
        CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT, created TEXT DEFAULT (datetime('now','localtime')));
        """)
        self.cfg=self.config()
        self.restrict()

    def config(self):
        cfg=json.loads(self.source.read_text())
        if not isinstance(cfg,dict):raise ValueError("资料设置应为 JSON 对象")
        return cfg

    def restrict(self):
        for name in ("knowledge.sqlite3","sources.json"):
            (self.root/name).chmod(0o600)

    def refresh(self):
        cfg=self.config()
        skipped=0
        inputs={};videos={}
        for row in cfg.get("documents",[])+cfg.get("links",[]):
            p=Path(row["path"]).expanduser()
            if p.suffix.lower() not in SAFE or not safe_path(p):
                skipped+=1
                continue
            inputs[str(p)]=(row.get("title") or p.stem,row.get("group","资料"))
        for value in cfg.get("videoRoots",[]):
            base=Path(value).expanduser()
            if not safe_path(base) or base in (Path.home(), Path("/")):
                skipped+=1
                continue
            try:
                if not base.is_dir():raise FileNotFoundError
                def denied(err):raise err
                for d,dirs,files in os.walk(base,onerror=denied):
                    dirs[:]=[s for s in dirs if not DENY.search(s) and not (Path(d)/s).is_symlink() and not s.endswith((".app",".bundle"))]
                    for name in files:
                        p=Path(d)/name
                        if p.suffix.lower() in MOVIES and safe_path(p):videos[str(p)]=(p.stem,"视频")
            except OSError:
                skipped+=1
                # Don't destroy a working catalogue on a transient permissions issue.
                for v in self.files("视频"):
                    if Path(v["path"]).is_relative_to(base): videos[v["path"]]=(v["title"],"视频")
        inputs.update(videos)
        previous={r["path"]:r for r in self.db.execute("SELECT * FROM source")}
        with self.db:
            for name in previous.keys()-inputs.keys():
                self.db.execute("DELETE FROM source WHERE path=?", (name,))
                self.db.execute("DELETE FROM passage WHERE path=?", (name,))
            for name,(title,tag) in inputs.items():
                p=Path(name)
                try:
                    st=p.stat()
                    if not p.is_file():raise FileNotFoundError
                    prev=previous.get(name)
                    if prev and (prev["stamp"],prev["title"],prev["tag"])==(st.st_mtime_ns,title,tag):continue
                    text=""
                    if p.suffix.lower() in TEXT:
                        if st.st_size>2_000_000:raise ValueError
                        text=p.read_text(encoding="utf-8-sig")
                except (OSError,ValueError):
                    skipped+=1
                    continue
                self.db.execute("INSERT OR REPLACE INTO source VALUES(?,?,?,?)",(name,title,tag,st.st_mtime_ns))
                self.db.execute("DELETE FROM passage WHERE path=?", (name,))
                for h,part in chunks(text):
                    self.db.execute("INSERT INTO passage VALUES(?,?,?,?,?)",(" ".join(terms(title+" "+h))," ".join(terms(part)),name,part,h))
        self.cfg=cfg
        return {**self.stats(),"skipped":skipped}

    def stats(self):
        rows=self.db.execute("SELECT tag,count(*) n FROM source GROUP BY tag ORDER BY n DESC").fetchall()
        groups={r["tag"]:r["n"] for r in rows}
        groups["记忆"]=self.db.execute("SELECT count(*) FROM notes").fetchone()[0]
        return {"groups":groups,"count":sum(groups.values()),"passages":self.db.execute("SELECT count(*) FROM passage").fetchone()[0]}

    def identity(self):
        """Use only the configured display name and the indexed local card."""
        def display(value,limit=24):
            if not isinstance(value,str) or not re.fullmatch(r"[一-鿿A-Za-z0-9 ·._-]{1,32}",value.strip()):
                return ""
            return clean(value)[:limit]
        nickname=display(self.cfg.get("nickname"))
        byline=display(self.cfg.get("byline"))
        role=display(self.cfg.get("role"),32)
        path=str(self.root/"我的资料.md")
        row=self.db.execute("""SELECT p.body FROM passage p JOIN source s ON p.path=s.path
                  WHERE s.tag='个人' AND p.path=? ORDER BY p.rowid LIMIT 1""",(path,)).fetchone()
        if row:
            signed=re.search(r"(?:本人)?署名[是为 ]*([一-鿿a-zA-Z0-9]{1,16})(?:[，。 、]|$)",row[0])
            if signed and not byline:byline=display(signed[1])
            # Match a configured group, never display the whole paragraph.
            for name in self.cfg.get("groups",{}):
                if not role and display(name) and "发起并运营"+name in row[0]:
                    role=display(name)+"发起人"
        return dict(name=nickname or byline,byline=byline,role=role,card=bool(row))

    def sections(self,path,limit=5):
        rows=self.db.execute("""SELECT s.title,s.tag,p.path,p.body,p.heading
                       FROM passage p JOIN source s ON p.path=s.path
                       WHERE p.path=? ORDER BY p.rowid LIMIT ?""",(path,limit))
        return [dict(row) for row in rows]

    def files(self,tag=None):
        return [dict(r) for r in self.db.execute("SELECT * FROM source WHERE ? IS NULL OR tag=? ORDER BY stamp DESC, title", (tag,tag))]

    def search(self,q,limit=5):
        text=re.sub(r"帮我|请问|我想|说说|我的|告诉我|能不能|介绍一下|什么|有没有|怎么样|怎么|可以|自己|关于|知道|一下|哪些|之前|资料库|查一下|查询|总结|最近|里面"," ",q)
        if re.search("我是谁|自我介绍|认识我|我叫|了解我|我的名字|介绍我",q):text+=" 我是谁 个人简介 本名"
        if re.search("社区|口号|标语",q):text+=" 社区定位 正式标语"
        tokens=list(dict.fromkeys(w for w in terms(text) if len(w)>1))[:45]
        if not tokens:return []
        expression=" OR ".join('"'+word+'"' for word in tokens)
        rows=self.db.execute("""SELECT s.title,s.tag,p.path,p.body,p.heading,bm25(passage,3,1) score
          FROM passage p JOIN source s ON s.path=p.path WHERE passage MATCH ? ORDER BY score LIMIT 40""",(expression,))
        hits=[]
        for row in rows:
            r=dict(row)
            # Keep relevant matches without flooding the prompt with a single source.
            if sum(h["path"]==r["path"] for h in hits)>=2:continue
            hits.append(r)
            if len(hits)>=limit:break
        return hits

    def remember(self,text):
        if not text.strip() or len(text)>400 or PRIVATE.search(text) or not clean(text):return False
        with self.db:self.db.execute("INSERT INTO notes(body) VALUES(?)",(text,))
        return True

    def notes(self):
        return [dict(n) for n in self.db.execute("SELECT id,body,created FROM notes ORDER BY id DESC")]

    def forget(self,number):
        with self.db:self.db.execute("DELETE FROM notes WHERE id=?",(int(number),))

    def objects(self):
        return {r["path"] for r in self.files()}|set(self.cfg.get("folders",{}).values())

if __name__=="__main__":
    os.umask(0o077)
    print(Library().refresh())
