#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ -e .env ]; then
  echo 'Your existing .env is ready to edit.'
  exit 0
fi
command -v openssl >/dev/null || { echo 'OpenSSL is required to generate the storage secret.' >&2; exit 1; }
umask 077
secret=$(openssl rand -hex 32)
(set -C; sed "s/replace-with-a-long-random-secret/$secret/" .env.example > .env)
echo 'Created .env. Add your data-provider settings there before running live research.'
