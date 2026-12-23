FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
# VGEAR 11.11: + vgear.mjs («Доспех Странника»)
# BRAIN-1a «Путь мозга»: + hero-brain.mjs (комментарий только отдельной строкой: «#» в середине строки COPY — это источник копирования)
# BRAIN-2a «Зеркало сумки и журнал товара»: + goods-journal.mjs
# УЧЁБА 23.12: + hosts-learn.mjs
COPY hosts.mjs hosts-learn.mjs server.mjs crown-gold.mjs enemy-sim.mjs new-lands.mjs agents.mjs agents-wiki.mjs quests.mjs quests-geo.mjs clans.mjs twin.mjs twin-walkers.mjs slaves.mjs treasure.mjs guild.mjs raid.mjs wchat.mjs voice.mjs crown-econ.mjs shop-grades.mjs sg-shop.mjs sg-combat.mjs sg-land.mjs sg-merch.mjs merch-mkt.mjs imk.mjs isle-fold.mjs vgear.mjs surmag2.mjs oilrig.mjs hero-brain.mjs goods-journal.mjs prof-hist.mjs ./
# CE-CROWN Claude 03.11: экономика CROWN (выключена флагом в /data/crown-econ-config.json)
# Джарвис 17.10 (квесты): каталог и география квестов
COPY quests-data ./quests-data
# Джарвис 18.10 (рельеф): ядро и данные рельефа (проверка «слишком круто» при RELIEF_SRV=1)
COPY relief-core.mjs relief-srv.mjs ./
COPY relief ./relief
EXPOSE 3080
CMD ["node","server.mjs"]
