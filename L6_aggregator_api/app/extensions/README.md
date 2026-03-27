# L6 Extensions — Sidecar Compute Modules

This directory documents the interface for adding compiled sidecar
services (Rust, C#, C++) to the L6 Aggregator API.

## Architecture

Extensions run as **separate HTTP containers** in the same Docker
Compose / ACA environment.  They are NOT in-process plugins.

Benefits:
- Separate scaling and resource limits
- Failure isolation (a crash in Rust does not take down the API)
- Language freedom (Rust, C#, Go, etc.)
- Independent deployment and versioning

## Interface Contract

The L6 API calls the sidecar via **HTTP POST**:

```
POST http://sidecar-name:port/compute
Content-Type: application/json

{
  "operation": "rolling_average",
  "data": [ ... raw rows as JSON ... ],
  "params": { "window": 7 }
}
```

The sidecar returns processed data:

```json
{
  "result": [ ... processed rows ... ],
  "metadata": { "rows_in": 1000, "rows_out": 45, "elapsed_ms": 12 }
}
```

## Adding a Sidecar

1. Create a new directory: `extensions/<name>/`
2. Add a Dockerfile and source code
3. Add the service to `docker-compose.override.yml`:

```yaml
services:
  stats-engine:
    build: ./extensions/stats-engine
    ports:
      - "5002:5002"
    env_file:
      - ../env/dev/aggregator-api.env
```

4. In the L6 API, call the sidecar from a router:

```python
import httpx

def compute_rolling_average(data: list[dict]) -> list[dict]:
    r = httpx.post("http://stats-engine:5002/compute", json={
        "operation": "rolling_average",
        "data": data,
        "params": {"window": 7},
    }, timeout=30.0)
    r.raise_for_status()
    return r.json()["result"]
```

## Example Use Cases

- Rolling averages / trend calculations (Rust)
- Statistical normalization across venues (C#/.NET)
- Forecast model inference (Python with GPU, separate container)
