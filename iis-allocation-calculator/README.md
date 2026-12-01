# Калькулятор ИИС-3

Рабочие адреса:

- https://grarse.github.io/team-projects/iis-allocation-calculator/
- https://workspace.api43.ru/project/iis-allocation-calculator/

После каждой доработки публикуем одну версию на обе площадки.
Проверка расчётов: `node --test iis-allocation-calculator/model.test.cjs`.
После проверки интерфейса и коммита на main запуск из корня репозитория:

```powershell
./scripts/publish-iis.ps1
```

Команда использует локальный проект cheap_API, проверяет GitHub Pages,
публикует на api43 и сверяет четыре файла на обеих площадках.
SSH-ключ и реквизиты резервного хранилища в репозиторий не входят.
Подробный порядок публикации хранится в cheap_API/deploy/workspace-sites/README.md.
