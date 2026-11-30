#!/usr/bin/env python3
"""OpenAI 兼容的本地 TTS 服务（edge-tts 后端）

POST /v1/audio/speech   {model, input, voice, speed} -> audio/mpeg
GET  /v1/models         -> 可用音色列表（供 libTV「测试连接」拉取）
GET  /health            -> 健康检查

启动：./.venv/bin/python server.py   （默认 127.0.0.1:19720）
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import edge_tts

HOST = os.environ.get("TTS_HOST", "127.0.0.1")
PORT = int(os.environ.get("TTS_PORT", "19720"))

# 中文（大陆）常用音色；app 里的中文标签映射到这里
VOICE_MAP = {
    # libTV 的四个人声标签
    "磁性电影旁白": "zh-CN-YunjianNeural",   # 云健：沉稳、纪录片旁白感
    "温柔少女音": "zh-CN-XiaoxiaoNeural",     # 晓晓：自然女声
    "紧张悬疑男声": "zh-CN-YunxiNeural",      # 云希：年青男声
    "古风戏腔": "zh-CN-XiaoyiNeural",         # 晓伊：清亮女声
    # 常见英文别名
    "onyx": "zh-CN-YunjianNeural",
    "nova": "zh-CN-XiaoxiaoNeural",
    "echo": "zh-CN-YunxiNeural",
    "shimmer": "zh-CN-XiaoyiNeural",
    "alloy": "zh-CN-YunxiNeural",
    "tts-1": "zh-CN-YunjianNeural",
    "tts-1-hd": "zh-CN-YunjianNeural",
}
DEFAULT_VOICE = "zh-CN-YunjianNeural"

# 单次请求的推荐音色（也给 /v1/models 用）
CATALOG = [
    "zh-CN-YunjianNeural",
    "zh-CN-XiaoxiaoNeural",
    "zh-CN-YunxiNeural",
    "zh-CN-XiaoyiNeural",
    "zh-CN-YunyangNeural",
    "zh-CN-YunxiaNeural",
    "zh-CN-liaoning-XiaobeiNeural",
    "zh-CN-shaanxi-XiaoniNeural",
]
LABEL_TO_EDGE = {k: v for k, v in VOICE_MAP.items()}

MAX_CHUNK = 480


def resolve_voice(raw: str | None) -> str:
    if not raw:
        return DEFAULT_VOICE
    raw = raw.strip()
    if raw in VOICE_MAP:
        return VOICE_MAP[raw]
    # 已经是 edge 音色名（xx-XX-xxxNeural）就直接用
    if re.match(r"^[a-z]{2}-[A-Z]{2}-.+Neural$", raw):
        return raw
    return DEFAULT_VOICE


def split_text(text: str) -> list[str]:
    """按中英文句读切块，避免单次合成被截断或超时。"""
    text = re.sub(r"\s+", " ", (text or "").strip())
    if not text:
        return []
    parts = re.split(r"(?<=[。！？；!?;\n])", text)
    chunks, buf = [], ""
    for p in parts:
        p = p.strip()
        if not p:
            continue
        if len(buf) + len(p) <= MAX_CHUNK:
            buf += p
        else:
            if buf:
                chunks.append(buf)
            while len(p) > MAX_CHUNK:  # 单句过长时硬切
                chunks.append(p[:MAX_CHUNK])
                p = p[MAX_CHUNK:]
            buf = p
    if buf:
        chunks.append(buf)
    return chunks


async def synth(text: str, voice: str, rate: str) -> bytes:
    """逐段合成后按 mp3 帧顺序拼接（edge-tts 输出为裸 mp3 帧，浏览器可顺序播放）。"""
    out = bytearray()
    for chunk in split_text(text):
        communicate = edge_tts.Communicate(chunk, voice, rate=rate)
        async for piece in communicate.stream():
            if piece["type"] == "audio":
                out += piece["data"]
    return bytes(out)


def rate_from_speed(speed: float) -> str:
    pct = int(round((speed - 1.0) * 100))
    pct = max(-50, min(100, pct))
    return f"{pct:+d}%"


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):  # 精简日志
        sys.stderr.write("[tts] " + fmt % args + "\n")

    def _send(self, code: int, body: bytes, ctype: str):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        try:
            self.wfile.write(body)
        except BrokenPipeError:
            pass

    def _json(self, code: int, obj: dict):
        self._send(code, json.dumps(obj, ensure_ascii=False).encode(), "application/json")

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "authorization,content-type")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        if self.path.startswith("/health"):
            return self._json(200, {"ok": True, "engine": "edge-tts", "defaultVoice": DEFAULT_VOICE})
        if self.path.startswith("/v1/models"):
            return self._json(
                200,
                {
                    "object": "list",
                    "data": [{"id": v, "object": "model", "owned_by": "edge-tts"} for v in CATALOG],
                    # 额外给出中文标签→音色映射，方便前端展示
                    "labels": LABEL_TO_EDGE,
                },
            )
        return self._json(404, {"error": {"message": "not found"}})

    def do_POST(self):
        if not self.path.startswith("/v1/audio/speech"):
            return self._json(404, {"error": {"message": "not found"}})
        try:
            n = int(self.headers.get("Content-Length") or 0)
            payload = json.loads(self.rfile.read(n) or b"{}")
        except Exception as e:
            return self._json(400, {"error": {"message": f"bad json: {e}"}})

        text = str(payload.get("input") or payload.get("text") or "")
        if not text.strip():
            return self._json(400, {"error": {"message": "input is empty"}})

        voice = resolve_voice(payload.get("voice"))
        try:
            speed = float(payload.get("speed") or 1.0)
        except Exception:
            speed = 1.0
        rate = rate_from_speed(speed)

        try:
            audio = asyncio.run(synth(text, voice, rate))
        except Exception as e:
            return self._json(502, {"error": {"message": f"edge-tts failed: {type(e).__name__}: {e}"}})

        if not audio:
            return self._json(502, {"error": {"message": "empty audio"}})
        self._send(200, audio, "audio/mpeg")


def main():
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    srv.daemon_threads = True
    print(f"edge-tts server on http://{HOST}:{PORT}  (POST /v1/audio/speech)", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
