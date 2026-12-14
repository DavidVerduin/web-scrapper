# Imagen para las pruebas de navegador: Node 22 + Chromium de Playwright con sus
# librerías del sistema. La versión debe coincidir con @playwright/test del proyecto.
FROM node:22-bookworm-slim
ARG PLAYWRIGHT_VERSION=1.66.0
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN npx -y playwright@${PLAYWRIGHT_VERSION} install --with-deps chromium \
 && chmod -R a+rX /ms-playwright
