// Города: единые названия, страны и расстояния. Нужны, чтобы понять, реально ли доехать за это время.
// Формат: название|другие написания через запятую|страна|широта|долгота
const CITY_LIST = `
Алматы|almaty,алма-ата,alma-ata|Казахстан|43.24|76.89
Астана|astana,нур-султан,nur-sultan,nursultan|Казахстан|51.17|71.43
Шымкент|shymkent,чимкент|Казахстан|42.32|69.59
Караганда|karaganda,qaragandy,караганды|Казахстан|49.80|73.09
Актобе|aktobe,aqtobe,актюбинск|Казахстан|50.28|57.17
Тараз|taraz|Казахстан|42.90|71.37
Павлодар|pavlodar|Казахстан|52.29|76.97
Усть-Каменогорск|ust-kamenogorsk,oskemen,оскемен|Казахстан|49.95|82.62
Семей|semey,семипалатинск|Казахстан|50.41|80.23
Атырау|atyrau|Казахстан|47.10|51.92
Актау|aktau,aqtau|Казахстан|43.65|51.16
Костанай|kostanay,qostanay,кустанай|Казахстан|53.21|63.62
Кызылорда|kyzylorda,qyzylorda|Казахстан|44.85|65.51
Уральск|uralsk,oral,орал|Казахстан|51.23|51.37
Петропавловск|petropavlovsk,petropavl,петропавл|Казахстан|54.87|69.15
Кокшетау|kokshetau|Казахстан|53.28|69.39
Талдыкорган|taldykorgan|Казахстан|45.02|78.37
Туркестан|turkistan,turkestan,туркистан|Казахстан|43.30|68.25
Экибастуз|ekibastuz|Казахстан|51.72|75.32
Темиртау|temirtau|Казахстан|50.05|72.96
Жезказган|zhezkazgan|Казахстан|47.78|67.71
Талгар|talgar|Казахстан|43.30|77.24
Каскелен|kaskelen|Казахстан|43.20|76.62
Конаев|konaev,капшагай,капчагай|Казахстан|43.87|77.07
Москва|moscow|Россия|55.75|37.62
Санкт-Петербург|saint petersburg,st petersburg,спб|Россия|59.94|30.31
Новосибирск|novosibirsk|Россия|55.03|82.92
Омск|omsk|Россия|54.99|73.37
Екатеринбург|yekaterinburg,ekaterinburg|Россия|56.84|60.61
Казань|kazan|Россия|55.80|49.11
Ташкент|tashkent|Узбекистан|41.30|69.24
Самарканд|samarkand|Узбекистан|39.65|66.96
Бишкек|bishkek|Кыргызстан|42.87|74.59
Ош|osh|Кыргызстан|40.53|72.80
Душанбе|dushanbe|Таджикистан|38.56|68.77
Ашхабад|ashgabat|Туркменистан|37.95|58.38
Баку|baku|Азербайджан|40.41|49.87
Тбилиси|tbilisi|Грузия|41.72|44.79
Ереван|yerevan|Армения|40.18|44.51
Минск|minsk|Беларусь|53.90|27.57
Киев|kyiv,kiev|Украина|50.45|30.52
Стамбул|istanbul|Турция|41.01|28.98
Анкара|ankara|Турция|39.93|32.86
Анталья|antalya,анталия|Турция|36.90|30.70
Дубай|dubai|ОАЭ|25.20|55.27
Абу-Даби|abu dhabi|ОАЭ|24.45|54.38
Доха|doha|Катар|25.29|51.53
Лондон|london|Великобритания|51.51|-0.13
Париж|paris|Франция|48.86|2.35
Берлин|berlin|Германия|52.52|13.40
Франкфурт|frankfurt|Германия|50.11|8.68
Рим|rome,roma|Италия|41.90|12.50
Варшава|warsaw|Польша|52.23|21.01
Прага|prague|Чехия|50.08|14.44
Мадрид|madrid|Испания|40.42|-3.70
Нью-Йорк|new york,new york city|США|40.71|-74.01
Лос-Анджелес|los angeles|США|34.05|-118.24
Пекин|beijing|Китай|39.90|116.41
Шанхай|shanghai|Китай|31.23|121.47
Урумчи|urumqi|Китай|43.83|87.62
Гонконг|hong kong|Китай|22.32|114.17
Сеул|seoul|Южная Корея|37.57|126.98
Токио|tokyo|Япония|35.68|139.69
Дели|delhi,new delhi|Индия|28.61|77.21
Бангкок|bangkok|Таиланд|13.76|100.50
Пхукет|phuket|Таиланд|7.88|98.39
Сингапур|singapore|Сингапур|1.35|103.82`;

// Приводит написание к одному виду: регистр, «г. », казахские буквы, ё, пробелы и дефисы.
const KAZAKH = { ә: "а", і: "и", ң: "н", ғ: "г", ү: "у", ұ: "у", қ: "к", ө: "о", һ: "х", ё: "е" };
const placeKey = (v) =>
  v
    .toLowerCase()
    .replace(/[әіңғүұқөһё]/g, (c) => KAZAKH[c])
    .replace(/^(г\.|город\s)\s*/, "")
    .replace(/[\s-]+/g, " ")
    .trim();

const CITIES = new Map();
for (const line of CITY_LIST.trim().split("\n")) {
  const [name, other, country, lat, lon] = line.split("|");
  const city = { name, country, lat: +lat, lon: +lon };
  for (const v of [name, ...other.split(",")]) CITIES.set(placeKey(v), city);
}
const findCity = (v) => CITIES.get(placeKey(v));
const countryOf = (t) => t.country || findCity(t.city)?.country || "";

function distanceKm(a, b) {
  const rad = Math.PI / 180,
    h =
      Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
      Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
// Самое быстрое время в пути, часов: машина 100 км/ч или самолёт 800 км/ч и 2 часа на аэропорты.
const travelHours = (km) => Math.min(km / 100, km / 800 + 2);
const NEAR_KM = 50; // город и пригород не считаем сменой города
const UNKNOWN_CITY_HOURS = 2; // если города нет в списке, расстояния не знаем

// Возвращает описание, если из прошлой операции нельзя успеть в новую, иначе пустую строку.
function impossibleTrip(prev, t) {
  if (placeKey(prev.city) === placeKey(t.city)) return "";
  const a = findCity(prev.city),
    b = findCity(t.city),
    hours = (t.time - prev.time) / 36e5,
    minutes = Math.round(hours * 60);
  const spent =
    minutes < 1
      ? "меньше чем за минуту"
      : minutes < 120
        ? `за ${minutes} мин`
        : `за ${hours.toFixed(1).replace(".", ",")} ч`;
  if (a && b) {
    const km = distanceKm(a, b);
    if (a === b || km < NEAR_KM || hours >= travelHours(km)) return "";
    const abroad = a.country !== b.country ? `, смена страны: ${b.country}` : "";
    return `Смена города: ${a.name} → ${b.name} ${spent}, это ${Math.round(km / 10) * 10} км, за это время преодолеть расстояние невозможно${abroad}`;
  }
  return hours < UNKNOWN_CITY_HOURS ? `Смена города: ${prev.city} → ${t.city} ${spent}` : "";
}
