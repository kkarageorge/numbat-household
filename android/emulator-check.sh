#!/usr/bin/env bash
# Called inside the emulator runner. Fails if the app crashes or closes by itself on opening, on folding or after Home and back.
set -u
P=io.github.kkarageorge.numbat; ok=1
alive() { sleep "$2"; adb shell pidof $P >/dev/null && echo "$1: running" || { echo "$1: NOT running"; ok=0; }; }
adb install -r android/app/build/outputs/apk/debug/app-debug.apk || exit 1
adb logcat -c
adb shell am start -W -n $P/.MainActivity; alive "Opened" 15
adb exec-out screencap -p > emulator-open.png
adb shell wm size 968x2376; alive "Cover screen" 4; adb exec-out screencap -p > emulator-cover.png
adb shell wm size 1968x2184; alive "Opened out" 4; adb exec-out screencap -p > emulator-inner.png
adb shell wm size reset
adb shell input keyevent KEYCODE_HOME; adb shell am start -W -n $P/.MainActivity; alive "Home and back" 5
adb logcat -d -s AndroidRuntime:E chromium:I > emulator-log.txt; head -60 emulator-log.txt
grep -q "FATAL EXCEPTION" emulator-log.txt && { echo "App crashed"; ok=0; }
[ $ok = 1 ] && echo "Emulator check passed" || exit 1
