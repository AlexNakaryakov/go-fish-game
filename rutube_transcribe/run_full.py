#!/usr/bin/env python3
"""Full batch transcription of SPY Fox voice lines via proxyapi Whisper.
Resumable: skips line files that already exist. Logs failures separately.
"""
import os, sys, json, time, threading, urllib.request, urllib.error, uuid
from concurrent.futures import ThreadPoolExecutor

API = "https://api.proxyapi.ru/v1/audio/transcriptions"
MODEL = os.environ.get("WHISPER_MODEL", "openai/whisper-large-v3-turbo")
BASE = os.path.dirname(os.path.abspath(__file__))
API_KEY = open(os.path.join(BASE, ".apikey")).read().strip()
VOICE = os.path.join(BASE, "voice")
OUT = os.path.join(BASE, "transcript")
WORKERS = int(os.environ.get("WORKERS", "6"))
os.makedirs(OUT, exist_ok=True)

def build_multipart(path, model, lang="ru"):
    boundary = f"----whisper{uuid.uuid4().hex}"
    fields = {"model": model, "language": lang}
    body = b""
    for k, v in fields.items():
        body += (f"--{boundary}\r\n"
                 f'Content-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n').encode()
    with open(path, "rb") as f:
        data = f.read()
    body += (f"--{boundary}\r\n"
             f'Content-Disposition: form-data; name="file"; filename="{os.path.basename(path)}"\r\n'
             f"Content-Type: audio/wav\r\n\r\n").encode()
    return body + data + f"\r\n--{boundary}--\r\n".encode(), f"multipart/form-data; boundary={boundary}"

lock = threading.Lock()
done = [0]; failed = [0]; cost = [0.0]; t_start = time.time()

def process(fn):
    line_id = fn.split("_")[1].split(".")[0]
    out_path = os.path.join(OUT, f"line_{line_id}.txt")
    body, ctype = build_multipart(os.path.join(VOICE, fn), MODEL)
    for attempt in range(4):
        req = urllib.request.Request(API, data=body, method="POST")
        req.add_header("Content-Type", ctype)
        req.add_header("Authorization", f"Bearer {API_KEY}")
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                j = json.loads(r.read().decode("utf-8", "replace"))
            text = str(j.get("text", "")).strip()
            tmp = out_path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                f.write(text + "\n")
            os.replace(tmp, out_path)
            with lock:
                done[0] += 1
                cost[0] += float(j.get("usage", {}).get("cost_rub", 0) or 0)
                if done[0] % 100 == 0:
                    el = time.time() - t_start
                    print(f"progress {done[0]} done, {failed[0]} failed, "
                          f"{el/60:.1f} min elapsed, ~{cost[0]:.2f} RUB", flush=True)
            return
        except Exception as e:
            wait = 3 * (attempt + 1)
            print(f"  {fn} attempt {attempt+1}: {e}", flush=True)
            time.sleep(wait)
    with lock:
        failed[0] += 1
        with open(os.path.join(OUT, "failures.log"), "a") as f:
            f.write(fn + "\n")

def main():
    files = sorted(f for f in os.listdir(VOICE) if f.endswith(".wav"))
    todo = [f for f in files
            if not os.path.exists(os.path.join(OUT, f"line_{f.split('_')[1].split('.')[0]}.txt"))]
    print(f"total={len(files)} todo={len(todo)} workers={WORKERS}", flush=True)
    with ThreadPoolExecutor(max_workers=WORKERS) as ex:
        list(ex.map(process, todo))
    el = time.time() - t_start
    print(f"FINISHED: done={done[0]} failed={failed[0]} time={el/60:.1f} min cost~{cost[0]:.2f} RUB", flush=True)

if __name__ == "__main__":
    main()
