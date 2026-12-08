#!/usr/bin/env python3
"""AI Gate API Host.

Small authenticated HTTP API that manages 9Router models from another machine.

It is intentionally bound to 127.0.0.1 and meant to be exposed with
``devtunnel host`` by the AI Gate app. Every request except ``GET /health``
must carry ``Authorization: Bearer <token>`` (or ``X-API-Key: <token>``).

Endpoints:
  GET    /health
  GET    /
  POST   /v1/providers/models
  DELETE /v1/providers/models
  POST   /v1/combos/models
  DELETE /v1/combos/models
  GET    /v1/combos/models?combo=<name>

9Router is called through its local dashboard API using a short-lived JWT
minted from ~/.9router/jwt-secret, so no API key is copied around.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DEFAULT_ROUTER_URL = "http://127.0.0.1:20128"
DEFAULT_JWT_SECRET = "~/.9router/jwt-secret"
COMBO_NAME_RE = re.compile(r"^[a-zA-Z0-9_.\-]+$")
MAX_BODY_BYTES = 1024 * 1024


def expand(path):
    return os.path.abspath(os.path.expanduser(path))


def read_text(path):
    with open(path, "r", encoding="utf-8") as handle:
        return handle.read()


def base64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=")


class RouterError(Exception):
    def __init__(self, message, status=502):
        super().__init__(message)
        self.status = status


class RouterClient:
    """Minimal 9Router dashboard client (JWT cookie auth)."""

    def __init__(self, router_url, jwt_secret_path):
        self.router_url = router_url.rstrip("/")
        self.jwt_secret_path = expand(jwt_secret_path)
        self._token = None
        self._token_exp = 0

    def _auth_token(self):
        now = int(time.time())
        if self._token and now < self._token_exp - 60:
            return self._token
        try:
            secret = read_text(self.jwt_secret_path).strip()
        except OSError as exc:
            raise RouterError("Cannot read 9Router jwt-secret: %s" % exc)
        if not secret:
            raise RouterError("9Router jwt-secret is empty")

        header = base64url(json.dumps({"alg": "HS256"}, separators=(",", ":")).encode())
        payload = base64url(
            json.dumps(
                {"authenticated": True, "iat": now, "exp": now + 3600},
                separators=(",", ":"),
            ).encode()
        )
        signing_input = header + b"." + payload
        signature = hmac.new(secret.encode(), signing_input, hashlib.sha256).digest()
        self._token = (signing_input + b"." + base64url(signature)).decode()
        self._token_exp = now + 3600
        return self._token

    def request(self, method, path, body=None):
        data = None
        headers = {"Accept": "application/json"}
        if body is not None:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        headers["Cookie"] = "auth_token=" + self._auth_token()

        request = urllib.request.Request(
            self.router_url + path, data=data, headers=headers, method=method
        )
        try:
            with urllib.request.urlopen(request, timeout=15) as response:
                raw = response.read().decode("utf-8", "replace")
                if not raw.strip():
                    return {}
                return json.loads(raw)
        except urllib.error.HTTPError as exc:
            raw = exc.read().decode("utf-8", "replace")
            try:
                message = json.loads(raw).get("error") or raw
            except Exception:
                message = raw or str(exc)
            raise RouterError("9Router %s %s failed: %s" % (method, path, message), exc.code)
        except urllib.error.URLError as exc:
            raise RouterError("Cannot reach 9Router at %s: %s" % (self.router_url, exc.reason))
        except ValueError as exc:
            raise RouterError("9Router returned invalid JSON: %s" % exc)

    def list_combos(self):
        return self.request("GET", "/api/combos").get("combos", [])

    def combo_by_name(self, name):
        for combo in self.list_combos():
            if combo.get("name") == name:
                return combo
        return None

    def update_combo_models(self, combo_id, models):
        return self.request("PUT", "/api/combos/%s" % combo_id, {"models": models})

    def add_provider_model(self, provider, model, name=None, model_type="llm", caps=None):
        body = {
            "providerAlias": provider,
            "id": model,
            "type": model_type or "llm",
            "name": name or model,
        }
        if isinstance(caps, dict) and caps:
            body["caps"] = caps
        return self.request("POST", "/api/models/custom", body)

    def remove_provider_model(self, provider, model, model_type="llm"):
        query = urllib.parse.urlencode(
            {
                "providerAlias": provider,
                "id": model,
                "type": model_type or "llm",
            }
        )
        return self.request("DELETE", "/api/models/custom?" + query)

    def list_providers(self, query=""):
        """Return provider aliases usable with /v1/providers/models.

        Custom OpenAI/Anthropic compatible nodes are addressed by node id,
        built-in providers by their provider id. Both are exposed here so a
        caller can resolve a friendly name/prefix before adding a model.
        """
        nodes = self.request("GET", "/api/provider-nodes").get("nodes", [])
        connections = self.request("GET", "/api/providers").get("connections", [])
        providers = {}

        for node in nodes:
            alias = node.get("id") or ""
            if not alias:
                continue
            providers[alias] = {
                "alias": alias,
                "name": node.get("name") or alias,
                "prefix": node.get("prefix") or "",
                "type": node.get("type") or "",
                "apiType": node.get("apiType") or "",
                "baseUrl": node.get("baseUrl") or "",
                "source": "provider-node",
                "connections": 0,
                "activeConnections": 0,
            }

        for conn in connections:
            alias = conn.get("provider") or ""
            if not alias:
                continue
            entry = providers.get(alias)
            if entry is None:
                entry = {
                    "alias": alias,
                    "name": alias,
                    "prefix": "",
                    "type": "builtin",
                    "apiType": "",
                    "baseUrl": "",
                    "source": "provider",
                    "connections": 0,
                    "activeConnections": 0,
                }
                providers[alias] = entry
            entry["connections"] += 1
            if conn.get("isActive"):
                entry["activeConnections"] += 1
            specific = conn.get("providerSpecificData")
            if isinstance(specific, dict) and not entry.get("prefix") and specific.get("prefix"):
                entry["prefix"] = specific["prefix"]

        items = list(providers.values())
        needle = (query or "").strip().casefold()
        if needle:
            items = [
                item
                for item in items
                if needle in item["alias"].casefold()
                or needle in (item.get("name") or "").casefold()
                or needle in (item.get("prefix") or "").casefold()
            ]
        items.sort(key=lambda item: ((item.get("name") or "").casefold(), item["alias"]))
        return items


def clean(value, field, required=True):
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise ValueError("%s must be a string" % field)
    value = value.strip()
    if required and not value:
        raise ValueError("%s is required" % field)
    if len(value) > 512:
        raise ValueError("%s is too long" % field)
    if any(ord(ch) < 32 for ch in value):
        raise ValueError("%s contains control characters" % field)
    return value


class Handler(BaseHTTPRequestHandler):
    server_version = "AIGateAPIHost/1.0"
    protocol_version = "HTTP/1.1"

    # Injected by make_server()
    router = None
    token = ""
    verbose = False

    def log_message(self, fmt, *args):
        if self.verbose:
            sys.stderr.write(
                "%s %s\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), fmt % args)
            )
            sys.stderr.flush()

    # ---------------------------------------------------------------- helpers
    def _send(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _authorized(self):
        expected = self.token
        if not expected:
            return False
        header = self.headers.get("Authorization", "")
        if header.lower().startswith("bearer "):
            supplied = header[7:].strip()
        else:
            supplied = self.headers.get("X-API-Key", "").strip()
        return bool(supplied) and hmac.compare_digest(supplied.encode(), expected.encode())

    def _require_auth(self):
        if self._authorized():
            return True
        self._send(401, {"ok": False, "error": "Unauthorized"})
        return False

    def _read_json(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0:
            return {}
        if length > MAX_BODY_BYTES:
            raise ValueError("Request body is too large")
        raw = self.rfile.read(length)
        try:
            value = json.loads(raw.decode("utf-8"))
        except Exception:
            raise ValueError("Request body must be valid JSON")
        if not isinstance(value, dict):
            raise ValueError("Request body must be a JSON object")
        return value

    def _params(self):
        parsed = urllib.parse.urlparse(self.path)
        query = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
        return parsed.path, {key: values[0] for key, values in query.items()}

    def _field(self, body, query, key):
        if key in body:
            return body[key]
        return query.get(key)

    def _combo_models(self, combo_name):
        combo = self.router.combo_by_name(combo_name)
        if combo is None:
            raise RouterError("Combo not found: %s" % combo_name, 404)
        models = combo.get("models")
        if not isinstance(models, list):
            models = []
        return combo, models

    # ----------------------------------------------------------------- routes
    def do_GET(self):
        path, query = self._params()
        try:
            if path == "/health":
                self._send(200, {"ok": True, "service": "ai-gate-api-host"})
                return

            if not self._require_auth():
                return

            if path in ("/", "/v1"):
                self._send(
                    200,
                    {
                        "ok": True,
                        "service": "ai-gate-api-host",
                        "auth": "Authorization: Bearer <token>",
                        "endpoints": {
                            "find_providers": "GET /v1/providers?q=",
                            "add_provider_model": "POST /v1/providers/models",
                            "remove_provider_model": "DELETE /v1/providers/models?provider=&model=",
                            "add_combo_model": "POST /v1/combos/models",
                            "remove_combo_model": "DELETE /v1/combos/models?combo=&model=",
                            "list_combo_models": "GET /v1/combos/models?combo=",
                        },
                        "bodies": {
                            "POST /v1/providers/models": {
                                "provider": "provider alias or node id",
                                "model": "model id",
                                "name": "optional display name",
                                "type": "optional, default llm",
                                "caps": "optional capabilities object",
                            },
                            "POST /v1/combos/models": {
                                "combo": "combo name",
                                "model": "model id or alias",
                            },
                        },
                    },
                )
                return

            if path == "/v1/providers":
                providers = self.router.list_providers(query.get("q", ""))
                self._send(
                    200,
                    {
                        "ok": True,
                        "providers": providers,
                        "count": len(providers),
                    },
                )
                return

            if path == "/v1/combos/models":
                combo_name = clean(self._field({}, query, "combo"), "combo")
                if not COMBO_NAME_RE.match(combo_name):
                    raise ValueError("combo contains invalid characters")
                combo, models = self._combo_models(combo_name)
                self._send(
                    200,
                    {
                        "ok": True,
                        "combo": combo_name,
                        "comboId": combo.get("id", ""),
                        "models": models,
                        "count": len(models),
                    },
                )
                return

            self._send(404, {"ok": False, "error": "Not found"})
        except RouterError as exc:
            self._send(exc.status, {"ok": False, "error": str(exc)})
        except ValueError as exc:
            self._send(400, {"ok": False, "error": str(exc)})
        except Exception as exc:  # pragma: no cover - defensive
            self._send(500, {"ok": False, "error": "Internal error: %s" % exc})

    def do_POST(self):
        path, query = self._params()
        try:
            if not self._require_auth():
                return
            body = self._read_json()

            if path == "/v1/providers/models":
                provider = clean(self._field(body, query, "provider"), "provider")
                model = clean(self._field(body, query, "model"), "model")
                name = clean(self._field(body, query, "name"), "name", required=False) or model
                model_type = (
                    clean(self._field(body, query, "type"), "type", required=False) or "llm"
                )
                caps = body.get("caps")
                self.router.add_provider_model(provider, model, name, model_type, caps)
                self._send(
                    200,
                    {
                        "ok": True,
                        "action": "provider.model.add",
                        "provider": provider,
                        "model": model,
                        "type": model_type,
                    },
                )
                return

            if path == "/v1/combos/models":
                combo_name = clean(self._field(body, query, "combo"), "combo")
                model = clean(self._field(body, query, "model"), "model")
                if not COMBO_NAME_RE.match(combo_name):
                    raise ValueError("combo contains invalid characters")
                combo, models = self._combo_models(combo_name)
                if model in models:
                    self._send(
                        200,
                        {
                            "ok": True,
                            "action": "combo.model.add",
                            "combo": combo_name,
                            "model": model,
                            "added": False,
                            "count": len(models),
                        },
                    )
                    return
                models.append(model)
                self.router.update_combo_models(combo.get("id", ""), models)
                self._send(
                    200,
                    {
                        "ok": True,
                        "action": "combo.model.add",
                        "combo": combo_name,
                        "model": model,
                        "added": True,
                        "count": len(models),
                    },
                )
                return

            self._send(404, {"ok": False, "error": "Not found"})
        except RouterError as exc:
            self._send(exc.status, {"ok": False, "error": str(exc)})
        except ValueError as exc:
            self._send(400, {"ok": False, "error": str(exc)})
        except Exception as exc:  # pragma: no cover - defensive
            self._send(500, {"ok": False, "error": "Internal error: %s" % exc})

    def do_DELETE(self):
        path, query = self._params()
        try:
            if not self._require_auth():
                return
            body = self._read_json()

            if path == "/v1/providers/models":
                provider = clean(self._field(body, query, "provider"), "provider")
                model = clean(self._field(body, query, "model"), "model")
                model_type = (
                    clean(self._field(body, query, "type"), "type", required=False) or "llm"
                )
                self.router.remove_provider_model(provider, model, model_type)
                self._send(
                    200,
                    {
                        "ok": True,
                        "action": "provider.model.remove",
                        "provider": provider,
                        "model": model,
                        "type": model_type,
                    },
                )
                return

            if path == "/v1/combos/models":
                combo_name = clean(self._field(body, query, "combo"), "combo")
                model = clean(self._field(body, query, "model"), "model")
                if not COMBO_NAME_RE.match(combo_name):
                    raise ValueError("combo contains invalid characters")
                combo, models = self._combo_models(combo_name)
                if model not in models:
                    self._send(
                        200,
                        {
                            "ok": True,
                            "action": "combo.model.remove",
                            "combo": combo_name,
                            "model": model,
                            "removed": False,
                            "count": len(models),
                        },
                    )
                    return
                models = [item for item in models if item != model]
                self.router.update_combo_models(combo.get("id", ""), models)
                self._send(
                    200,
                    {
                        "ok": True,
                        "action": "combo.model.remove",
                        "combo": combo_name,
                        "model": model,
                        "removed": True,
                        "count": len(models),
                    },
                )
                return

            self._send(404, {"ok": False, "error": "Not found"})
        except RouterError as exc:
            self._send(exc.status, {"ok": False, "error": str(exc)})
        except ValueError as exc:
            self._send(400, {"ok": False, "error": str(exc)})
        except Exception as exc:  # pragma: no cover - defensive
            self._send(500, {"ok": False, "error": "Internal error: %s" % exc})


def make_server(host, port, token, router, verbose=False):
    handler = type(
        "BoundHandler",
        (Handler,),
        {"token": token, "router": router, "verbose": verbose},
    )
    return ThreadingHTTPServer((host, port), handler)


def load_token(path):
    try:
        token = read_text(path).strip()
    except OSError:
        token = ""
    return token


def main(argv=None):
    parser = argparse.ArgumentParser(description="AI Gate API Host")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8330)
    parser.add_argument("--token-file", required=True)
    parser.add_argument("--router-url", default=DEFAULT_ROUTER_URL)
    parser.add_argument("--jwt-secret", default=DEFAULT_JWT_SECRET)
    parser.add_argument("--verbose", action="store_true")
    args = parser.parse_args(argv)

    token = load_token(expand(args.token_file))
    if not token:
        sys.stderr.write("API host token file is missing or empty: %s\n" % args.token_file)
        return 2

    router = RouterClient(args.router_url, args.jwt_secret)
    server = make_server(args.host, args.port, token, router, args.verbose)
    print(
        "AI Gate API Host listening on http://%s:%d (router=%s)"
        % (args.host, args.port, args.router_url),
        flush=True,
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
