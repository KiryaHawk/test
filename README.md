# Хакатон

Рабочий репозиторий проекта «Хакатон». Цели задач, зависимости и итоги приёмки ведутся в пространстве.

- [Пространство «Хакатон»](https://chatgpt.com/space/page_6b1f6f47cb1c819184a12080af21d2ae)
- [Продакт — головной чат](https://chatgpt.com/c/6b1f6b39-5890-83ed-83d1-e2b4eb8a17f3)
- [План и решения](https://chatgpt.com/space/page_3fd07eef6bd081918185dce935ea3c58)
- [Промпты для Codex](https://chatgpt.com/space/page_c066aeae0810819187b5b706c1ab18b2)
- [Правила для Codex](AGENTS.md)

## Как начать

[Карта проекта](docs/map.html) · [Запуск в Cloud](docs/cloud.md) · [База знаний и граф](docs/knowledge.md)

Для интерактивной карты открой `docs/map.html` из рабочей копии в браузере или скачай файл с GitHub. Карта работает без сервера. Статусы проверяй по ссылкам на план и GitHub.

Открой [порядок работы](docs/workflow.md). Если доступен только репозиторий, там есть шаблон поручения и пример. Обычная база — `main`.

```sh
git status --short --branch
git log -1 --oneline
python3 scripts/check.py
python3 -m unittest discover -s tests -v
```

Проверка требует только Python 3.9+ и работает без сети. Она проверяет структуру инструкций, ссылки на файлы и описание навыков. При ошибке команда указывает, что исправить.

## Навыки проекта

| Этап | Навык | Результат |
| --- | --- | --- |
| Координация | [hackathon-coordinate](.agents/skills/hackathon-coordinate/SKILL.md) | Распределение, интеграция и итоговая демонстрация |
| Подготовка | [hackathon-prepare](.agents/skills/hackathon-prepare/SKILL.md) | Поручение с границами и критериями |
| Выполнение | [hackathon-deliver](.agents/skills/hackathon-deliver/SKILL.md) | Изменение, проверки и PR |
| Приёмка | [hackathon-review](.agents/skills/hackathon-review/SKILL.md) | Вывод по каждому критерию для конкретной версии |

## Запуск приложения

Стек и команды приложения пока не определены. При добавлении первого рабочего сценария укажи здесь версии инструментов, установку зависимостей, настройку окружения, запуск и проверку результата с чистой копии.
