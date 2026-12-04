#!/usr/bin/env bash
# Run as root from the extracted release bundle on the workshop host.
set -euo pipefail
src=$(cd "$(dirname "$0")/.." && pwd)
tag=${1:?supply a unique release name}
[[ "$tag" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$ ]] || exit 2
base=/opt/avatar-workshop
cfg=/etc/avatar-workshop
release="$base/releases/$tag"
service=avatar-workshop.service
exec 9>/run/lock/avatar-workshop-deploy.lock
flock -w 90 9
test ! -e "$release"
test -f "$src/server/app.py"
test -f "$src/requirements.txt"
if ! systemctl is-active --quiet "$service" && ss -lntH 'sport = :18477' | grep -q .; then
    echo 'Port 18477 is in use' >&2
    exit 1
fi
install -d -m 0755 "$base/releases" "$base/venvs" "$release"
install -d -m 0700 "$cfg"
if [[ ! -f "$cfg/config.env" ]]; then
    (umask 077
     echo 'WORKSHOP_PUBLIC_URL=https://8.137.59.209/avatar-workshop' > "$cfg/config.env"
     echo 'WORKSHOP_DATA_DIR=/var/lib/avatar-workshop' >> "$cfg/config.env")
fi
if [[ ! -f "$cfg/credentials.env" ]]; then
    install -m 0600 /dev/null "$cfg/credentials.env"
fi
cp -a "$src/server" "$release/"
install -d -m 0755 "$release/web"
if [[ -d "$src/web" ]]; then cp -a "$src/web/." "$release/web/"; fi
install -m 0644 "$src/requirements.txt" "$release/requirements.txt"
# Pin this installed dependency set across application updates using the same manifest and interpreter.
runtime=$(python3 -c 'import sys; print(sys.implementation.cache_tag)')
digest=$(sha256sum "$src/requirements.txt" | cut -c 1-20)
venv="$base/venvs/pypi-$runtime-$digest"
if [[ ! -f "$venv/.ready" ]]; then
    python3 -m venv "$venv"
    "$venv/bin/pip" --isolated --disable-pip-version-check install --no-cache-dir \
        --index-url https://pypi.org/simple --timeout 15 --retries 2 -r "$release/requirements.txt"
    "$venv/bin/pip" check
    "$venv/bin/pip" freeze > "$venv/installed.txt"
    touch "$venv/.ready"
fi
chown -R root:root -- "$release"
chmod -R u=rwX,go=rX -- "$release"
ln -s "$venv" "$release/.venv"
(cd "$release" && PYTHONDONTWRITEBYTECODE=1 "$venv/bin/python" -c 'from server.app import app')
prev=$(readlink "$base/current" || true)
printf '%s\n' "$prev" > "$release/previous-release"
if [[ -f "/etc/systemd/system/$service" ]]; then
    cp -p "/etc/systemd/system/$service" "$release/previous.unit"
fi
select_release() {
    ln -s "$1" "$base/.current-$$"
    mv -Tf "$base/.current-$$" "$base/current"
}
rollback() {
    if [[ -n "$prev" ]]; then
        select_release "$prev"
        if [[ -f "$release/previous.unit" ]]; then
            install -m 0644 "$release/previous.unit" "/etc/systemd/system/$service"
        fi
        systemctl daemon-reload
        systemctl restart "$service"
    else
        systemctl disable --now "$service" || true
    fi
}
trap 'rollback' ERR
install -m 0644 "$src/deploy/$service" "/etc/systemd/system/$service"
select_release "$release"
systemctl daemon-reload
systemctl enable "$service"
systemctl restart "$service"
healthy=0
for _ in {1..30}; do
    if curl --max-time 3 -fsS http://127.0.0.1:18477/api/health 2>/dev/null | grep -q '"service":"avatar-workshop"'; then healthy=1; break; fi
    sleep 1
done
[[ "$healthy" == 1 ]]
trap - ERR
echo "Ready: $release"
