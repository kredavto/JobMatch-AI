FROM node:24-bookworm-slim
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends chromium xvfb novnc websockify x11vnc xauth fonts-liberation ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 JOBMATCH_CHROMIUM=/usr/bin/chromium
WORKDIR /srv/jobmatch
USER node
CMD ["xvfb-run","-l","-s","-screen 0 480x860x24 -nolisten tcp","sh","cloud/run.sh"]
