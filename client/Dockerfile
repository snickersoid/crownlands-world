# Multi-stage Docker build для PlayCanvas-клиента.
# Этап 1: Node собирает Vite-проект → static dist/
# Этап 2: nginx serves /survivors/ → dist/ с правильным MIME для .glb / .gltf / .bin

FROM node:20-alpine AS build
WORKDIR /app

COPY package.json package-lock.json* ./
# npm install (а не ci), т.к. package-lock с Windows может не содержать платформ-специфичные опт. зависимости (@emnapi)
RUN npm install --no-audit --no-fund

COPY . .

# base path для деплоя в подпуть на reverse-proxy
ARG VITE_BASE=/survivors/
ENV VITE_BASE=${VITE_BASE}
ARG VITE_ALLOWED_IDS=
ENV VITE_ALLOWED_IDS=${VITE_ALLOWED_IDS}
ARG VITE_COMING_SOON=true
ENV VITE_COMING_SOON=${VITE_COMING_SOON}
ARG VITE_MP_PATH=/mp/
ENV VITE_MP_PATH=${VITE_MP_PATH}

RUN npm run build

FROM nginx:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
