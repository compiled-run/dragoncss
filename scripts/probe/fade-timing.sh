#!/bin/zsh
# Probe (not for landing), #942: scroll frame time of gradient-fixed-fade-scroll with and without the fade on the reference host.
# usage: zsh scripts/probe/fade-timing.sh [rounds=3] [port=5590]   (run from the repository root; needs ANDROID_HOME and Java 21)
# Per variant and round: show the case, reset gfxinfo, swipe the scroller up and down for 12 s, reading framestats (its last 120
# frames) after each swipe pair; frames are de-duplicated by IntendedVsync. Prints per-frame
# UI-thread ms (SYNC_QUEUED - HANDLE_INPUT_START: input, the pre-draw composite, layout and draw recording) and total frame ms
# (FRAME_COMPLETED - INTENDED_VSYNC), p50 / p90 / p99 / mean over all rounds.
set -u
ROUNDS=${1:-3}; PORT=${2:-5590}
export ANDROID_HOME=${ANDROID_HOME:-$HOME/Library/Android/sdk}
export JAVA_HOME=${JAVA_HOME:-$(/usr/libexec/java_home -v 21)}
A=$ANDROID_HOME/platform-tools/adb; E=$ANDROID_HOME/emulator/emulator; S="emulator-$PORT"; B=dev.dragon.host; R=/sdcard/Android/data/$B/files
OUT=$(mktemp -d /tmp/fade-timing.XXXXXX)
APK=$(pnpm -s run native:build -- --target android 2>&1 | tee $OUT/build.log | grep -o '/[^ ]*DragonHost.apk' | tail -1)
[[ -f "$APK" ]] || { echo "no APK built; see $OUT/build.log"; exit 1; }
echo "apk $APK"
$E -avd dragon-smoke -port $PORT -no-snapshot -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect -timezone Etc/UTC > $OUT/emu.log 2>&1 &
EPID=$!
trap "kill $EPID 2>/dev/null" EXIT
$A -s $S wait-for-device
until [[ "$($A -s $S shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]; do sleep 2; done
sleep 20
$A -s $S install -r -t "$APK" | tail -1
for round in $(seq 1 $ROUNDS); do
  for c in gradient-fixed-fade-scroll-nofade gradient-fixed-fade-scroll; do
    $A -s $S shell am force-stop $B
    $A -s $S shell "rm -rf $R && mkdir -p $R"
    printf 'case\t%s\nhold\t1\n' $c > $OUT/run.tsv
    $A -s $S push $OUT/run.tsv $R/dragon-run.tsv > /dev/null
    $A -s $S shell am start -W -n $B/.DragonActivity --es dragon.model dragon-smoke --es dragon.renderer swiftshader_indirect > /dev/null
    sleep 8
    $A -s $S shell dumpsys gfxinfo $B reset > /dev/null
    end=$((SECONDS + 12))
    : > $OUT/$c.$round.txt
    while (( SECONDS < end )); do
      $A -s $S shell input swipe 400 700 400 450 300; $A -s $S shell input swipe 400 450 400 700 300
      $A -s $S shell dumpsys gfxinfo $B framestats >> $OUT/$c.$round.txt
    done
    echo "round $round $c done"
  done
done
python3 - $OUT <<'PY'
import sys, glob, statistics as st
out = sys.argv[1]
for c in ['gradient-fixed-fade-scroll-nofade', 'gradient-fixed-fade-scroll']:
    ui, tot, seen = [], [], set()
    for f in sorted(glob.glob(f'{out}/{c}.*.txt')):
        lines = open(f).read().split('\n'); hdr = None
        for l in lines:
            if l.startswith('Flags,'): hdr = l.rstrip(',').split(','); continue
            f = l.rstrip(',').split(',')
            if hdr and len(f) == len(hdr) and all(x.lstrip('-').isdigit() for x in f):
                v = dict(zip(hdr, map(int, f)))
                if v['Flags'] != 0 or v['FrameCompleted'] <= v['IntendedVsync'] or v['IntendedVsync'] in seen: continue
                seen.add(v['IntendedVsync'])
                start = next((v[k] for k in ('HandleInputStart', 'AnimationStart', 'PerformTraversalsStart') if v[k] > 0), v['Vsync']); ui.append((v['SyncQueued'] - start) / 1e6); tot.append((v['FrameCompleted'] - v['IntendedVsync']) / 1e6)
            elif l.startswith('---PROFILEDATA---') and hdr: pass
    q = lambda xs, p: sorted(xs)[min(len(xs) - 1, int(p * len(xs)))] if xs else float('nan')
    for name, xs in (('UI-thread ms', ui), ('frame ms', tot)):
        print(f'{c:36} {name:13} n={len(xs):4} p50 {q(xs,.5):6.2f} p90 {q(xs,.9):6.2f} p99 {q(xs,.99):6.2f} mean {st.mean(xs) if xs else float("nan"):6.2f}')
PY
echo "raw framestats in $OUT"
