"""Optional local neural speech. Small chunks streamed as WAV in memory."""
import base64
import io
import json
import os
import re
import sys
import wave
import threading
import queue
from pathlib import Path
import numpy as np
import sherpa_onnx as sh

class Voice:
    def __init__(self,directory):
        model=sh.OfflineTtsVitsModelConfig(
            model=str(directory/"model.onnx"),tokens=str(directory/"tokens.txt"),
            lexicon=str(directory/"lexicon.txt"),noise_scale=.52,noise_scale_w=.56)
        rules=",".join(str(directory/(f+".fst")) for f in ("phone","date","number","new_heteronym"))
        cfg=sh.OfflineTtsConfig(model=sh.OfflineTtsModelConfig(vits=model,num_threads=3),rule_fsts=rules)
        if not cfg.validate():raise RuntimeError("missing TTS files")
        self.engine=sh.OfflineTts(cfg)
        self.greeting=self.render("我在。")

    def render(self,text):
        if text=="我在。" and getattr(self,"greeting",None):return self.greeting
        audio=self.engine.generate(text,speed=1.04 if len(text)<12 else 1.10)
        data=np.asarray(audio.samples,dtype=np.float32)
        if len(data)<400:raise ValueError("no voice")
        out=io.BytesIO()
        with wave.open(out,"wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(audio.sample_rate)
            wav.writeframes((np.clip(data,-1,1)*31500).astype("<i2").tobytes())
        return out.getvalue()

def parts(raw):
    s=re.sub(r"https?://\S+|[/~]Users/\S+|[*#_~>\[\]{}]"," ",raw[:410])
    s=re.sub(r"(?<![0-9])01(?![0-9])","零一",s)
    s=re.sub(r"(\d+)点0(\d)分",r"\1点零\2分",s)
    s=re.sub(r"(?i)零一player","零一玩家",s)
    s=s.replace("Qwen3","通义千问三").replace("Mac","电脑").replace("GB","吉字节")
    s=re.sub(r"\s+"," ",s).strip()
    return [chunk.strip() for chunk in re.findall(r".{1,56}?[。！？；!?]|.{1,56}(?:[，,、]|$)|.{1,56}",s)
            if any(c.isalnum() for c in chunk)]

def main():
    def write(**msg):print(json.dumps(msg),flush=True)
    tts=Voice(Path(os.environ["ZERO_HOME"])/"models/voiceout")
    write(type="ready")
    jobs=queue.Queue()
    cancelled=-1
    def read():
        nonlocal cancelled
        for line in sys.stdin:
            msg=json.loads(line)
            if "cancel" in msg:
                cancelled=max(cancelled,msg["cancel"])
            else:
                jobs.put(msg)
        jobs.put(None)
    threading.Thread(target=read,daemon=True).start()
    while (msg:=jobs.get()) is not None:
        try:
            snippets=parts(msg["text"])
            if not snippets:raise ValueError
            for idx,s in enumerate(snippets):
                if msg["id"]<=cancelled:break
                wav=tts.render(s)
                if msg["id"]<=cancelled:break
                write(type="audio",id=msg["id"],last=idx==len(snippets)-1,wav=base64.b64encode(wav).decode())
        except (RuntimeError,ValueError):
            write(type="failed",id=msg["id"])
if __name__=="__main__":main()
