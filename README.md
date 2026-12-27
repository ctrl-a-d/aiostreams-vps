# AIOStreams VPS Stack

Minimal AIOStreams deployment based on [Viren070/docker-compose-template](https://github.com/Viren070/docker-compose-template).

Services: AIOStreams, AIOMetadata, Authelia, CrowdSec, NZBHydra2, Seanime, StremThru, SyncIO and Traefik.

See the [upstream documentation](https://github.com/Viren070/docker-compose-template#readme) for setup and configuration. Differences in this repository:

- **Updates:** no automatic updater is included. Update images yourself or with an external tool.
- **Logs and images:** every service caps container logs at three 20 MB JSON files, and Redis is pinned to major version `8`. The Traefik access log under `${DOCKER_DATA_DIR}/traefik` is not covered by that cap; rotate it on the host and send Traefik `USR1` afterwards so it reopens the file.
- **Seanime:** set `SEANIME_HOSTNAME`, create its DNS record and enable the `seanime` profile. The rootless image runs as UID/GID 1000, so create `anime`, `downloads` and `config` under `${DOCKER_DATA_DIR}/seanime` with that ownership before the first start.
- **AIOStreams startup locks:** [`startup-locks.mjs`](apps/aiostreams/startup-locks.mjs) moves dataset locks left by a previous process aside before the server starts. Run only one process or replica per data directory; otherwise remove the `command` override and the script mount.
- **CrowdSec:** LAPI and AppSec are reachable only on the container network. The Traefik bouncer plugin is pinned to `v1.8.2`. `crowdsecAppsecUnreadableBodyBlock=false` lets HTTP/2 and HTTP/3 uploads without a `Content-Length` through after a headers-only AppSec check; AppSec receives at most the first 10 MiB of other request bodies (plugin default).
- **HSTS:** every HTTPS response carries `Strict-Transport-Security` for one year including subdomains (`hsts@file` in [`dynamic.yaml`](apps/traefik/dynamic.yaml)). Browsers remember this, so lower `stsSeconds` first if a hostname may need to return to plain HTTP.
- **Cloudflare:** Traefik accepts `X-Forwarded-For` only from `TRUSTED_IPS` and `CLOUDFLARE_IPS`, so CrowdSec sees the visitor instead of the Cloudflare edge. The ranges also contain Cloudflare WARP exit addresses, whose users can forge the header on hostnames that are not proxied. Leave `CLOUDFLARE_IPS` empty if you do not use the Cloudflare proxy.
