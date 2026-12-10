# API первой части

> Part two is now implemented. See [Lending API](LENDING_API.md) and [Final demo](FINAL_DEMO.md) for the current behavior. The original part-one notes below are retained as development history.


Все запросы изменения данных используют `Content-Type: application/json`. Вход создаёт HttpOnly cookie `borrowbox_session`. Клиент отправляет cookie автоматически при обращении к тому же серверу. Чужие origin для изменений запрещены.

## Аккаунты

| Метод | Путь | Назначение |
| --- | --- | --- |
| GET | /api/me | Текущий пользователь либо `{ "user": null }` |
| POST | /api/auth/register | Регистрация: name, email, password |
| POST | /api/auth/login | Вход: email, password |
| POST | /api/auth/logout | Завершить текущую сессию |
| PATCH | /api/me | Изменить name и bio текущего пользователя |

Ответ пользователя содержит `id`, `name`, `email`, `bio`, `role`. Email возвращается только в ответах текущего аккаунта. Каталог содержит имя владельца, но не его почту или хеш пароля.

## Каталог

| Метод | Путь | Назначение |
| --- | --- | --- |
| GET | /api/meta | Категории, места, состояния и флаги модулей |
| GET | /api/items | Опубликованные вещи |
| GET | /api/items/:id | Одна вещь; приостановленную видит только её владелец |
| GET | /api/my/items | Свои объявления, включая приостановленные |
| POST | /api/items | Создать объявление |
| PATCH | /api/items/:id | Изменить своё объявление либо его active |
| GET | /api/search?q=... | Подходящие категории и места |
| GET | /media/:id | Фотография опубликованной вещи либо своей приостановленной |

Списки поддерживают `q`, `category`, `location`, `condition`, `sort` и `page`. Значения `sort`: `newest` и `title`. Размер страницы: 8. Поиск вещей проверяет название, описание, категорию и место. Регистр русских букв учитывается через JavaScript `toLowerCase`.

Пример списка:

```json
{ "items": [], "total": 0, "page": 1, "page_size": 8 }
```

Пример создания:

```json
{
  "title": "Scientific calculator",
  "description": "A scientific calculator with its protective cover.",
  "category_id": 1,
  "location_id": 3,
  "condition": "good",
  "max_days": 3
}
```

`condition`: `like_new`, `good` или `used`. Название: 3–90 символов, описание: 15–1500, срок: целое число 1–30. `owner_id` определяется сессией. При PATCH можно передать только изменяемые поля; пропущенные сохраняются. `active` принимает JSON boolean.

Необязательное `imageData`: строка Data URL `data:image/png;base64,...` (также JPG и WebP). Размер исходных байтов до 2 000 000. При PATCH отсутствие поля сохраняет фото; `null` удаляет текущее фото. SVG и файлы с неверной сигнатурой отклоняются.

## Избранное

| Метод | Путь | Назначение |
| --- | --- | --- |
| GET | /api/favorites | Избранное текущего пользователя |
| PUT | /api/favorites/:id | Сохранить опубликованную вещь; повтор безопасен |
| DELETE | /api/favorites/:id | Убрать опубликованную вещь из избранного |

## Ошибки

```json
{ "error": "sign_in_required" }
```

Код переводится в `public/js/i18n.js`. Основные статусы: 400 для неверных полей, 401 для отсутствия входа, 403 для чужого объявления или origin, 404 для отсутствующей записи, 409 для занятой почты, 413 для большого изображения, 429 для ограничения попыток входа.

Бронирования, отзывы, уведомления и административные API относятся ко второй части и пока возвращают 404.
