FROM node:24.15.0-bookworm

# Runtime dependencies required by Electron, Chromedriver, D-Bus, and Xvfb
RUN apt-get update && apt-get install -y --no-install-recommends \
  ca-certificates \
  dbus-x11 \
  fonts-liberation \
  libasound2 \
  libatspi2.0-0 \
  libcairo2 \
  libcups2 \
  libdbus-1-3 \
  libdrm2 \
  libegl1 \
  libgbm1 \
  libgl1 \
  libglib2.0-0 \
  libgtk-3-0 \
  libnotify4 \
  libnss3 \
  libpango-1.0-0 \
  libpangocairo-1.0-0 \
  libsecret-1-0 \
  libuuid1 \
  libxcomposite1 \
  libxdamage1 \
  libxfixes3 \
  libxkbcommon0 \
  libxrandr2 \
  libxshmfence1 \
  libxss1 \
  libxtst6 \
  xauth \
  xdg-utils \
  xvfb \
  && rm -rf /var/lib/apt/lists/*

ENV CI=true \
  NG_CLI_ANALYTICS=false \
  SHELL=/bin/bash \
  USE_HARD_LINKS=false

WORKDIR /workspace

COPY run-ci.sh /usr/local/bin/run-ci.sh
RUN sed -i 's/\r$//' /usr/local/bin/run-ci.sh && chmod +x /usr/local/bin/run-ci.sh

ENTRYPOINT ["/usr/local/bin/run-ci.sh"]
CMD ["all"]
