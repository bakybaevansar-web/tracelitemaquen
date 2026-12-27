// Настройки: колонки входного файла, веса признаков и границы уровней.
// 70 = сильный признак, его одного достаточно для проверки; 45 и 35 = нужен ещё один признак;
// 25 и 10 = слабые сигналы, которые только усиливают другие.
const COLS =
  "transaction_id,timestamp,sender_account,receiver_account,amount,channel,city,sender_account_age_days".split(
    ",",
  );
const W = {
  huge: 70,
  fan_in: 70,
  fan_out: 70,
  transit_out: 70,
  transit_in: 70,
  split_out: 70,
  split_in: 70,
  cycle: 70,
  city_jump: 45,
  threshold: 45,
  dormant: 45,
  spike: 35,
  burst: 25,
  many_in: 25,
  new_large: 25,
  night: 10,
};
const level = (s) => (s >= 70 ? "высокий" : s >= 40 ? "средний" : "низкий");
// Признак huge: перевод от HUGE_MIN тенге и минимум в HUGE_RATIO раз выше обычной суммы.
const HUGE_MIN = 2e5,
  HUGE_RATIO = 10;
