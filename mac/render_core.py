"""Compile the upstream MIT glass renderer into the 01 desktop variant.
Only the embedded renderer is consumed, without the Hermes host or bundled typefaces.
"""
from pathlib import Path
import base64, gzip, re, sys

base = Path(__file__).resolve().parents[1]
plugin = (base/"desktop-plugins/vizor-neural/plugin.js").read_text()
body = re.search(r'const SILK_B64 = "([^"]+)"',plugin)
if not body:raise ValueError("Unsupported upstream core")
core = gzip.decompress(base64.b64decode(body[1])).decode()
core = re.sub(r"^@font-face.*$","",core,flags=re.M)
core = core.split("/* ───────────── standalone demo:")[0]
if "function fillPoints()" not in core:raise ValueError("Unexpected WebGL version")
def patch(src,dest):
    global core
    if src not in core:raise ValueError(src)
    core=core.replace(src,dest)

patch("<title>VIZOR Glass Core</title>","""<title>01 · 光环</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">""")
patch("</head>","""<style>
#hud,#xtags,#micro,#fx{display:none!important}
canvas#stage{position:absolute;inset:0}
</style></head>""")
patch("const EMBED = location.href === 'about:srcdoc' || /[?&]embed"+chr(92)+"b/.test(location.search);","const EMBED = true;")
patch("if (EMBED) setGrade('paper')","if (EMBED) setGrade('obsidian')")
patch("if (!EMBED) document.getElementById('nogl').classList.add('show');","parent.postMessage({type:'noGL'},'*');")
patch("const t = e.data; if (t && t.type === 'vizor-silk')", "if(e.source!==parent)return; const t = e.data; if (t && t.type === 'vizor-silk')")
patch("hudEnabled = true","hudEnabled = false")
patch("M.rz(.2), M.rx(pitch)", "M.rz(-.255), M.rx(pitch)")
patch("R: 1.55, wob: .035, lob: 2, yA: .07, yF: 2, ph: 0, w: .43, tw: 1, cz: 0, tc: 0, th0: .35, rk: 1",
      "R: 1.52, wob: .022, lob: 2, yA: .105, yF: 2, ph: 0, w: .355, tw: 1, cz: .39, tc: 0, th0: .62, rk: 1.32")
patch("pitch: .52 }","pitch: 1.02 }")
patch("pitch: .4 }","pitch: .62 }")
patch("pitch: .8 }","pitch: 1.23 }")
patch("pitchT = .5","pitchT = 1.02")
patch("let yaw = 0.4","let yaw = -.58")
patch("DEEP.k = Math.min(1, Math.max(0, (buildAge - .2) / 1.2));","DEEP.k = 0;")
patch("WALLS.k = reduceMotion ? 0 : 1;","WALLS.k = 0;")
patch("stepDeep(dt, W, H, pr, cxp, cyp, Rpx);","rainCount = 0;")
patch("drawQuad(BACK);","/* 01 has no projection plane. */")
patch("shards(1, false);","")
patch("shards(es, true);","")
patch("SHE0, SHN * 3 + CRK * CRKS","SHE0 + SHN * 3, CRK * CRKS")
patch("0, SEGN); points(es, true);","0, SHE0); points(es, true);")
patch("if (!reduceMotion) {\n      if (HOLO.y","if (false) {\n      if (HOLO.y")
patch("if ((DEEP.nextWord -= dt) <= 0)","if (false)")
patch("reading ? 1 / 31 : 1 / 61","reduceMotion ? 1/14 : (state === 'idle' && !over ? 1/26 : 1/54)")
patch("let camZ = 7.5, camT = 7.5","let camZ = 7.35, camT = 7.35")
patch("function resize() {","let bounds=null; function resize() {")
patch("W = Math.max(1, innerWidth); H = Math.max(1, innerHeight);","""W = bounds?bounds[0]:Math.max(1,innerWidth); H=bounds?bounds[1]:Math.max(1,innerHeight);
  cv.style.width=W+'px';cv.style.height=H+'px';""")
patch("if (portrait()) camT = Math.max(camT, 9);","camT=Math.max(7.35,7.3*H/W);")
patch("if (t.grade) setGrade(t.grade);","""if(t.size && t.size.every(n=>Number.isFinite(n)&&n>0&&n<=10000)){bounds=t.size;resize()}
  if (t.grade) setGrade(t.grade);""")
# Re-map luminance in the HDR compositor, after procedural highlights and before
# the master fade. Cool violet selectively, while retaining white speculars.
patch("gl_FragColor = o*uMaster*uFlick;", """float energy = max(o.r, max(o.g,o.b));
  float silver = min(o.b,min(o.r,o.g));
  float side = smoothstep(.28,.82,vUv.x*.75+vUv.y*.25+.08*sin(uTime*.59));
  float angle = atan(vUv.y-.5,vUv.x-.5);
  float arc = pow(max(0.,cos(angle+uTime*.41)),6.);
  vec3 low = mix(vec3(.105,.34,1.),vec3(.37,.215,1.),side*.83);
  vec3 mid = mix(vec3(.34,.71,1.),vec3(.59,.48,1.),side*.72);
  vec3 c = mix(low,mid,smoothstep(.03,.6,energy));
  c = mix(c,vec3(.89,.96,1.),smoothstep(.56,1.,energy)*.92+arc*.065);
  vec3 cold = c*energy*1.56 + vec3(.54,.68,.95)*silver*.34;
  gl_FragColor = vec4(cold, max(o.a,energy))*uMaster*uFlick;""")
core+="""resize(); setTimeout(rebuild,80); wake(); parent.postMessage({type:'glReady'},'*');
})();
</script></body></html>"""
dest=Path(sys.argv[1])
dest.write_text("<!--\n"+(base/"LICENSE").read_text()+"\n-->\n"+core)
