"""Replay speech generated on-device. No microphone or volume change."""
from pathlib import Path
import sys, tempfile, subprocess
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "Engine"))
from listen import Ear

def synth(text):
    with tempfile.TemporaryDirectory() as d:
        audio = Path(d)/"input.aiff"
        out = Path(d)/"input.wav"
        subprocess.run(["/usr/bin/say", "-v", "Tingting","-o",str(audio),text], check=True)
        subprocess.run(["/usr/bin/afconvert","-d","LEI16@16000","-c","1","-f","WAVE",str(audio),str(out)],check=True)
        import wave
        with wave.open(str(out)) as f:
            samples = np.frombuffer(f.readframes(f.getnframes()), dtype="<i2").astype(np.float32)/32768.
        return np.pad(samples,(8400,22400))

def run():
    events=[]
    ear=Ear(events.append)
    for text,mode,want in [
        ("零一","sleep","wake"), ("零一，打开计算器。","sleep","ask"),
        ("你好零一，今天几号？","sleep","ask"), ("帮我找最近三条视频。","active","ask"),
        ("另一件事明天再说。","sleep","none"), ("请打开计算器。","sleep","none"),
        ("零一，现在几点了？","sleep","ask"),("结束对话。","active","sleep")]:
        ear.mode(mode)
        events.clear()
        x=synth(text)
        for i in range(0,len(x),320):
            ear.feed(x[i:i+320])
        actual = next((e["type"] for e in events if e["type"] not in ("heard","miss","bands")),"none")
        print(text,events,flush=True)
        assert actual==want,(text,actual,want)
        if "计算器" in text and want=="ask":
            assert "打开计算器" in events[-1]["text"]

if __name__=="__main__":run()
