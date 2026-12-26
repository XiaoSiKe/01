"""Install pinned weights only, with whole-file verification and member allowlists."""
import json
import hashlib
import os
import shutil
import tarfile
import subprocess
import tempfile
import sys
from pathlib import Path

HOME=Path.home()/"Library/Application Support/零一"
DEST=HOME/"models"
SOURCES={
    "dialog": "mlx-community/Qwen3-4B-Instruct-2507-4bit/resolve/50d427756c6b1b2fe0c0a10f67fbda1fc8e82c1b",
    "retrieval": "Xenova/bge-small-zh-v1.5/resolve/75c43b069aac4d136ba6bc1122f995fedcfd2781",
    "voice":"csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/2365baeacb507f821a0c8120fcee3d484dba7a07"
}
SHERPA="https://github.com/k2-fsa/sherpa-onnx/releases/download/"
KWS="sherpa-onnx-kws-zipformer-zh-en-3M-2025-12-20"
MELO="vits-melo-tts-zh_en"
CHECKS=json.loads(Path(__file__).with_name("models.lock.json").read_text())

def check(path,sha):
    if not path.is_file() or path.is_symlink():return False
    with path.open("rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()==sha

def download(url,dest,sha):
    if check(dest,sha):return
    if "--verify" in sys.argv:raise RuntimeError("文件不存在或校验失败："+dest.name)
    dest.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        f=Path(tmp)/"download"
        print("下载",dest.name,flush=True)
        subprocess.run(["/usr/bin/curl","--proto","=https","--proto-redir","=https","-fL","--retry","3","--connect-timeout","18","--output",str(f),url],check=True)
        if not check(f,sha):raise RuntimeError("下载校验失败："+dest.name)
        f.replace(dest)

def unpack(folder,tag,sha,files):
    needed={key:v for key,v in files.items() if not check(DEST/key,CHECKS[key])}
    if not needed:return
    if "--verify" in sys.argv:raise RuntimeError("文件不存在或校验失败："+str(list(needed)))
    with tempfile.TemporaryDirectory(dir=DEST) as d:
        archive=Path(d)/(tag+".tar.bz2")
        download(SHERPA+folder+"/"+archive.name,archive,sha)
        with tarfile.open(archive,"r:bz2") as tf:
            for key,src in needed.items():
                entry=tf.getmember(tag+"/"+src)
                if not entry.isfile():raise ValueError("模型包成员类型异常")
                out=Path(d)/src
                with tf.extractfile(entry) as a,out.open("wb") as b:shutil.copyfileobj(a,b)
                if not check(out,CHECKS[key]):raise ValueError("模型文件校验失败")
                (DEST/key).parent.mkdir(parents=True,exist_ok=True)
                out.replace(DEST/key)

def main():
    os.umask(0o077)
    DEST.mkdir(parents=True,exist_ok=True)
    kws={"voice/kws.txt":"tokens.txt"}
    for f in ("encoder","decoder","joiner"):
        suffix="int8.onnx" if f!="decoder" else "onnx"
        kws["voice/"+f+".onnx"]=f+"-epoch-13-avg-2-chunk-8-left-64."+suffix
    tts={s:s.split("/")[1] for s in CHECKS if s.startswith("voiceout/")}
    unpack("kws-models",KWS,"68447f4fbc67e70eee3a93961f36e81e98f47aef73ce7e7ca00885c6cd3616a6",kws)
    unpack("tts-models",MELO,"826530766943389dad1512371db97997f51676922039268178105d79b5db8217",tts)
    for key,sha in CHECKS.items():
        if key in kws or key in tts:continue
        category,name=key.split("/")
        if name=="silero_vad.onnx":url=SHERPA+"asr-models/"+name
        else:
            sub="onnx/" if name=="model_quantized.onnx" else ""
            url="https://huggingface.co/"+SOURCES[category]+"/"+sub+name
        download(url,DEST/key,sha)
    print("已核对",len(CHECKS),"个本机模型文件。")
if __name__=="__main__":main()
