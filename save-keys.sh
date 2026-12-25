#!/usr/bin/env bash
# Run ./save-keys.sh from a terminal. Never pass a key on the command line.
set +x
set -euo pipefail
umask 077
if [[ ! -t 0 ]]; then
  printf 'Please run ./save-keys.sh in an interactive terminal.\n' >&2
  exit 1
fi
if (( $# )); then
  printf 'Run ./save-keys.sh without arguments. Paste keys only at the hidden prompts.\n' >&2
  exit 1
fi
dir="$HOME/.config/copticgpt"
mkdir -p "$dir"
chmod 700 "$dir"
tmp=''
cleanup() {
  if [[ -n "$tmp" ]]; then rm -f -- "$tmp"; fi
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

save_provider_key() {
  local label="$1" file="$2" key=''
  printf '%s key (Enter to skip): ' "$label"
  IFS= read -rs key
  printf '\n'
  if [[ -z "$key" ]]; then
    printf '%s unchanged.\n' "$label"
    return
  fi
  if [[ "$key" =~ [[:space:]] || ${#key} -lt 20 ]]; then
    printf 'The %s key looks incomplete or contains whitespace. Nothing changed for this provider.\n' "$label" >&2
    exit 1
  fi
  tmp=$(mktemp "$dir/.new.XXXXXXXX")
  printf '%s\n' "$key" > "$tmp"
  unset key
  chmod 600 "$tmp"
  mv -f -- "$tmp" "$dir/$file"
  tmp=''
  printf '%s saved.\n' "$label"
}
printf 'Paste each key at its prompt. Input is hidden.\n'
save_provider_key Pinecone pinecone.key
save_provider_key OpenRouter openrouter.key
printf 'Done. Restart Epignosis if it is running.\n'
