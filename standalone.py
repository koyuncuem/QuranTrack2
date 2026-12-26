"""Build the downloadable app. Weights and runtime load on first use."""
from pathlib import Path
import json
import re
import sys
def read(name):
    return Path(__file__).with_name(name).read_text()
html = read("index.html").replace('<link rel="stylesheet" href="./style.css?v=57">','<style>'+read('style.css')+'</style>').replace('<link rel="icon" href="./favicon.svg">','').replace('href="./"','href="#"')
code='\n'.join(read(name+'.js') for name in ['sequence','matcher','signal','mosque','app'])
code=re.sub(r'^import .*$', '',code,flags=re.M)
code=code.replace('export ','')
for name in ['capture.js','tilavet-worker.js']:
    source=read(name)
    if name=='tilavet-worker.js':
        source=read('enhance.js').replace('export ','')+'\n'+source.replace("const {enhance,dereverb,clarity}=await import('./enhance.js?v=57');","")
        source=source.replace("const {logMel,decodeLetters}=await import('./enhance.js?v=57');","")
        name+='?v=57'
    code=code.replace("new URL('./"+name+"',import.meta.url)",'URL.createObjectURL(new Blob(['+json.dumps(source)+"],{type:'text/javascript'}))")
code=code.replace("const response=await fetch('./quran.json'); if(!response.ok) throw Error();","").replace('await response.json()',read('quran.json'))
Path(sys.argv[1]).write_text(html.replace('<script type="module" src="./app.js?v=57"></script>','<script type="module">'+code.replace('</script','<\\/script')+'</script>'))
