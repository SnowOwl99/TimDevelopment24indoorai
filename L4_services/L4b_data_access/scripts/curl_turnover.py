"""
Call the L4b /nostradamus/turnover endpoint (with S2S auth) and print the response.
Usage: from L4b dir, set INTERNAL_S2S_SECRET (or use .env), then:
  python scripts/curl_turnover.py
  python scripts/curl_turnover.py --base http://localhost:8002
"""
import argparse
import hmac
import hashlib
import json
import os
import sys
import time

# Load .env from L4b root or env/dev if present
def _load_dotenv() -> None:
    try:
        from dotenv import load_dotenv
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        load_dotenv(os.path.join(root, ".env"))
        load_dotenv(os.path.join(root, "..", "..", "env", "dev", "data-access.env"))
    except ImportError:
        pass
_load_dotenv()

# Add parent so app is importable if needed
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

try:
    import httpx
except ImportError:
    print("Install httpx: pip install httpx", file=sys.stderr)
    sys.exit(1)


def generate_token(secret: str, service_id: str = "l5d-workers") -> str:
    sep = ":"
    timestamp = str(int(time.time()))
    message = f"{service_id}{sep}{timestamp}"
    signature = hmac.new(
        secret.encode("utf-8"),
        message.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{service_id}{sep}{timestamp}{sep}{signature}"


def main() -> None:
    parser = argparse.ArgumentParser(description="Call L4b /nostradamus/turnover and print response")
    parser.add_argument("--base", default="http://localhost:8002", help="L4b base URL")
    parser.add_argument("--date-from", default=None, help="Start date YYYY-MM-DD")
    parser.add_argument("--date-to", default=None, help="End date YYYY-MM-DD")
    args = parser.parse_args()

    secret = os.environ.get("INTERNAL_S2S_SECRET")
    if not secret:
        print("Set INTERNAL_S2S_SECRET in the environment (or use .env).", file=sys.stderr)
        sys.exit(1)

    url = f"{args.base.rstrip('/')}/nostradamus/turnover"
    params = {}
    if args.date_from:
        params["date_from"] = args.date_from
    if args.date_to:
        params["date_to"] = args.date_to

    token = generate_token(secret)
    headers = {"X-Internal-Token": token}

    print(f"GET {url}", end="")
    if params:
        print("?", "&".join(f"{k}={v}" for k, v in params.items()))
    else:
        print()
    print(f"Header: X-Internal-Token: {token[:30]}...")
    print()

    with httpx.Client(timeout=30.0) as client:
        response = client.get(url, params=params if params else None, headers=headers)

    print(f"Status: {response.status_code} {response.reason_phrase}")
    print("Headers:", dict(response.headers))
    print("Body:")
    try:
        body = response.json()
        print(json.dumps(body, indent=2, ensure_ascii=False))
    except Exception:
        print(response.text)


if __name__ == "__main__":
    main()
