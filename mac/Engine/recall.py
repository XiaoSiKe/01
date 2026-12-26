"""Blend contextual and literal retrieval on this device. Reuse only the active catalogue."""
import hashlib
from pathlib import Path
import re
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

class Recall:
    def __init__(self,library):
        self.lib=library
        models=library.root/"models/retrieval"
        tok=Tokenizer.from_file(str(models/"tokenizer.json"))
        tok.enable_padding()
        tok.enable_truncation(max_length=480)
        self.tokenizer=tok
        cfg=ort.SessionOptions()
        cfg.intra_op_num_threads=3
        cfg.inter_op_num_threads=1
        cfg.add_session_config_entry("session.intra_op.allow_spinning","0")
        self.net=ort.InferenceSession(str(models/"model_quantized.onnx"),cfg,providers=["CPUExecutionProvider"])
        self.sync()

    def encode(self,lines):
        seq=self.tokenizer.encode_batch(lines)
        ids=np.array([s.ids for s in seq],dtype=np.int64)
        mask=np.array([s.attention_mask for s in seq],dtype=np.int64)
        features=self.net.run(None,dict(input_ids=ids,attention_mask=mask,token_type_ids=np.zeros_like(ids)))[0][:,0,:]
        return features/np.maximum(np.linalg.norm(features,axis=1,keepdims=True),1.e-8)

    def sync(self):
        db=self.lib.db
        self.rows=[dict(r) for r in db.execute("""SELECT s.title,s.tag,s.stamp,p.path,p.body,p.heading FROM passage p JOIN source s ON s.path=p.path ORDER BY s.stamp DESC,p.rowid""")]
        db.execute("CREATE TABLE IF NOT EXISTS embeddings(key TEXT PRIMARY KEY, vec BLOB)")
        cached={key:np.frombuffer(v,dtype=np.float32) for key,v in db.execute("SELECT key,vec FROM embeddings")}
        lines=[r['title']+" "+r['heading']+" "+r['body'] for r in self.rows]
        keys=[hashlib.sha256(line.encode()).hexdigest() for line in lines]
        needed=[i for i,key in enumerate(keys) if key not in cached]
        with db:
            for key in cached.keys()-set(keys):db.execute("DELETE FROM embeddings WHERE key=?",(key,))
            for i in range(0,len(needed),8):
                batch=needed[i:i+8]
                vectors=self.encode([lines[k] for k in batch])
                for idx,vec in zip(batch,vectors):
                    cached[keys[idx]]=vec
                    db.execute("INSERT OR REPLACE INTO embeddings VALUES(?,?)",(keys[idx],vec.tobytes()))
        self.matrix=np.array([cached[k] for k in keys])

    def search(self,query,limit=5):
        if not self.rows:return []
        if re.search("最近|近期|这几天|反复|复盘",query) and re.search("文章|写的|写了|选题|我发|文案",query):
            latest={}
            for r in self.rows:
                if r['tag']=="文章":latest.setdefault(r['path'],r)
            return list(latest.values())[:min(8,limit+2)]
        terms=self.lib.search(query,9)
        ranks={(r['path'],r['body']):1/(1+n*.38) for n,r in enumerate(terms)}
        vec=self.encode(["为这个句子生成表示以用于检索相关文章："+query])[0]
        sims=self.matrix@vec
        def rank(i):
            r=self.rows[i]
            bonus=0
            if r['tag']=="个人" and re.search("我是谁|自我介绍|我叫|本名|我的经历|我做过|我的名字|介绍我",query):bonus+=.16
            if r['tag']=="社区" and re.search("口号|标语|定位|核心内容",query):bonus+=.08
            return float(sims[i])+.16*ranks.get((r['path'],r['body']),0)+bonus
        result=[]
        for i in sorted(range(len(self.rows)),key=rank,reverse=True):
            r=self.rows[i]
            if rank(i)<.38 or sum(h["path"]==r["path"] for h in result)>=2:continue
            result.append(r)
            if len(result)>=limit:break
        return result

if __name__=="__main__":
    from library01 import Library
    m=Recall(Library())
    print("Indexed",len(m.rows),"passages")
