#!/usr/bin/env bash

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

command="${1:-build}"

case "${command,,}" in
    build)
        docker build -t chartdb .
        ;;
    run)
        docker run -d --rm --name chartdb --network slirp4netns -p 127.0.0.1:8080:80 chartdb
        ;;
    dev)
        npm run dev
        ;;
    *)
        echo "Usage: $(basename "$0") [build|run|dev]" >&2
        exit 2
        ;;
esac