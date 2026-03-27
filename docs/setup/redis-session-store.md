# Redis (L5b) and Session Store

Per **SAD §5.3**, only **L4a**, **L4b**, and **L5d** may connect to L5b (Redis). All other apps must go through one of these to reach the cache.

---

## L3 Gateway does not use Redis

**L3 does not have direct access to L5b.** The gateway uses an **in-memory** session store only. Sessions are not shared across L3 instances and are lost on restart.

For a **persistent, shared session store**, the design is:

* **L3** calls **L4a** for session operations (create, get, renew, invalidate, list).
* **L4a** uses **L5b (Redis)** to store sessions.

That flow is not yet implemented. When it is, the Redis connection string (access key) will live in **L4a** configuration (e.g. L4a `.env` or Azure Key Vault), not in L3.

---

## Where to put the Redis access key (for L4a, L4b, L5d)

Services that **are** allowed to use L5b (L4a, L4b, L5d) should store the Redis URL (including the access key) in:

* **Local:** That service’s `.env` (e.g. `L4_services/L4a_app_services/.env`), e.g. `REDIS_URL=rediss://:ACCESS_KEY@host:6380`
* **Production:** Azure Container Apps environment variables or Key Vault references for that service

Do not put `REDIS_URL` in L3; L3 must not connect to Redis.
