"""On-device wake word + turn detection. No microphone data is written to disk."""
import os
import re
import time
import json
import sys
from pathlib import Path

import numpy as np
import sherpa_onnx as sh

ROOT = Path(os.getenv("ZERO_HOME", Path.home() / "Library/Application Support/零一"))
MODELS = ROOT / "models/voice"
os.environ["SENSEVOICE_MODEL_DIR"] = str(MODELS)
os.environ["VIZOR_HOTWORDS_FILE"] = str(ROOT / "hotwords.json")
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.append(str(Path(__file__).resolve().parents[2] / "backend-plugins/jingzhao-voice"))
from pulse import DoubleClap
from sensevoice_worker import _decode_pcm_16k, _load_recognizer, _transcribe_samples, _emit

NAME = re.compile(r"^(?:(?:嗨|嘿|喂|你好|在吗|诶)[，。!！、\s]*)?(?:零一|零壹|灵一|凌一|灵衣|零衣|灵医|林一|林依|零伊|灵异|零幺|0[1一]|[零〇]1|铃一)[，。！!？?、\s]*",re.I)
FINISH = {"休息吧","不用了","先这样","好了谢谢","谢谢再见","结束对话","再见","退出对话","待机","停止聆听","没事了","就这样吧"}
BLOCK = 512


class Ear:
    def __init__(self, emit=_emit):
        self.emit = emit
        self.clap=DoubleClap()
        self.last_meter=0.
        self.rec = _load_recognizer("zh")
        self.kws = sh.KeywordSpotter(
            tokens=str(MODELS / "kws.txt"), keywords_file=str(Path(__file__).with_name("wake.txt")),
            num_threads=1, keywords_threshold=.22, keywords_score=1.45,
            **{k: str(MODELS / (k + ".onnx")) for k in ("encoder", "decoder", "joiner")})
        cfg = sh.VadModelConfig()
        cfg.sample_rate = 16000
        cfg.num_threads = 1
        cfg.silero_vad.model = str(MODELS / "silero_vad.onnx")
        cfg.silero_vad.threshold = .42
        cfg.silero_vad.min_silence_duration = .54
        cfg.silero_vad.min_speech_duration = .13
        cfg.silero_vad.max_speech_duration = 20
        self.vad = sh.VoiceActivityDetector(cfg, buffer_size_in_seconds=24)
        self.deadline = 0
        self.mode("sleep")

    def mode(self, state):
        self.state = state
        self.vad.reset()
        self.stream = self.kws.create_stream()
        self.found = False
        self.tail = np.empty(0, np.float32)
        # Keep the start of a quick follow-up. Discard only the speaker tail.
        self.guard = 2 if state == "active" else 0
        self.deadline = time.monotonic() + 14 if state == "active" else 0

    def feed(self, samples):
        data = np.concatenate((self.tail, samples))
        n = (len(data) // BLOCK) * BLOCK
        self.tail = data[n:].copy()
        for i in range(0, n, BLOCK):
            if self.guard:
                self.guard -= 1
                continue
            part = data[i:i + BLOCK]
            if self.clap.step(part[:256]) or self.clap.step(part[256:]):
                self.mode("busy")
                self.emit({"type":"clap"})
                return
            if self.state=="active" and time.monotonic()-self.last_meter>.048:
                self.last_meter=time.monotonic()
                power=np.abs(np.fft.rfft(part*np.hanning(BLOCK)))/4.0
                self.emit({"type":"bands","bands":[float(min(1,np.linalg.norm(b))) for b in np.split(power[2:130],[9,24,57])]})
            if self.state != "active":
                self.stream.accept_waveform(16000, part)
                while self.kws.is_ready(self.stream):
                    self.kws.decode_stream(self.stream)
                    if self.kws.get_result(self.stream):
                        if not self.found:
                            self.emit({"type": "heard"})
                        self.found = True
                        self.kws.reset_stream(self.stream)
            self.vad.accept_waveform(part)
            if self.state == "active":
                if self.vad.is_speech_detected():
                    self.deadline = time.monotonic() + 14
                if time.monotonic() > self.deadline:
                    self.mode("sleep")
                    self.emit({"type": "sleep"})
                    return
            if self.vad.empty():
                continue
            clip = np.array(self.vad.front.samples, dtype=np.float32)
            self.vad.pop()
            active, triggered = self.state == "active", self.found
            self.found = False
            # Secondary path only for a very short, isolated wake word.
            if not (active or triggered or (self.state=="sleep" and len(clip)<20800)):
                continue
            text = _transcribe_samples(self.rec, np.pad(clip, (1600, 3200))).strip(" ，。,.!?！？")
            match = NAME.match(text)
            if not active:
                if not match or (not triggered and match.end() != len(text)):
                    if triggered:
                        self.emit({"type":"miss"})
                    continue
                # Don't mistake a mention of an existing title for a command.
                if text[match.end():].startswith(("玩家", "扬", "年", "件事", "个", "点")):
                    self.emit({"type":"miss"})
                    continue
            if match and (not active or not text[match.end():].startswith(("玩家", "扬", "年", "点"))):
                text = text[match.end():].strip()
            if not text and not match:
                continue
            if re.sub(r"[，。！？、,!?\s]","",text) in FINISH:
                self.mode("sleep")
                self.emit({"type": "sleep", "explicit": True})
            elif not text or text in ("在吗","你好","在不在","醒醒"):
                self.mode("busy")
                self.emit({"type":"wake"})
            else:
                self.mode("busy")
                self.emit({"type":"ask", "text":text})
            return


def main():
    ear = Ear()
    _emit({"type":"ready"})
    for line in sys.stdin:
        msg = json.loads(line)
        if "pcm" in msg:
            ear.feed(_decode_pcm_16k(msg["pcm"]))
        elif msg.get("mode") in ("sleep","active","busy","talking"):
            ear.mode(msg["mode"])


if __name__ == "__main__":
    main()
