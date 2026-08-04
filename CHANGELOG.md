# Changelog

## 1.5.0 — 2026-08-04 · Доступность: 80 нарушений, найденных измерением

Единственное, что оставалось непроверенным и не требовало железа, — доступность.
Написал аудит (`tools/a11y.mjs`), который проверяет то, на что смотрят при
проверке в App Store и Google Play, — в настоящем браузере, на реальной сборке,
на всех экранах × два языка × две темы × три ширины. Первый прогон: **80
нарушений**. Сейчас 202 проверки проходят.

### Контраст: половина цифр на приборной панели была нечитаема
Замеры против фактического фона (с учётом наложения полупрозрачных слоёв, а не
объявленного цвета):

- `−7,5 А`, `+96 Вт` — **3,39:1** при норме 4,5:1. Это основные показания.
- Номера ячеек, силкскрин-подписи, метка протокола — **2,56:1**. На солнце в
  фургоне это просто не читается.
- Чипы уровня устройства — 4,20:1, счётчик замечаний — 2,86:1.

Лечится не «сделать всё темнее»: у каждого семантического цвета теперь **две
формы**. Обычный токен — это *заливка* (шина энергии, полоса заряда, подложка
чипа, иконка), а `-text` — тот же оттенок, доведённый до 4,5:1 **как текст**,
включая собственную 10%-подложку, из которой собраны все пилюли. Один цвет,
делающий обе работы, означал либо нечитаемые цифры, либо мутную панель. Так
панель остаётся насыщенной, а показания — читаемыми. Значения не подобраны на
глаз, а решены численно против худшего фона, на котором цвет встречается.

Тёмная тема прошла почти сама — яркое на тёмном обычно проходит; правки
понадобились только серым уровням и синему.

Отдельно: в тёмно-синем «герое» правка нужна была обратная. Читаемый на белом
тёмно-зелёный там исчез бы, поэтому показания в герое сохраняют яркую заливку —
контекст решает, какая форма правильная.

### Цели нажатия: 44 × 44
Шестерёнка настроек была 32 × 32, кнопка «назад» 36 × 36, переключатель
44 × 24, шаговые кнопки 44 × 36. В движущемся фургоне это промахи.

Компактность приборной панели — осознанное решение, и раздувать шестерёнку до
44 px значило бы испортить её. Вместо этого утилита `.tap` расширяет **область
нажатия** невидимым центрированным слоем, не трогая саму кнопку: пластина
остаётся маленькой, палец получает всю площадь.

Проверяется это **не наличием класса, а попаданием**: аудит опрашивает
`elementFromPoint` в четырёх углах квадрата 44 × 44. Класс — не доказательство,
что слой работает, и такой опрос ловит то, чего проверка класса не поймает: два
расширенных слоя, наложившихся друг на друга, где один молча крадёт нажатия
другого.

### Два ложных срабатывания, которые я убрал из аудита, а не из приложения
- **Элемент ниже сгиба.** `elementFromPoint` работает в координатах экрана, и
  кнопка за пределами видимой области опрашивалась в точке, где находится
  панель вкладок. Теперь перед опросом элемент прокручивается в вид — что
  заодно оставляет проверку честной в обратную сторону: кнопка, остающаяся под
  панелью *после* прокрутки, действительно недостижима.
- **Отключённый элемент.** У кнопки «Откатить» без резервной копии области
  нажатия нет по определению, и руководства её освобождают.

Разбирать эти два случая пришлось до конца — иначе я бы «чинил» то, что не
сломано, и пропустил бы то, что сломано.

### Проверка
`npm run a11y` — 202 проверки: цели нажатия, контраст AA в обеих темах,
доступное имя у каждого элемента управления, иерархия заголовков, видимость
фокуса с клавиатуры. 300 модульных тестов и 208 функциональных проверок
проходят без изменений — палитра поменялась, поведение нет.

## 1.4.0 — 2026-08-04 · Живые устройства: подключение, добавление, забывание

Слой BLE перестал быть только библиотекой. Устройство теперь можно найти,
добавить, увидеть состояние его связи и забыть — и всё это, не соврав ни разу
о том, чего приложение не знает.

### Найдено при проверке
Три настоящих дефекта, каждый нашёлся не в голове, а в прогоне.

**Модальное окно закрывало 358×100 px вместо экрана.** Анимация появления
экрана (`.stagger > *`) заканчивается на `transform: none` — но *вычисленное*
значение это `matrix(1, 0, 0, 1, 0, 0)`, единичная матрица. Она всё равно
создаёт содержащий блок для `position: fixed`. Диалог, открытый изнутри
анимированного блока, получал его размеры: большая часть страницы оставалась
незатемнённой и кликабельной за «модальным» окном. Лечится не подбором
z-index, а порталом в `document.body` — теперь ни один вызывающий код не может
вернуть эту ошибку. Ловится двумя проверками: структурной в jsdom (диалог не
внутри `main`) и геометрической в браузере (затемнение ≥ размера окна).

**После «забыть последнее устройство» перезапуск вернул бы симуляцию.**
На телефоне это означало бы: пользователь удалил своё единственное устройство,
открыл приложение заново — и увидел четыре чужих. Демо-флот теперь строго
браузерная вещь: `restorePairedFleet({ allowDemoFleet })`, и на нативной
сборке пустой реестр остаётся пустым.

**Кнопка подтверждения совпадала с кнопкой-триггером.** В русском и «забыть
устройство», и подтверждение в диалоге назывались одинаково — «Забыть
устройство». Подтверждение разрушающего действия не должно быть неотличимо от
своего же вызова. Стало «Забыть».

Отдельно: тест обратной задержки ожидал четыре интервала `[1000, 2000, 4000,
8000]` при лимите в четыре попытки — до потолка дело просто не доходило. Дефект
теста, не кода; ограничение поднято до шести попыток, и теперь потолок виден
дважды подряд.

### Подключение
- `core/ble/connection.ts` — жизненный цикл связи одного устройства:
  `disconnected → connecting → connected → reconnecting → failed`,
  экспоненциальная задержка с джиттером ±25%, потолок, лимит попыток.
  **Осознанное отключение окончательно** — приложение не воюет с владельцем.
  Таймеры и `Connector` внедряются, поэтому все пути, включая те, что бывают
  только при сбоях железа, проходимы в тесте. 17 тестов.
- `src/state/connections.ts` — реестр соединений на всё приложение. Держит
  `FleetDevice.connected` в согласии с радио, чтобы ни один экран не следил за
  связью сам. **Молчит, пока радио не установлено**: в браузере нет связи,
  которую можно описывать, и «Восстанавливаем связь…» о симуляции было бы
  выдумкой. 8 тестов.
- `src/ble/connector.ts` — `Connector` поверх плагина Capacitor.
- `src/ble/live.ts` — единственное место, где внедряются оба шва (коннектор и
  фабрика транспорта). Вызывается сканером после подтверждения живого стека,
  никогда при запуске: инициализация стека — это и есть запрос разрешения в iOS.

### Добавление и забывание
- `src/state/pairedFleet.ts` — связь между хранилищем спаренных устройств и
  реестром. Первое реальное устройство **заменяет** симуляцию, а не встаёт
  рядом с ней. 13 тестов.
- `src/screens/parts/PairSheet.tsx` — диалог добавления. Спрашивает только то,
  чего не может узнать: пакет, говорящий на JBD/TDT/JK, — это батарея, и вопрос
  пропускается; Renogy продаёт и MPPT, и DC-DC по одному протоколу, поэтому там
  спросить обязательно — иначе профиль одного устройства оценивал бы другое.
  Химия и число ячеек спрашиваются потому, что задают пределы напряжения.
- `src/screens/Scanner.tsx` — два тела под одной оболочкой. На сборке с радио —
  настоящий поиск, добавление, повтор; поиск останавливается при уходе с экрана,
  потому что оставленное сканирование сажает ту самую батарею. В браузере —
  демонстрационный набор, **подписанный как демонстрационный**, с объяснением,
  почему радио недоступно.
- `src/screens/Device.tsx` — «Забыть устройство» с подтверждением; предлагается
  только для того, что пользователь действительно добавлял. Резервные копии
  сохраняются: устройство могут вернуть через пять минут после снятия клеммы.

### Состояние связи в интерфейсе
- `src/screens/parts/LinkStatus.tsx` — `LinkPill` для строки списка и
  `LinkPanel` с одним действием, которое сейчас имеет смысл: подключить,
  повторить, отключить. Отсчёт до следующей попытки **тикает** — метка,
  посчитанная один раз из `retryAt`, замерла бы на «через 8 с» и восемь секунд
  тихо врала.

### Мелочи, которые видно
- Подпись под именем устройства строится из того, что приложение действительно
  сохранило при добавлении (`LiFePO₄ · 4S`), а не остаётся пустой оттого, что
  каталог моделей знает только демо-устройства.
- `src/ble/scan.ts` — поиск можно прервать (`AbortSignal`).

### Проверка
300 модульных тестов (было 271), 208 функциональных проверок в браузере (было
182), 71 снимок экрана (было 59) — оба языка × обе темы, включая экраны
реального устройства и диалог подтверждения.

## 1.3.0 — 2026-08-01 · Динамический реестр устройств и честные пустые состояния

Подготовка к живым устройствам. Реестр перестал быть константой, появилась
память о спаренных устройствах — и вместе с этим обнаружился дефект, которого
раньше не могло быть: приложение с пустым реестром врало.

### Найдено при проверке
Пока реестр был константой из четырёх устройств, состояние «устройств нет» было
недостижимо, поэтому его никто не сторожил. Стоило реестру стать динамическим —
и первый живой пользователь, у которого фургон пуст, увидел бы:

- заряд **78%** и полную телеметрию симуляции — батарею, которой у него нет;
- диагностику с текстом **«Все настройки совпадают с рекомендованным
  профилем»** — при том, что проверять нечего;
- бейдж «Всё в порядке» над пустым списком.

Это ровно та же ошибка, что была с бэкапами и с демо-данными: приложение
утверждало то, чего не знает. Теперь пустой реестр показывает приглашение
добавить устройство, диагностика говорит «Пока нечего проверять», а список
устройств объясняет, что делать. Шесть тестов сторожат каждое из этих
утверждений отдельно.

### Реестр устройств
- `src/state/fleet.ts` — из модульной константы в наблюдаемое состояние
  (`getFleet` / `setFleet` / `addToFleet` / `removeFromFleet` /
  `updateFleetDevice` / `subscribeFleet`). Форма записи не изменилась, поэтому
  для всех экранов демо-фургон и реальный фургон — одно и то же.
- `src/state/useFleet.ts` — React-биндинг отдельно, чтобы `fleet.ts` оставался
  без React и годился для обычных модулей (стор настроек, вывод диагностики).
- `src/state/pairing.ts` — память о спаренных устройствах. Хранит только то, что
  сообщил пользователь или реклама устройства: идентификатор, имя, протокол,
  тип, химию и число ячеек. **Химия и число ячеек проходят валидацию при
  чтении**: они идут прямо в `settingRange()`, поэтому подправленная руками
  запись с `lto` вместо `lifepo4` расширила бы потолки напряжения, которыми
  ограничен ввод.
- `src/state/liveFleet.ts` — сборка записи реестра из спаренного устройства:
  какой адаптер настроек говорит с каким протоколом, какой профиль применять,
  где брать транспорт. Настройки предлагаются только там, где запись протокола
  действительно проверена — TDT и JK остаются read-only, Victron только вещает.
  Каждому устройству Renogy достаётся собственный экземпляр адаптера: он
  отслеживает, к какому регистру относится перечитывание, и общий на двоих
  перепутал бы ответы.

### Проверено
254 юнит-теста (+25: реестр, память о спаренных устройствах, сборка живой
записи, пустые состояния), 182 функциональные проверки в обоих языках.

Живой путь по-прежнему **не проверен на железе** — это следующий шаг: реальное
сканирование на экране поиска и жизненный цикл соединения.


## 1.2.0 — 2026-08-01 · Персистентные бэкапы, слой BLE, честный демо-режим

Три пункта из плана «что доделать»: устранено единственное место, где
приложение обещало больше, чем делает; нативная сборка получила всё нужное,
чтобы вообще увидеть устройства; написан и покрыт тестами транспортный слой BLE.

### Бэкапы переживают перезапуск
- `persistentBackupStore()` в `core/settings.ts` пишет снимки через минимальный
  интерфейс `KeyValueStorage`, поэтому `core` остаётся без DOM-зависимостей.
  Схема версионирована, история ограничена 10 снимками на устройство, всё
  прочитанное валидируется — правка localStorage руками не должна ронять запись
  в BMS.
- **Отказ хранилища не блокирует запись в устройство.** При переполнении квоты
  стор сбрасывает историю до одного снимка на устройство и повторяет попытку;
  если и это не удалось — работает в памяти и честно сообщает об этом через
  `durable`, а экран настроек показывает предупреждение вместо обещания отката.
- Снимок помечается датой, если он не сегодняшний: «14:32» на недельном снимке
  читается как свежий, а следующее нажатие его восстановит.
- Исправлено: `memoryBackupStore.latest()` вызывал `this.list` и ломался при
  деструктуризации — ровно так, как его потребляют хуки.

### Нативная сборка
- **Разрешения BLE.** Android: `BLUETOOTH_SCAN` с `neverForLocation`,
  `BLUETOOTH_CONNECT`, до-API-31 варианты и `ACCESS_FINE_LOCATION` с
  `maxSdkVersion=30` (на API 23–30 без неё сканирование не возвращает ничего),
  `uses-feature bluetooth_le required`. iOS: `NSBluetoothAlwaysUsageDescription`
  с конкретной формулировкой плюс `InfoPlist.strings` для en и ru.
- **Иконки и splash** больше не стандартные от Capacitor: `tools/render-icons.mjs`
  генерирует из одного SVG весь набор — web, пять плотностей Android (обычная,
  круглая, adaptive-foreground с учётом safe zone 72dp из 108dp), splash для 11
  конфигураций и iOS 1024×1024 без скругления (маску накладывает система).
- `values/colors.xml`: без него нативный хром брал дефолты Capacitor.

### Слой BLE
- `core/ble/gatt-transport.ts` — `Transport` поверх GATT: запись команды →
  сборка notify-чанков через ассемблер протокола → первый готовый фрейм.
  Написан против четырёхметодного интерфейса `GattPeripheral`, поэтому вся
  логика очереди, таймаутов и сборки фреймов проверяется без радио.
  Одна команда за раз (большинство прошивок BMS отвечают на последнюю
  полученную), дедлайн на каждый обмен, разблокировка протокола (TDT `HiLink`)
  перед первым опросом.
- `core/ble/uuid.ts` — нормализация UUID. Драйверы хранят короткие (`ff00`),
  все стеки требуют полные 128-битные; ошибка здесь не бросает исключение,
  характеристика просто не находится, и устройство выглядит мёртвым.
- `src/ble/` — реализация поверх плагина: `peripheral.ts`, `availability.ts`,
  `scan.ts` (результат сканирования → `detectProtocol`).
- **Исправлен скрытый баг:** `ProtocolDriver.feed` был одним сборщиком фреймов
  на весь драйвер, то есть два устройства одного протокола в одном фургоне
  затирали бы буферы друг друга. Заменён на фабрику `createAssembler()`.

### Честный демо-режим
До этого приложение в браузере показывало смоделированные показания, ничем не
отличая их от реальных: «В сети · 3 устройства» над числом 78%, которое не
принадлежит ничьей батарее. Теперь без Bluetooth бейдж говорит «Демо-данные», а
экран настроек объясняет, почему и что с этим делать.

`detectBle()` намеренно **не** вызывается при старте: он запускает
`BleClient.initialize()`, а это системный запрос разрешения на iOS. Просить
Bluetooth до того, как пользователь захотел что-то найти, — и невежливо, и
частая причина отказа в App Review.

### Граница честности
Транспортный слой написан и покрыт тестами, но **UI пока работает на
симуляции**: реестр устройств остаётся статическим, экран поиска не запускает
настоящее сканирование. Подключение живых устройств к экранам — следующий шаг,
и проверять его нужно на железе, а не в браузере.

### Проверено
229 юнит-тестов (+28: стор бэкапов, транспорт GATT, нормализация UUID,
разбор результатов сканирования), 182 функциональные проверки в обоих языках —
среди них полный цикл «запись → перезагрузка приложения → откат», который до
этого релиза был невозможен.


## 1.1.0 — 2026-08-01 · Полная двуязычность (RU/EN)

Продолжение 1.0.0. Функциональность сохранена целиком, переписан только слой
представления текста: приложение стало по-настоящему двуязычным, а вёрстка —
устойчивой к тому, что русские подписи на 30–60% длиннее английских.

### Локализация
- **Типизированный каталог сообщений без внешних зависимостей**
  (`src/i18n/{en,ru}.ts`). Сообщения — это объект строк и функций, а не поиск по
  строковым ключам: пропущенный перевод не доходит до пользователя в виде
  `??key??`, он ломает `tsc`. Парсера нет, поиск ключа в рантайме отсутствует.
- **Правила множественного числа живут в файле своего языка.** В русском три
  формы, и это знает только `ru.ts`: «1 устройство / 2 устройства / 5 устройств»,
  включая исключение 11–14 и согласование глагола («настройка отличается» /
  «настройки отличаются»).
- **Переведено всё пользовательское**: экраны, кнопки, диалоги, тосты, пустые
  состояния, состояния загрузки, подписи для скринридеров, описания графиков,
  названия и заметки профилей, все 29 названий настроек, тексты рисков, коды
  типов батарей и все 19 причин, по которым слой безопасности может отклонить
  запись.
- **Форматирование чисел зависит от языка.** В русском десятичный разделитель —
  запятая (13,31 В), и единицы измерения тоже переводятся: V→В, W→Вт, Ah→А·ч,
  kWh→кВт·ч, mV→мВ. Точность остаётся доменным решением и не меняется от языка.
- **Автоопределение языка устройства** с запасным вариантом на английский;
  явный выбор сохраняется. Язык применяется до первой отрисовки — `<html lang>`
  выставляет тот же скрипт, что и тему, поэтому вспышки английского нет.

### Добавлено
- **Экран настроек приложения** (`#/preferences`): выбор языка (авто / Русский /
  English), оформление (авто / светлое / тёмное) и раздел «О приложении» с
  честными формулировками о приватности и об обратимости любой записи. Прежний
  одиночный переключатель темы в шапке заменён шестерёнкой — тема стала одной
  настройкой из нескольких, а шапка вернулась к рассказу о батарее.
- 20 тестов локализации: покрытие каталогов доменными ключами, отсутствие
  английского в русском каталоге (обход дерева с вызовом функций), корректность
  русских форм множественного числа, локале-зависимое форматирование.
- Стенды `tools/shots.mjs` и `tools/verify.mjs` теперь прогоняют **оба языка**.
  175 функциональных проверок вместо 48, включая проверку на обрезанный текст и
  горизонтальное переполнение для каждого экрана на 320/390/768/1280 px в обеих
  локалях, автоопределение языка и переключение без перезагрузки.

### Исправлено
- **Тексты рисков в диагностике оставались английскими** — экран рендерил копию
  из `core`, а не перевод. Половина самого ценного экрана была не переведена.
- **Подписи оси графика «+207 W»** были захардкожены и не переводились.
- **`role="status"` на значении настройки** — это live-регион, из-за чего
  скринридер зачитывал значение при каждом нажатии степпера. Заменено на
  `role="group"`.
- Обрезалось «Двигатель з…» и «78% · +…»: значения-предложения и составные
  показания теперь переносятся на вторую строку вместо многоточия.
- «Диагностика» в таб-баре рвалась посреди слова на 320 px — подпись стала
  неразрывной с кеглем, зависящим от ширины экрана.
- Безопасный диапазон печатался как «3,400–3,650 В»; лишние нули убраны.
- Шапка диагностики: статусный бейдж переехал на отдельную строку — рядом с
  заголовком он сжимал подзаголовок в узкую колонку.

### Изменено
- Слой безопасности (`core/safety.ts`) теперь возвращает машиночитаемый `code` и
  параметры для каждой причины отказа. Английский `reason` сохранён для логов и
  вызывающих без каталога сообщений; 113 тестов `core` не тронуты.
- Реестр устройств больше не хранит английских строк: модель и предупреждения
  берутся из каталога по идентификатору.
- Вёрстка адаптирована под длинный текст: переносы вместо обрезки в списках,
  чипах и строках настроек; кнопки с длинными подписями тянутся по высоте;
  диалог подтверждения переносит пару «было → станет».

### Размер сборки
Входной чанк 55 → 86 kB (18,8 → 31,4 kB gzip): оба каталога попадают в него,
чтобы переключение языка было мгновенным и не требовало Suspense при первой
отрисовке. Это единственная цена двуязычности; разбиение по языкам сделало бы
первый рендер асинхронным ради ~12 kB.


## 1.0.0 — 2026-08-01 · Audit, rebuild, production-ready

A full engineering audit of 0.9 followed by a rebuild of the app layer. `core/`
(protocol drivers, safety layer, write pipeline, audit engine) was already sound
and is kept — its 106 tests still pass unchanged. Everything above it was
restructured.

### Fixed — bugs found in the audit
- **Expert settings layout was destroyed.** The factory-password warning banner
  was nested *inside* the backup card's flex row, so Expert mode rendered
  "Auto-backup before every write" squeezed into a one-word column with the
  Roll back button overlapping it. It is now its own block.
- **Renogy devices could never be detected.** `renogyDriver` was never added to
  `DRIVERS` in `core/detect.ts` — the driver, its settings adapter and its 11
  tests all shipped, but nothing ever asked it. Every protocol suite tested
  `driver.detect()` directly, which is why nothing caught it; `detect.test.ts`
  now tests through the registry.
- **Screens disagreed about device state.** Each screen built its own bench
  transport and its own backup store, so fixing a setting on the audit screen
  left the settings screen and the home badge stale — after fixing everything,
  the home screen still said "5 settings differ". One shared, reactive settings
  cache now backs every surface.
- **One device, three contradictory descriptions.** The Device screen said
  "TDT · Tier 1" while its Configure button opened the JBD write pipeline. The
  fleet is now described once, in `src/state/fleet.ts`.
- **Cell bars could not show an imbalance.** Bars were scaled across the full
  3.00–3.65 V chemistry range, so a 12 mV spread — the only thing the view
  exists to show — rendered as four identical bars. They now scale within the
  pack's own spread, with a floor so a balanced pack still reads as bars.
- **Undefined Tailwind classes.** `bg-card2` and `text-hull` did not exist, so
  the scanner's primary call-to-action rendered dark text on a blue fill.
- **Charts broke on edge cases.** `Sparkline` used a hardcoded gradient id, so
  two on one page collided; single-point and empty series produced `NaN` path
  data; `HourBars` clipped its peak badge off-canvas at the first and last hour
  and drew the now-marker outside the viewBox for an out-of-range index.
- **Modals were not dialogs.** No focus trap, no Escape, no scroll lock, no
  labelling — keyboard users could tab into the page behind the scrim.
- **Toasts were invisible to assistive tech** and their timers leaked on unmount.
- **A thrown render error white-screened the app** — there was no error boundary.
- Scanner's "Add all 4 to the helm" was hardcoded and shown before anything had
  been discovered; discovery is a real timed sequence now.
- The Devices tab always opened one hardcoded battery, leaving the shunt, MPPT
  and DC-DC unreachable.

### Added
- **Dark mode**, system-aware with a manual override, persisted, resolved before
  first paint. A helm app gets used at 2 a.m. in a dark van.
- **Health is a real destination** (its own tab with a live badge), not just a
  card that scrolls away.
- **Devices screen** — the whole fleet, with what VoltHelm can do with each.
- **Per-device routes** (`#/device/rover-40/settings`), so any device with a
  settings adapter is configurable, not just the battery. 0.9 hash links still
  resolve.
- **PWA manifest, app icons** (including maskable), apple-touch-icon, and a
  theme-colour that tracks the active theme.
- **59 new tests** (165 total): router, formatting, the shared settings store,
  the UI kit's accessibility contract, chart edge cases, and app-level routing.
- `tools/verify.mjs` — 48 functional checks against the real production build in
  Chromium: navigation, drill-in, read-only and offline devices, the Renogy
  settings screen, single-fix, keyboard focus and focus trapping, theme
  persistence, and horizontal-overflow checks at 320/390/768/1280 px.
- `tools/shots.mjs` — every screen and interactive state in both themes, plus a
  reduced-motion assertion that fails if entrance animation leaves content
  hidden. Any console error fails the run.

### Changed — design
- New visual language: marine/automotive **instrumentation**. Silkscreen legend
  labels, monospace for every measured value, an engraved deep-navy hero instead
  of the generic bright-blue gradient card.
- **Signature element: the energy bus rail.** A van's 12 V system *is* a busbar,
  so the hero draws it — three terminal lugs with current flowing along the rail
  segments at a speed proportional to the actual current. It replaces three
  numbers with arrows between them.
- Design tokens moved to CSS custom properties with light and dark values;
  Tailwind maps to them, so no component carries a hex literal.
- One orchestrated motion moment (a staggered entrance driven by a single
  custom property); everything else is 140–220 ms state transitions.
  `prefers-reduced-motion` is honoured globally, not per animation.
- Visible keyboard focus everywhere; responsive from 320 px to desktop, where
  the tab bar becomes a side rail and the helm flows into two columns.

### Changed — performance
- **Entry chunk 200 kB → 55 kB** (18.8 kB gzipped). Screens are code-split;
  React is a separate long-cache vendor chunk.
- **One telemetry interval for the whole app**, running only while something is
  subscribed. Previously each mounted screen ran its own 1.2 s interval, each
  re-allocating two 48-point history arrays per tick.
- Charts are memoised — their series are static, but the screens around them
  re-render 50 times a minute.
- The audit engine re-runs only when settings change, not on every tick.
- Space Grotesk was still being downloaded although nothing had referenced it
  since 0.4 — removed. `illustrations.tsx` (258 lines, retired dark palette) and
  the stale `check.mjs` probe (it looked for an SVG deleted in 0.6) are gone.

### Security / deploy
- Content-Security-Policy with no `script-src 'unsafe-inline'` — the theme boot
  script is an external file specifically so the policy can stay strict.
  `connect-src 'self'`: the app talks to Bluetooth devices, never to a server.
- Permissions-Policy denies camera, microphone and geolocation.
- Immutable caching for fingerprinted assets; `must-revalidate` for the shell.


## 0.9.0 — 2026-07-15
### Added
- **JK (Jikong) smart BMS driver** (`core/protocols/jk.ts`) — Tier 1, read: JK02 protocol over GATT ffe0/ffe1.
  Both layouts: JK02_32S (SW ≥ 11) and JK02_24S (SW < 11, −32 offset). Firmware-aware temp maps
  (3 sensors < v11, 4 sensors v11–13, 6 sensors ≥ v14). Full telemetry: pack V/A, SOC, SOH,
  cycles, design capacity, per-cell voltages (bitmask-derived count), balance current, MOSFET states,
  problem code (layout-specific 16-bit slice). Streaming assembler filters BLE-module "AT\r\n" noise
  and oversized ready-message tails. Device-info (0x03) parser: model/HW/SW/name/serial.
- **33 unit tests** (`core/__tests__/jk.test.ts` + `jk-dumps.ts`) on verbatim hex dumps from
  aiobmsble/BMS_BLE-HA: JK02_24S SW 10.08, JK02_32S SW 11.48, SW 15.38 (16S), SW 19.27 (8S · 314 Ah,
  active balancer 1.99 A). CRC, commands, detect (mfr 0x0B65/0x4B4A + JK-* names), assembler, parseFrames.
- **JkBmsArt** illustration (`src/illustrations.tsx`) — bare-board silhouette: finned heatsink,
  blue PCB, B−/P− terminals, per-cell balance harness that glows while balancing, status LED.
- LE helpers in `core/model.ts` (`i16le`, `u32le`, `i32le`) + `balanceCurrent`/`batteryHealth` fields.
### Notes
- JK write deferred by the safety layer: registers to be read-back-verified on real hardware first.
- Total suite: 106 tests green. No UI changes besides the illustration.


## 0.8.0 — 2026-07-14 · Phase 4: Renogy + profiles + audit
- `core/protocols/renogy.ts` — Renogy BT-1/BT-2 driver (Rover MPPT / DCC DC-DC), Tier 2, read+write. Modbus RTU over BLE (write ffd0/ffd1, notify fff0/fff1), CRC16/MODBUS pinned by golden frames generated with renogy-bt's own `crc16_modbus`; charging-info offsets per `RoverClient.parse_chargin_info`; E-register map (0xE002 capacity, 0xE004 battery type, 0xE005–0xE00A voltage setpoints, raw 0.1 V) verified against solarthing `RoverModbusSlave{Read,Write}.java`. Streaming assembler with resync; settings adapter does a GENUINE read-back re-read (func 0x03) — the 0x06 write echo is not trusted.
- Settings model: new `charging` group (boost / float / equalize / charge limit / OV threshold / boost return / battery type code); safety layer extended — hard ranges (12 V system) + setpoint ladder rules (float < boost ≤ limit − 0.2 < OV; equalize ≥ boost = lithium-safe "off"; boost return < float).
- `core/profiles.ts` — curated profiles (NOT AI): **LiFePO4 12 V BMS** (3.65/2.5 V cells, balance 3.4 V @ 30 mV, charge <0 °C forbidden) and **Renogy MPPT → LiFePO4** (user type, boost 14.4, equalize = boost, float 13.6) + DC-DC wiring advisory. Audit engine: deviation → severity (danger = outside chemistry walls / warn / info), plain-language "what happens if wrong" per setting, badge counts. `profileSelfCheck()` — every profile value must pass the safety layer (unit-tested).
- `core/bench-renogy.ts` — Modbus register bank speaking CRC-checked frames; preset = Rover left on the SEALED lead-acid factory profile (the exact real-world misconfiguration the audit catches).
- Audit screen (`#audit`): per-device findings with severity dot, was→recommended (mono), risk text, one-tap **Fix**; **Apply recommended profile** wizard — full was→will diff confirm → sequential writes through the safety pipeline (backup → validate → write → read-back) with live ✓/✕ per setting, two-pass so ladder rules settle in any order. Health-check card with badge on the home screen.
- JBD password change deferred honestly (same principle as TDT write): password registers not verifiable in public sources this session — shipped a factory-default (123456) warning banner in Expert settings instead; change lands after verification on the WattCycle bench.
- JBD `JBD_REGS` → `Partial<Record<SettingId,…>>` (charging ids belong to Renogy only).
- Tests: 56 → 73 (golden Modbus frames, charging-info parse, assembler split/resync, adapter e2e write/reject over bench, profile self-check, audit engine incl. danger/info paths, apply-profile e2e ending in a clean audit).
- Playwright: 5 new shots (helm health card, audit findings, wizard confirm, wizard done, all-good).

## 0.7.0 — 2026-07-14 · Phase 3: write & safety layer
- `core/safety.ts`: hard per-chemistry bounds (LiFePO4 / Li-ion / LTO) — cell 3.65/2.5 V walls for LiFePO4, charge-below-0°C forbidden; `settingRange()` feeds UI steppers so dangerous values physically cannot be entered; `validateWrite()` adds cross-field rules (OV/UV release hysteresis, balance-below-OVP, cycle ≤ design capacity).
- `core/settings.ts`: unified 22-setting model (protection / capacity / balance / temperature), snapshots, diff, `BackupStore`.
- JBD write — full, verified against OverkillSolar `JBD_REGISTER_MAP.md` + `sshoecraft/jbdtool`: factory mode enter/exit(+EEPROM save), all parameter registers (thresholds, capacity, balancing, temps; `dsgoc` stored negative — covered by test), MOSFET control reg 0xE1. `capabilities.write = true`.
- TDT write — honestly BLOCKED: registers not publicly documented (aiobmsble is read-only; forum "TDT-6022" is the rack ASCII protocol, not this BLE binary one). Guessing registers against a live BMS violates the safety layer. Added instead: verified `HiLink` unlock to char `0xFFFA` (required before polling) + capture plan on the WattCycle bench. Pipeline is protocol-agnostic and ready.
- `core/write-session.ts`: mandatory sequence auto-backup (full register sweep → snapshot) → validate → write → read-back verify; `rollbackTo()` replays a snapshot with per-register read-back.
- `core/bench-jbd.ts`: in-memory JBD register bank speaking real frames — powers unit tests AND the in-app settings screen until BLE lands.
- Settings screen (`#settings`, Device → Configure): Normal + Expert "all registers" (raw reg addresses shown), backup banner with Roll back, MOSFET toggles, critical writes gated by double-confirm dialog with was→will diff, read-back result toast. Steppers hard-clamped by `settingRange`.
- Tests: 36 → 56 (safety bounds, cross-field, golden JBD write frames incl. factory/MOSFET/negative dsgoc, decode round-trip, e2e write/rollback over bench transport).
- Playwright: 4 new shots (settings normal / expert / read-back toast / confirm dialog).

## 0.6.0 — 2026-07-14 · Van illustration removed
- Hero is now data-only per Олексий: gradient blue block with big SOC, net W + V/A chip, and Solar → Battery → Loads flow strip with arrows.
- vanart.tsx deleted; hero height 233px (was ~330), first data card visible higher on screen.

## 0.5.0 — 2026-07-14 · Realistic van render
- VanHero rebuilt as product-render: true VW Crafter 2E high-roof proportions (2.29:1 vs real 2.19:1), short bonnet, stepped windshield, high-roof curve.
- Lighting model via body clip-path: vertical paint gradient + horizontal light, rocker shading, white roofline highlight — no cartoon outlines.
- Glass with sky-to-dark gradient + reflection bands; big Crafter mirror.
- Steel 6-hole wheels with radial-gradient tires, lug holes, arch trims, dark wheelhouses.
- Detail pass: bonnet shut line, cowl, door seams (shadow+light pairs), beltline crease, headlight sliver, amber repeater, dark plastic bumpers, rear lamp, door handles, solar panel on brackets with lit edge, under-floor battery box with LED.
- Soft gaussian shadows (ground + per-wheel contact).
- Verified by 28-point pixel scan (view tool unavailable this session).

## 0.4.0 — 2026-07-14 · Light professional redesign (Homey-grade)
- Direction pivot per Олексий: cartoon-style dark SVG devices retired; clean light data-first UI.
- New tokens: bg #F2F4F8 / white cards + soft shadow / accent #2E7CF6 / solar #F6A609 / good #23A55A; Inter-first type, JetBrains Mono for tabular figures.
- Hero: sky-gradient panel with technical side-profile van illustration (solar panel, glass, under-floor battery box) + Homey-style callout stats (Solar / Battery / Loads) with leader lines.
- Status chips 2×2: Solar W, Battery %+A (tap → device), Alternator, Loads W.
- "Battery power · today": In − Out = Net equation row + day chart (green fill above zero = charging, amber below = draw, dashed zero axis).
- "Top consumers": ranked rows (fridge / diesel heater / lights) with share bars, Show all.
- "Solar · today": hourly bars, intensity-scaled amber, peak badge, now marker, future hours gray.
- Device screen: light cards, SOC progress bar, blue cell bars (amber = hot cell), blue primary Configure.
- Scanner/tab bar restyled light; theme-color #F2F4F8.
- Fixed screenshot rig: correct hash routes (#device/#scan); regenerated all 5 store shots.

## 0.3.0 — 2026-07-14 · Deep Hull v2 (design polish)
- Light now comes FROM the energy: glow underlay on active cables, particle head+tail, ambient light emitted by live sources (sun / battery breathes while charging).
- Blueprint dot-grid behind the scheme (masked radial) — "van wiring diagram" feel.
- Layered body background (radial vignettes) instead of flat hull.
- Gradient hairline cards (.card) replace flat gray boxes; glass utility added.
- Hero SOC: gradient numeral (.num-grad); net power in glowing charge/discharge pill.
- Today strip: one unified card, colored glow ticks + hairline dividers.
- Sparkline line glow; Device screen migrated to card v2.
- prefers-reduced-motion honored for all new animation (breathe, livedot).

## 0.2.0 — 2026-07-13 · Phase 2: design system + screens
- Design system live: Deep Hull tokens, Space Grotesk / JetBrains Mono (tabular) / Inter — self-hosted via @fontsource (no network dependency).
- Signature: living energy scheme — hand-drawn SVG device illustrations (WattCycle-style battery with glowing cell windows + balance dot, SmartShunt, Rover MPPT with live-watts display, DCC50S, sun/alternator/loads glyphs) connected by animated cables; particle speed ∝ current, color = direction (emerald charge / amber discharge / gold sun).
- One orchestrated moment: scheme assembly on open (staggered node rise); everything else quiet. `prefers-reduced-motion` fully respected (static dashed flows, no animations).
- Screens: Scanner/onboarding (radar sweep, blips, discovered device cards with tier chips + RSSI), Helm (main scheme + SOC hero + today strip), Device detail (SOC hero, V/A/W trio, cell bars with Δ mV badge + imbalance highlight + balancing indicator, temp, CHG/DSG FET pills, own SVG 24h voltage sparkline).
- Hash routing (#scan / #device) + bottom tab bar with safe-area inset.
- Design-time simulation layer `src/sim.ts` (live-ticking realistic values); swapped for BLE feed in Phase 3.
- Playwright store-grade screenshots: iPhone 390×844 @3x, iPad 834×1194 @2x, Android tablet 800×1280 @2x — in `shots/`.

## 0.1.0 — 2026-07-13 · Phase 0+1
- Capacitor 6 + React 18 + TS scaffold, core protocol drivers TDT/JBD/Victron-adv, AES-128-CTR, 36 unit tests.
