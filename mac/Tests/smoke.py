"""Exercise full native worker protocol with synthetic, non-personal speech offline."""
from pathlib import Path
import base64, json, os, subprocess, sys, tempfile
import numpy as np
from voice import synth
from clap import sample

class Client:
    def __init__(self,name,root):
        engine=Path(__file__).resolve().parents[1]/"Engine"
        self.child=subprocess.Popen([sys.executable,"-I","-B","-u",str(engine/name)],env={**os.environ,"ZERO_HOME":str(root)},stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
        self.recv("ready")
    def recv(self,goal):
        while True:
            line=self.child.stdout.readline()
            if not line:raise RuntimeError("worker quit")
            m=json.loads(line)
            if m["type"]==goal:return m
            if m["type"] in ("failure","failed","modelError","answer","wake","sleep","ask"):
                raise RuntimeError("unexpected event "+m["type"])
    def put(self,**payload):
        print(json.dumps(payload),file=self.child.stdin,flush=True)
    def audio(self,samples):
        self.put(pcm=base64.b64encode((np.clip(samples,-1,1)*32767).astype("<i2").tobytes()).decode())
    def close(self):
        self.child.stdin.close()
        assert self.child.wait(timeout=12)==0

def main():
    clients=[]
    real=Path(os.environ.get('ZERO_HOME',Path.home()/'Library/Application Support/零一'))
    with tempfile.TemporaryDirectory() as d:
        root=Path(d).resolve()
        (root/'models').symlink_to(real/'models',target_is_directory=True)
        try:
            ear=Client("listen.py",root);clients.append(ear)
            ear.audio(sample([.48,.80]))
            ear.recv("clap")
            ear.put(mode="sleep")
            ear.audio(synth("零一"))
            ear.recv("wake")
            print("Clap and wake passed",flush=True)
            brain=Client("assistant01.py",root);clients.append(brain)
            ear.put(mode="active")
            ear.audio(synth("现在几点了？"))
            asked=ear.recv("ask")
            brain.put(cmd="ask",text=asked["text"],voice=True,turn=4)
            now=brain.recv("answer")
            assert now.get("turn")==4 and "点" in now["text"]
            speaker=Client("speak01.py",root);clients.append(speaker)
            speaker.put(text=now["text"],id=9)
            total=0
            while True:
                audio=speaker.recv("audio")
                data=base64.b64decode(audio["wav"])
                assert data.startswith(b"RIFF") and audio["id"]==9
                total+=len(data)
                if audio["last"]:break
            assert total>10000
            print("Voice to action to PCM passed",total,flush=True)
            brain.put(cmd="ask",text="用一句话解释月亮为什么有阴晴圆缺。",voice=True,turn=5)
            reply=brain.recv('answer')
            assert reply['turn']==5 and len(reply["text"])>5 and not reply['items']
            print("Offline local model passed")
        finally:
            for client in clients:client.close()
            (root/'models').unlink()
if __name__=="__main__":main()
