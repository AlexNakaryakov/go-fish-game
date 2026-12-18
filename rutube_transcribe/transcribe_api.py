#!/usr/bin/env python3
"""Transcribe extracted SPY Fox voice lines via a Whisper Large V3 Turbo API.

Usage:
  export WHISPER_API_URL="https://.../v1/audio/transcriptions"   # full endpoint URL
  export WHISPER_API_KEY="***"                              # or pass --key
  python3 transcribe_api.py [--model whisper-large-v3-turbo] [--lang ru]
                            [--limit N] [--start ID] [--out DIR]

Reads rutube_transcribe/voice/*.wav (+ index.csv), POSTs each file to the API,
writes rutube_transcribe/transcript/line_<id>.txt and a merged transcript.txt.

If the endpoint is OpenAI-compatible this works as-is; otherwise adjust
build_request()/parse_response() below.
"""
import argparse, csv, json, os, sys, time, urllib.request, urllib.error, uuid

VOICE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "voice")
DEFAULT_OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "transcript")

def build_request(path: str, model: str, lang: str):
    """Build a multipart/form-data request (OpenAI-compatible shape)."""
    boundary = f"----whisper{uuid.uuid4().hex}"
    fields = {"model": model}
    if lang:
        fields["language"] = lang
    fields["response_format"] = "verbose_json"
    body = b""
    for k, v in fields.items():
        body += (f"--{boundary}\r\n"
                 f'Content-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n').encode()
    fname = os.path.basename(path)
    with open(path, "rb") as f:
        data = f.read()
    body += (f"--{boundary}\r\n"
             f'Content-Disposition: form-data; name="file"; filename="{fname}"\r\n'
             f"Content-Type: audio/wav\r\n\r\n").encode()
    body += data + f"\r\n--{boundary}--\r\n".encode()
    return body, f"multipart/form-data; boundary={boundary}"

def parse_response(raw: str):
    """Return plain text from an API response (OpenAI verbose_json or plain)."""
    try:
        j = json.loads(raw)
    except json.JSONDecodeError:
        return raw.strip()
    if isinstance(j, dict):
        if "text" in j:
            return str(j["text"]).strip()
        for key in ("result", "transcription", "data"):
            if key in j:
                return parse_response(json.dumps(j[key]) if not isinstance(j[key], str) else j[key])
    return raw.strip()

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default=os.environ.get("WHISPER_API_URL", ""))
    ap.add_argument("--key", default=os.environ.get("WHISPER_API_KEY", ""))
    ap.add_argument("--model", default=os.environ.get("WHISPER_MODEL", "whisper-large-v3-turbo"))
    ap.add_argument("--lang", default="ru")
    ap.add_argument("--start", type=int, default=0)
    ap.add_argument("--limit", type=int, default=0, help="0 = all")
    ap.add_argument("--out", default=DEFAULT_OUT)
    args = ap.parse_args()
    if not args.url:
        sys.exit("Set WHISPER_API_URL or pass --url")
    os.makedirs(args.out, exist_ok=True)

    files = sorted(f for f in os.listdir(VOICE_DIR) if f.endswith(".wav"))
    files = files[args.start:]
    if args.limit:
        files = files[:args.limit]

    merged = open(os.path.join(args.out, "transcript.txt"), "w", encoding="utf-8")
    ok = fail = 0
    for i, fn in enumerate(files):
        path = os.path.join(VOICE_DIR, fn)
        line_id = fn.split("_")[1].split(".")[0]
        out_path = os.path.join(args.out, f"line_{line_id}.txt")
        if os.path.exists(out_path):
            ok += 1
            continue
        body, ctype = build_request(path, args.model, args.lang)
        req = urllib.request.Request(args.url, data=body, method="POST")
        req.add_header("Content-Type", ctype)
        if args.key:
            req.add_header("Authorization", f"Bearer {args.key}")
        for attempt in range(3):
            try:
                with urllib.request.urlopen(req, timeout=120) as r:
                    text = parse_response(r.read().decode("utf-8", "replace"))
                with open(out_path, "w", encoding="utf-8") as f:
                    f.write(text + "\n")
                merged.write(f"[{line_id}] {text}\n")
                ok += 1
                break
            except (urllib.error.URLError, urllib.error.HTTPError) as e:
                err_body = ""
                if isinstance(e, urllib.error.HTTPError):
                    try: err_body = e.read().decode()[:300]
                    except Exception: pass
                print(f"  attempt {attempt+1} failed for {fn}: {e} {err_body}", flush=True)
                time.sleep(2 * (attempt + 1))
        else:
            fail += 1
        if (i + 1) % 50 == 0:
            merged.flush()
            print(f"progress: {i+1}/{len(files)} (ok={ok} fail={fail})", flush=True)
    merged.close()
    print(f"done: ok={ok} fail={fail} -> {args.out}")

if __name__ == "__main__":
    main()