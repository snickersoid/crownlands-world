// Точка входа: сначала профиль аккаунта (общий прогресс на всех устройствах), потом сама игра —
// модули игры читают localStorage при старте, поэтому профиль должен быть применён до их загрузки.
import './alt-char';   // Дрон 13.11: второй персонаж (до всех модулей, читающих id из Telegram)
import './signed-fetch';
import { initSoftUpdate } from './soft-update';   // CE-UX: мягкое обновление
setTimeout(() => initSoftUpdate(), 20000);   // 31.10.2026: подпись запросов мира (заголовок x-tg-init)
import { initProfileSync } from './profile-sync';
import './emoji-icons';   // Олег 13.10 (15): эмодзи интерфейса показываются значками «Ампир»
import './environment/quality';
import { i18nReady } from './i18n';
import { domI18nReady } from './dom-i18n';   // Claude 21.10: язык: перевод русских строк из кода + переключатель в ⚙️
import './audio/sfx';
import { attachLoadBar } from './load-bar';


void Promise.allSettled([initProfileSync(), i18nReady, domI18nReady]).finally(() => { void Promise.resolve().finally(() => { attachLoadBar(null, document.getElementById('preloader')); void import('./main'); }); });
