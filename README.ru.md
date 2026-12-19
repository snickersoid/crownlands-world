# CrownLands World (New Lands, Crownville 2.0)

[English version](README.md)

CrownLands World - 3D-открытый мир игры «Новые Земли» (Кроунвиль 2.0): мультиплеерный сервер, игровой клиент, инструменты мира, настройка голосового чата. Основной автор: Дрон.

## Стек

Node.js, WebGL, WebSocket

## Запуск

```bash
cd client
npm install
cp .env.example .env   # заполните своими значениями
node server.mjs
```

Docker: `docker compose up -d --build` (see the compose file; provide your own `.env`).

В репозитории нет секретов, данных игроков, баз и логов. Все секреты читаются из переменных окружения (см. `.env.example`).

## Ссылки

- Game: https://lands.crownville.online

## Статус

Это срез живой боевой игры. Изменения автопилота и разработчиков игры синхронизируются сюда раз в сутки настоящими изменениями кода.

## Лицензия

Все права защищены (см. `LICENSE`).
