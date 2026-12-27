"""Builds data/text.json (surah names and Turkish translation) from the previous app's quran.json, kept in git history."""
import json, subprocess, re
old = json.loads(subprocess.check_output(["git", "show", "d9dfbe8:quran.json"]))
js = subprocess.check_output(["git", "show", "d9dfbe8:app.js"], text=True)
names = re.search(r'const names="([^"]+)"', js).group(1).split("|")
assert len(names) == 114
json.dump({"names": names, "tr": [[a["tr"] for a in s["ayahs"]] for s in old]}, open("data/text.json", "w"), ensure_ascii=False, separators=(",", ":"))
