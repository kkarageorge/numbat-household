#!/usr/bin/env bash
# Called inside the emulator runner. Fails if the app crashes or closes by itself on opening, on folding or after Home and back.
set -u
P=io.github.kkarageorge.numbat; ok=1
alive() { sleep "$2"; adb shell pidof $P >/dev/null && echo "$1: running" || { echo "$1: NOT running"; ok=0; }; }
adb install -r android/app/build/outputs/apk/debug/app-debug.apk || exit 1
adb logcat -c
adb shell am start -W -n $P/.MainActivity; alive "Opened" 15
adb exec-out screencap -p > emulator-open.png
# only the page's own header, never Android's title bar as well
adb shell uiautomator dump /sdcard/ui.xml >/dev/null; adb shell cat /sdcard/ui.xml > emulator-ui.xml
grep -q "$P" emulator-ui.xml || { echo "Could not read the screen"; ok=0; }
grep -q 'android:id/action_bar' emulator-ui.xml && { echo "Android's title bar is showing"; ok=0; } || echo "No extra title bar"
adb shell wm size 968x2376; alive "Cover screen" 4; adb exec-out screencap -p > emulator-cover.png
adb shell wm size 1968x2184; alive "Opened out" 4; adb exec-out screencap -p > emulator-inner.png
adb shell wm size reset
adb shell input keyevent KEYCODE_HOME; adb shell am start -W -n $P/.MainActivity; alive "Home and back" 5
# links from other apps, with the app open and closed
link() { adb shell am start -W -a android.intent.action.VIEW -d "'$1'" | grep -q "numbat/.MainActivity" || { echo "$1: did not open Numbat"; ok=0; }
  sleep 3; adb logcat -d -s Numbat:I | tail -1 | grep -q "link opens $2" && echo "$1 opens $2" || { echo "$1: wrong screen"; ok=0; }; alive "$1" 1; }
link "numbat://check" check; link "numbat://month?side=joint" month; link "numbat://account?code=M1" account; link "numbat://all?q=tea" all; link "numbat://nothing" week
adb shell am force-stop $P; link "numbat://week" week
adb logcat -d -s AndroidRuntime:E Numbat:I chromium:I > emulator-log.txt; head -60 emulator-log.txt
grep -q "FATAL EXCEPTION" emulator-log.txt && { echo "App crashed"; ok=0; }
[ $ok = 1 ] && echo "Emulator check passed" || exit 1
