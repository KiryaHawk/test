# Ритм v3 · Быстрый запуск

## Основная версия для Windows

[Скачать V3-offline.zip](https://github.com/KiryaHawk/test/raw/refs/heads/codex/hk-016-portable/download/V3-offline.zip) · 439 КБ. Структура папок как у v2. Распакуйте целиком и запустите **start.cmd**. Ручные тесты и вопросы в **docs/TESTS.txt**, входные файлы в **wfm-node/examples/acceptance**. Всё уже внутри архива.

## Минимальный комплект из двух файлов

[Скачать приложение, 355 КБ](https://github.com/KiryaHawk/test/raw/refs/heads/codex/hk-016-portable/download/Ritm-v3-Start.zip) · [Скачать проверки, 6 КБ](https://github.com/KiryaHawk/test/raw/refs/heads/codex/hk-016-portable/download/Ritm-v3-Tests.zip) · [Прочитать вопросы и ожидания](TESTS.txt)

Для запуска нужен только первый архив и Node.js 20 или новее. Если GitHub показывает страницу ZIP, нажмите **Download raw file**.

1. Остановите прежний сервер сочетанием Ctrl+C. Сохраните рабочие данные перед закрытием.
2. Извлеките оба файла в одну папку и откройте **start.cmd**. Оставьте терминал открытым.
3. Если браузер не открылся, перейдите на http://127.0.0.1:3000. Можно также запустить из папки командой `node ritm.mjs`.
4. Для проверки распакуйте второй архив и откройте 00-TESTS.txt. У каждого из трёх участников свой сценарий. Каждый работает в отдельной вкладке.

Приложение собрано из [версии 85a5135](https://github.com/KiryaHawk/test/commit/85a51350950dd674f617d1afa1f41b404be0c0b4). В ritm.mjs встроены стили, шрифты, лицензии, React и демонстрационные данные. При переходе на новую версию скачайте свежий архив. Обновление Git для полной версии описано в [инструкции](../docs/WFM-SETUP.md).
