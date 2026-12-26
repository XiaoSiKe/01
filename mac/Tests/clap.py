"""Reproducible acoustic fixtures. Simulated impacts are NOT a microphone test."""
import sys
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"Engine"))
from pulse import DoubleClap

def sample(offsets=(),freq=0,level=.5,seconds=.09,seed=1):
    rng=np.random.default_rng(seed)
    x=rng.normal(0,.0018,38400)
    for offset in offsets:
        start=int(offset*16000)
        t=np.arange(int(16000*seconds))/16000
        body=np.sin(t*freq*2*np.pi) if freq else rng.standard_normal(len(t))
        x[start:start+len(t)]+=np.exp(-t/(seconds*.17))*body*level
    return np.clip(x,-1,1).astype(np.float32)

def detect(x):
    state=DoubleClap()
    return sum(state.step(f) for f in np.split(x,len(x)//256))

if __name__=='__main__':
    for name,events,want in [
        ("silence",sample(),0),("single",sample([.53]),0),("double",sample([.55,.91]),1),
        ("too close",sample([.55,.63]),0),("too far",sample([.45,1.32]),0),
        ("bass",sample([.55,.95],145),0),("tonal",sample([.5,.85],2300),0),
        ("sustained",sample([.52,.98],seconds=.41),0),
        ("quiet taps",sample([.37,.8],level=.006),0),
        ("triple",sample([.3,.67,1.01]),1)]:
        found=detect(events); print(name,found); assert found==want
    outcomes=[detect(sample([.36+i*.0008,.66+i*.001],level=.12,seed=i)) for i in range(32)]
    print("jitter",sum(outcomes),"/ 32")
    assert sum(outcomes)>=30
