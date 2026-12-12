<p align="center">
  <img src="public/largeIcon.png" width="120" height="120" alt="Логотип HearthNG" />
</p>

<h1 align="center">HearthNG для LG webOS</h1>

<p align="center">
  <b>Современный, ультрабыстрый и лаконичный домашний экран (лаунчер) для смарт-телевизоров LG webOS</b><br>
  Создан для чистого чёрного цвета на OLED, мгновенного отклика, индикации активного HDMI и полного контроля над аппаратной частью ТВ.
</p>

<p align="center">
  <a href="https://github.com/emoorpheus/HearthNG/releases/latest"><img src="https://img.shields.io/github/v/release/emoorpheus/HearthNG?style=flat-square&color=10B981" alt="Последний релиз" /></a>
  <img src="https://img.shields.io/badge/webOS-3.x%20--%2025%2B-brightgreen.svg?style=flat-square" alt="Поддерживаемые webOS" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/лицензия-MIT-blue.svg?style=flat-square" alt="Лицензия" /></a>
  <img src="https://img.shields.io/badge/язык-Русский%20%7C%20English-orange.svg?style=flat-square" alt="Языки" />
</p>

<p align="center">
  <a href="README.md"><b>🇬🇧 Read documentation in English</b></a>
</p>

---

## 🌟 О проекте

**HearthNG** — это глубоко модернизированный независимый форк лаунчера [Hearth for webOS](https://github.com/rudra-avatar/Hearth), созданный для освобождения смарт-телевизоров LG от перегруженного, медлительного и переполненного рекламой стандартного интерфейса.

В то время как заводской LG Home навязывает спонсорские баннеры, трейлеры с автовоспроизведением и бесконечные ряды рекомендаций, HearthNG обеспечивает мгновенный старт, плавные 60/120 кадров в секунду, аккуратный виджет часов и погоды, а также удобный однострочный список приложений — с полным управлением как кнопками пульта, так и курсором Magic Remote.

<p align="center">
  <img src="docs/screenshots/ru/hero.png" width="90%" alt="Главный экран HearthNG (OLED Black)" />
  <br>
  <i>Главный экран в режиме True Black (#000000) OLED: виджет часов и погоды и однострочная лента приложений</i>
</p>

---

## ✨ Ключевые особенности и инновации

### 1. Устранение состояния гонки при старте webOS 24/25 (`Помощник 18-ng8`)
В современных версиях webOS (webOS 24 и 25 на линейках OLED C4, G4, M5 и др.) стандартный LG Home был перенесён в изолированный фоновый Flutter-процесс (`flutter-client -i com.webos.app.home`). На оригинальном Hearth это вызывало критический баг: при включении ТВ и немедленном запуске приложения системный демон SAM (`LAUNCH_LASTAPP`) в фоне вызывал LG Home, который затем принудительно перекрывал активное приложение пользователя и аварийно закрывал его.

В HearthNG реализована новая архитектура **Помощника 18-ng8**:
- **`boot_freeze_monitor`**: Замораживает процесс `flutter-client` точечным сигналом `SIGSTOP` на этапе ранней загрузки ТВ до полной стабилизации системы.
- **`collision recovery`**: Непрерывно отслеживает фокус окон и мгновенно восстанавливает пользовательское приложение на передний план, если LG Home попытался перехватить экран.
- **Адаптивный опрос `empty_counts`**: Снижает нагрузку на процессор до нуля в режиме ожидания.
- **Сторожевой процесс (`guard.sh`)**: Автоматически перезапускает помощник в случае сбоя с безопасным аварийным выходом.

### 2. Светодиодный индикатор активного видеосигнала HDMI
<p align="center">
  <img src="docs/screenshots/hearthng-hdmi-indicator.png" width="85%" alt="Индикатор видеосигнала HDMI на Switch 2 и PS5" />
  <br>
  <i>Яркий зелёный индикатор активности на плитках HDMI с активным видеосигналом</i>
</p>

HearthNG опрашивает аппаратный статус портов External Input Manager (`com.webos.service.eim/getAllInputStatus`). Когда подключённая консоль (PlayStation 5, Nintendo Switch, Xbox) или ПК включены и передают активный видеосигнал, прямо на соответствующей плитке входа зажигается яркий **зелёный индикатор активности**.

> Вам больше не нужно переключаться на порт HDMI вслепую, чтобы проверить, проснулась ли консоль или компьютер.

### 3. Блокировка всплывающих окон обновления LG (для ТВ с Root)
<p align="center">
  <img src="docs/screenshots/ru/settings-noupdate.png" width="85%" alt="Блокировка обновления LG в настройках" />
  <br>
  <i>Переключатель блокировки OTA-обновлений LG в разделе Настройки → Система → Запуск ТВ</i>
</p>

Системные обновления прошивки от LG часто закрывают уязвимости root-доступа и ломают сервисы Homebrew Channel. В HearthNG встроен переключатель в один клик в разделе *Настройки &rarr; Система &rarr; Запуск ТВ*, который блокирует системный апдейтер `/usr/sbin/update`, гарантируя защиту от нежелательных OTA-обновлений при сохранении работы всех homebrew-компонентов.

### 4. Дизайн Pure OLED Black
Специальная калибровка под высококлассные OLED-экраны (серии LG OLED B/C/G/M, Mini-LED):
- Абсолютно чистый чёрный фон `#000000` без серых градиентов, шума и засветов.
- Максимальное отключение пикселей OLED: бесконечная контрастность, снижение энергопотребления ТВ и исключение риска выгорания матрицы.
- Аккуратная типографика и чёткие монохромные пиктограммы.

### 5. Защита курсора Magic Remote (Quiet Mode Guard)
Предотвращает случайное пробуждение скрытых рядов и мерцание интерфейса при непреднамеренном движении аэромыши в руках.

### 6. Масштабирование FitScale для компактных экранов
Динамическое масштабирование позволяет комфортно использовать HearthNG на телевизорах с разрешением ниже 1080p (720p и 768p) без искажения пропорций интерфейса.

### 7. Полная нативная русская и английская локализация
Интерфейс содержит качественный, профессиональный перевод всех настроек, подсказок, системных уведомлений и терминальных команд восстановления.

---

## 📺 Работа на реальном железе

Прямой снимок экрана с телевизора **LG OLED 65M59LA** (webOS 25) с активными сигналами HDMI на консолях Nintendo Switch 2 и PlayStation 5:

<p align="center">
  <img src="docs/screenshots/hearthng-tv-real.png" width="90%" alt="Скриншот с реального ТВ LG OLED 65M59LA webOS 25" />
  <br>
  <i>Живой снимок экрана с LG OLED 65M59LA (webOS 25) с активными индикаторами HDMI для Switch 2 и PS5</i>
</p>

---

## 📸 Внешний вид и варианты оформления

HearthNG легко настраивается под любой вкус:

<table align="center" width="100%">
  <tr>
    <td width="50%" align="center"><b>Минималистичный OLED Black</b></td>
    <td width="50%" align="center"><b>Живые обои и градиенты</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/ru/dark-mono.png" width="100%" alt="OLED Black Minimal" /></td>
    <td align="center"><img src="docs/screenshots/ru/wallpaper.png" width="100%" alt="Aurora Wallpaper" /></td>
  </tr>
  <tr>
    <td align="center"><i>Чистый #000 и монохромные значки</i></td>
    <td align="center"><i>25 встроенных фото, слайдшоу с USB, градиенты</i></td>
  </tr>
  <tr>
    <td width="50%" align="center"><b>Тихий режим (только часы и дата)</b></td>
    <td width="50%" align="center"><b>Панель недавних приложений</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/ru/quiet-mode.png" width="100%" alt="Quiet Mode" /></td>
    <td align="center"><img src="docs/screenshots/ru/recents.png" width="100%" alt="Recent Apps" /></td>
  </tr>
  <tr>
    <td align="center"><i>Скрытие плиток при бездействии для защиты OLED</i></td>
    <td align="center"><i>Быстрое переключение с кнопкой «Закрыть все»</i></td>
  </tr>
</table>

---

## 🎛️ Меню настроек и управление

Все параметры удобно настраиваются прямо с пульта ДУ:

<table align="center" width="100%">
  <tr>
    <td width="50%" align="center"><b>Управление приложениями и входами</b></td>
    <td width="50%" align="center"><b>Внешний вид, темы и шрифты</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/ru/settings-apps.png" width="100%" alt="Settings Apps" /></td>
    <td align="center"><img src="docs/screenshots/ru/settings-look.png" width="100%" alt="Settings Look" /></td>
  </tr>
  <tr>
    <td align="center"><i>Сортировка, скрытие, избранное, переименование</i></td>
    <td align="center"><i>Темы, форма плиток, отступы, шрифты часов</i></td>
  </tr>
  <tr>
    <td width="50%" align="center"><b>Виджет часов и погоды</b></td>
    <td width="50%" align="center"><b>Системные опции и Root</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/ru/settings-widget.png" width="100%" alt="Settings Widget" /></td>
    <td align="center"><img src="docs/screenshots/ru/settings-system-expanded.png" width="100%" alt="Settings System" /></td>
  </tr>
  <tr>
    <td align="center"><i>Формат времени, тень, прогноз погоды онлайн</i></td>
    <td align="center"><i>Замена LG Home, блокировка обновлений, автозапуск</i></td>
  </tr>
</table>

---

## 🧩 Таблица совместимости

HearthNG поддерживает всю линейку webOS от ранних моделей до новейших флагманов:

| Платформа | Модели ТВ | Лаунчер | Замена LG Home | Индикатор HDMI | Блокировка OTA |
|---|---|:---:|:---:|:---:|:---:|
| **webOS 24 / 25+** | LG OLED B4, C4, G4, M4, B5, C5, G5, M5 | :white_check_mark: | :white_check_mark: *(Helper 18-ng8)* | :white_check_mark: | :white_check_mark: |
| **webOS 22 / 23** | LG OLED C2, G2, C3, G3, линейка QNED | :white_check_mark: | :white_check_mark: | :white_check_mark: | :white_check_mark: |
| **webOS 5.x / 6.x** | LG OLED CX, GX, C1, G1 (2020–2021) | :white_check_mark: | :white_check_mark: | :white_check_mark: | :white_check_mark: |
| **webOS 3.x / 4.x** | Старые модели webOS (Chromium 38/53) | :white_check_mark: *(ES5 полифил)* | :white_check_mark: *(SAM/bootd)* | :white_check_mark: | :white_check_mark: |

> [!NOTE]
> Таблица показывает, что поддерживается по замыслу кода. Сам HearthNG проверен **только на одном ТВ** (LG OLED65M59LA, webOS 25); отчёты по другим моделям относятся к исходному проекту Hearth, см. [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md).

*Примечание: Базовый функционал лаунчера работает абсолютно на всех ТВ (включая телевизоры без root через режим разработчика Developer Mode). Системные функции перехвата кнопки Home, автозапуска и блокировки обновлений требуют root-прав через Homebrew Channel.*

---

## 🚀 Установка на телевизор

### Способ 1: webOS Dev Manager (рекомендуется)
1. Скачайте свежий пакет `com.hearthng.launcher_<version>_all.ipk` со страницы [Релизов](https://github.com/emoorpheus/HearthNG/releases/latest).
2. Запустите [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop) на ПК или Mac.
3. Нажмите кнопку **Install**, выберите `.ipk` файл и дождитесь завершения установки.

### Способ 2: Через консоль по SSH
На телевизоре с root или через Developer Mode:

```bash
# Копируем пакет на телевизор
scp com.hearthng.launcher_<version>_all.ipk root@<IP_ТЕЛЕВИЗОРА>:/tmp/

# Подключаемся по SSH и выполняем установку через системный сервис
ssh root@<IP_ТЕЛЕВИЗОРА>
luna-send -w 60000 -i luna://com.webos.appInstallService/dev/install \
  '{"id":"com.ares.defaultName","ipkUrl":"/tmp/com.hearthng.launcher_<version>_all.ipk","subscribe":true}'
```

---

## 🛟 Аварийное восстановление (SSH)

Если после экспериментов с перехватом экрана что-то пошло не так, вы всегда можете мгновенно вернуть стандартное поведение ТВ по SSH:

```bash
# Аварийная остановка: завершает помощник, сторож и размораживает стандартный LG Home
sh /media/developer/launcher-homehook/stop.sh

# Возобновление работы помощника HearthNG
sh /media/developer/launcher-homehook/stop.sh resume
```

---

## 🎮 Если пульт перестал отвечать

Если пульт перестал отвечать, восстанавливайте работу пошагово. Переходите к следующему шагу, только если предыдущий не помог.

1. **Перезагрузите ТВ.** Отключите телевизор от розетки на 30 секунд, затем включите снова.
2. **Удалите стартовые ссылки.** Подключитесь к ТВ как `root` и выполните по очереди эти две команды:

```bash
sh /media/developer/launcher-remap/apply.sh off
rm -f /var/lib/webosbrew/init.d/47-launcher-remap /var/lib/webosbrew/init.d/48-launcher-homehook /var/lib/webosbrew/init.d/49-launcher-homekey
```

3. **Только если вы также используете приложение Input Hook:**

```bash
rm -f /var/lib/webosbrew/init.d/inputhook
rm -f /home/root/.config/lginputhook/keybinds.json
```

Затем снова перезагрузите телевизор.

---

## 🛠️ Сборка из исходного кода

```bash
# Клонирование репозитория
git clone https://github.com/emoorpheus/HearthNG.git
cd HearthNG

# Установка зависимостей
npm install

# Запуск локального dev-сервера с mock-окружением
npm run dev

# Прогон полного набора тестов (см. scripts/test-*)
npm test

# Сборка production-билда и упаковка IPK
npm run build
npm run package
```

Готовые пакеты появятся в `build/` (лаунчер) и `build/toast/` (уведомления):
- `com.hearthng.launcher_<version>_all.ipk`
- `com.hearthng.toast_<version>_all.ipk`

---

## 📜 Авторы, благодарности и лицензия

- **Автор HearthNG**: [emoorpheus](https://github.com/emoorpheus) — архитектура Next-Gen, фикс состояния гонки webOS 24/25 (`18-ng5`), светодиодный индикатор активного видеосигнала HDMI, блокировка обновлений LG, калибровка чистого OLED Black, полная русская локализация.
- **Оригинальный проект Hearth**: [rudra-avatar](https://github.com/rudra-avatar/Hearth) и контрибьюторы апстрима.
- **Основа**: Исторически основано на `partridgeworks/webos-launcher`.
- Распространяется под свободной лицензией **MIT License**. Подробности в файле [LICENSE](LICENSE).
