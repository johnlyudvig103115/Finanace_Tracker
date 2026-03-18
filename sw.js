/* ============================================================
   FINANCE TRACKER — SERVICE WORKER
   Стратегия: Cache First (офлайн-приоритет)
   
   Принцип работы:
   1. При установке — кэшируем все статические файлы приложения
   2. При запросе — сначала ищем в кэше, если нет — идём в сеть
   3. При обновлении — удаляем старый кэш, устанавливаем новый
   ============================================================ */

'use strict';

/* ---------- Конфигурация ---------- */

// Версия кэша. Измени эту строку при обновлении приложения —
// Service Worker автоматически удалит старый кэш и загрузит новый.
const CACHE_NAME = 'finance-tracker-v1';

// Список файлов для кэширования при установке.
// Все эти файлы будут доступны офлайн.
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
];


/* ============================================================
   СОБЫТИЕ: install
   Срабатывает один раз при первой регистрации SW.
   Кэшируем все статические файлы приложения.
   ============================================================ */
self.addEventListener('install', (event) => {
  console.log('[SW] Установка, версия кэша:', CACHE_NAME);

  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('[SW] Кэшируем статику...');
        // addAll() — атомарная операция: если хоть один файл не загрузится,
        // установка SW провалится. Это гарантирует полный офлайн-набор.
        return cache.addAll(ASSETS_TO_CACHE);
      })
      .then(() => {
        console.log('[SW] Все файлы закэшированы');
        // skipWaiting() — активируем SW немедленно, не ждём закр��тия вкладок
        return self.skipWaiting();
      })
      .catch((err) => {
        console.error('[SW] Ошибка кэширования при установке:', err);
      })
  );
});


/* ============================================================
   СОБЫТИЕ: activate
   Срабатывает после установки (и после skipWaiting).
   Удаляем устаревшие версии кэша.
   ============================================================ */
self.addEventListener('activate', (event) => {
  console.log('[SW] Активация, версия кэша:', CACHE_NAME);

  event.waitUntil(
    caches.keys()
      .then((cacheNames) => {
        // Удаляем все кэши, кроме текущего
        const deletePromises = cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => {
            console.log('[SW] Удаляем устаревший кэш:', name);
            return caches.delete(name);
          });
        return Promise.all(deletePromises);
      })
      .then(() => {
        // clients.claim() — берём контроль над всеми открытыми вкладками
        // без необходимости их перезагружать
        return self.clients.claim();
      })
  );
});


/* ============================================================
   СОБЫТИЕ: fetch
   Перехватывает все сетевые запросы.
   Стратегия: Cache First → Network Fallback
   
   Порядок:
   1. Ищем ответ в кэше
   2. Если нашли — возвращаем из кэша (быстро, работает офлайн)
   3. Если не нашли — идём в сеть
   4. Успешный сетевой ответ сохраняем в кэш для будущих запросов
   ============================================================ */
self.addEventListener('fetch', (event) => {
  // Обрабатываем только GET-запросы
  // POST/PUT/DELETE (например, будущий API) пропускаем напрямую
  if (event.request.method !== 'GET') return;

  // Пропускаем запросы к chrome-extension и другим не-http схемам
  const url = new URL(event.request.url);
  if (!url.protocol.startsWith('http')) return;

  event.respondWith(
    caches.match(event.request)
      .then((cachedResponse) => {
        // Нашли в кэше — возвращаем немедленно
        if (cachedResponse) {
          return cachedResponse;
        }

        // Не нашли в кэше — идём в сеть
        return fetch(event.request)
          .then((networkResponse) => {
            // Проверяем, что ответ валидный
            if (
              !networkResponse ||
              networkResponse.status !== 200 ||
              networkResponse.type === 'error'
            ) {
              return networkResponse;
            }

            // Клонируем ответ: тело Response можно прочитать только один раз,
            // поэтому од��н клон отдаём браузеру, второй сохраняем в кэш
            const responseToCache = networkResponse.clone();

            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });

            return networkResponse;
          })
          .catch(() => {
            // Сеть недоступна и файла нет в кэше.
            // Для HTML-страниц возвращаем главную страницу из кэша
            // (важно для навигации в офлайн-режиме)
            if (event.request.destination === 'document') {
              return caches.match('./index.html');
            }
            // Для остальных ресурсов — ничего не возвращаем
            return new Response('', { status: 503, statusText: 'Offline' });
          });
      })
  );
});


/* ============================================================
   СОБЫТИЕ: message
   Позволяет приложению общаться с Service Worker.
   Например, принудительно обновить кэш.
   ============================================================ */
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    // Принудительная активация нового SW (используется при обновлении)
    self.skipWaiting();
  }
});
