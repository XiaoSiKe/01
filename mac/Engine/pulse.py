"""Detect two short, broadband attacks. No recording and no trained user profile."""
import numpy as np

class DoubleClap:
    def __init__(self):
        self.sample=0
        self.floor=.002
        self.last=None
        self.cooldown=0
        self.candidate=None
        self.low=0
        self.previous=0.

    def step(self,x):
        # At 16 kHz each 256-sample hop is 16 ms.
        self.sample+=len(x)
        rms=float(np.sqrt(np.mean(x*x)))
        peak=float(np.max(np.abs(x)))
        now=self.sample/16000
        fast=max(rms,self.previous*.62)
        self.previous=rms
        if self.last and now-self.last[0]>.74:self.last=None
        if self.candidate:
            start,highest,snr=self.candidate
            self.candidate=(start,max(highest,rms),snr)
            if now-start>.092:
                self.candidate=None
                self.last=None
                self.low=0
            elif fast<max(highest*.29,self.floor*1.75) and now-start>=.032:
                self.candidate=None
                self.low=0
                if self.last:
                    span=start-self.last[0]
                    other=self.last[1]
                    if .166<=span<=.69 and min(highest,other)/max(highest,other)>.18:
                        self.last=None
                        self.cooldown=now+1.28
                        return True
                self.last=(start,highest)
            return False
        if now>self.cooldown and self.low>=3 and rms>max(.012,self.floor*4.2) and peak>.045:
            spectrum=np.abs(np.fft.rfft(x))[1:]
            total=spectrum.sum()+1.e-6
            treble=float(spectrum[25:].sum()/total)
            flat=float(np.exp(np.mean(np.log(spectrum+1e-6)))/(spectrum.mean()+1e-6))
            # A sustained vowel, strong bass thump or steady music is not a clap.
            if treble>.46 and flat>.40 and peak/rms>1.85:
                self.candidate=(now,rms,treble)
                self.low=0
                return False
        self.low=self.low+1 if rms<max(.018,self.floor*2.4) else 0
        self.floor=.938*self.floor+.062*min(.064,rms)
        return False
