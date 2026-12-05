# shellcheck shell=bash
# Sourced by scripts that run commands with side effects. Each command that reaches beyond the script is shown with
# its values. A read then runs at once. A write runs on "yes" + Enter, stops the script on "no" or "n" and on Ctrl-D,
# and asks again on any other answer; keys typed before its prompt never answer it, and keys typed along with an
# answer reach neither the command nor the shell.
# CONFIRM_YES=1, which a script exports on its --yes flag so that the scripts it runs inherit it, runs each write
# without asking, still shown. Without a terminal, it then shows the commands on stderr instead of stopping the script.
# What is shown goes to the terminal through fd 3, so that neither a command's redirections nor the script's own hide
# it from the person who answers.

step() { printf '\n== %s\n' "$*"; }
die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

confirm_init() { # confirm_init RERUN_NOTE
  rerun_note=$1
  confirm_yes=${CONFIRM_YES:-}
  [[ $confirm_yes == "" || $confirm_yes == 1 ]] || die "CONFIRM_YES is '$confirm_yes': only 1, set by --yes, or nothing"
  if { stty -g </dev/tty; } >/dev/null 2>&1; then
    confirm_tty=yes
    exec 3>/dev/tty
  elif [[ $confirm_yes == 1 ]]; then
    confirm_tty=no
    exec 3>&2
  else
    die "no terminal: this script asks on the terminal before each write, run it from one"
  fi
}

need_terminal() { # need_terminal WHAT: stops the script when WHAT, which asks its own question, would find no terminal
  [[ ${confirm_tty:-} == yes ]] ||
    die "$1 asks its own question on the terminal, which --yes does not answer: run the script without --yes, from a terminal"
}

shell_words() {
  local safe='^[A-Za-z0-9_./:=@%+,-]+$' quote="'\\''" word line=""
  for word; do
    if [[ $word =~ $safe ]]; then
      line+=" $word"
    elif [[ $word == *[[:cntrl:]]* ]]; then
      # Shown raw, a carriage return or an escape sequence would rewrite the line on screen.
      line+=" $(printf %q "$word")"
    else
      line+=" '${word//\'/$quote}'"
    fi
  done
  printf '%s' "${line# }"
}

# Runs in a child bash, stdin and stderr on the terminal, and discards the keys typed until none came for 0.3 s: on a
# signal, it restores the terminal then dies of the signal, so that the script reacts as to any other command killed by
# it, its own traps included. bash 3.2 (macOS /bin/bash) has no fractional read -t and no read -t 0, hence stty and dd.
# Exit status 255 when the terminal could not be set.
discard_terminal_input() {
  local saved signal
  # A job stopped then killed (Ctrl-Z, kill %1) no longer owns the terminal: setting it would stop the job again
  # (SIGTTOU), and the shell that owns it now keeps its own settings.
  # shellcheck disable=SC2329 # called by the traps set below
  restore_then_die() { # restore_then_die SIGNAL
    local owner group
    read -r owner group < <(ps -o tpgid=,pgid= -p $$)
    if ((owner == group)); then
      stty "$saved"
      printf '\n' >&2
    fi
    trap - "$1"
    kill -s "$1" $$
  }
  saved=$(stty -g) || exit 255
  for signal in INT TERM HUP QUIT; do
    # shellcheck disable=SC2064 # the signal is that of now
    trap "restore_then_die $signal" "$signal"
  done
  stty -icanon -echo min 0 time 3 || exit 255
  while [[ -n $(dd bs=256 count=1 2>/dev/null | od -An -tx1) ]]; do :; done
  stty "$saved"
}

# While the child holds the terminal, TERM, HUP and QUIT are trapped here and raised again once it is done: bash
# then waits for the child to restore the terminal, as it does for SIGINT, instead of dying at once and letting the
# user's shell take the terminal back without echo. The script's own traps are put back first.
# stdout goes to /dev/null: with stdin and stderr on /dev/tty and stdout on the terminal device, macOS stty warns
# "stdout appears redirected".
discard_typed_keys() {
  local script_traps signal received="" status=0
  script_traps=$(trap -p TERM HUP QUIT)
  for signal in TERM HUP QUIT; do
    # shellcheck disable=SC2064 # the signal is that of now
    trap "received=$signal" "$signal"
  done
  "$BASH" -c "$(declare -f discard_terminal_input); discard_terminal_input" confirm </dev/tty >/dev/null 2>&3 3>&- ||
    status=$?
  trap - TERM HUP QUIT
  eval "$script_traps"
  [[ -z $received ]] || kill -s "$received" "$$"
  ((status != 255)) || die "cannot set the terminal to discard the keys typed ahead"
}

ask() { # ask read|write DESCRIPTION COMMAND_LINE...
  local kind=$1 description=$2 line answer
  shift 2
  case $kind in
    read | write) ;;
    *) die "ask: unknown kind '$kind'" ;;
  esac
  # bash 3.2 has no $BASHPID and leaves $BASH_SUBSHELL at 0 in <( ): the parent of a child of this shell tells.
  # die would leave only the subshell, and the script would go on past a command that never ran.
  if [[ $(exec /bin/sh -c 'echo "$PPID"') != "$$" ]]; then
    printf 'error: ask: called in a subshell, where a refusal could not stop the script\n' >&2
    kill -s TERM "$$"
    exit 1
  fi
  { : >&3; } 2>/dev/null || die "ask: call confirm_init first"
  {
    printf '\n%s\n' "$description"
    for line; do printf '  $ %s\n' "$line"; done
  } >&3
  [[ $kind == write ]] || return 0
  if [[ $confirm_yes == 1 ]]; then
    printf 'WRITE (--yes): running\n' >&3
    return 0
  fi
  while true; do
    printf "WRITE. Type 'yes' to run, 'no' to stop: " >&3
    discard_typed_keys
    if ! IFS= read -r answer </dev/tty; then
      printf '\n' >&3
      break
    fi
    discard_typed_keys
    case $answer in
      yes) return 0 ;;
      n | no) break ;;
    esac
    printf 'Type yes in full to run, or no to stop.\n' >&3
  done
  printf 'not run: %s\nstopped: the commands after it were not run either. %s\n' "$description" "$rerun_note" >&3
  exit 1
}

# shift rather than "${@:3}", which bash 3.2 joins into a single word when IFS holds no space.
invoke() { # invoke read|write DESCRIPTION COMMAND...
  ask "$1" "$2" "$(
    shift 2
    shell_words "$@"
  )"
  shift 2
  "$@" 3>&-
}

capture() { # capture read|write DESCRIPTION COMMAND...: the output goes into $captured, never to the terminal
  ask "$1" "$2" "$(
    shift 2
    shell_words "$@"
  )"
  shift 2
  # shellcheck disable=SC2034 # read by the scripts that source this file
  captured=$("$@" 3>&-)
}
