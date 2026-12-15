set -eu
x11vnc -display "$DISPLAY" -localhost -no6 -forever -shared -nopw -rfbport 5900 -nosel -quiet &
websockify --web /usr/share/novnc 127.0.0.1:6080 127.0.0.1:5900 &
exec node cloud/server.mjs
