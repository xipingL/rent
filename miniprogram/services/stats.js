const carService = require('./car');
const rentalService = require('./rental');
const saleService = require('./sale');
const { CAR_STATUS } = require('../config/constants');
const { getStartOfToday, getStartOfWeek, getStartOfMonth, toDate } = require('../utils/date');
const i18n = require('../i18n/index');

async function getStatsBundle() {
  const [allCarsIncludingDeleted, rentals, sales] = await Promise.all([
    carService.listCars(true),
    rentalService.listAllRentals(),
    saleService.listSales(),
  ]);

  const activeCars = allCarsIncludingDeleted.filter((c) => !c.is_delete);
  const deletedCars = allCarsIncludingDeleted.filter((c) => c.is_delete);

  const todayStart = getStartOfToday();
  const weekStart = getStartOfWeek();
  const monthStart = getStartOfMonth();

  const inSince = (val, since) => {
    const d = toDate(val);
    return d && d >= since;
  };

  // 今日统计
  const todayStats = {
    totalCars: activeCars.length,
    idleCars: activeCars.filter((c) => c.status === CAR_STATUS.IDLE).length,
    rentingCars: activeCars.filter((c) => c.status === CAR_STATUS.RENTING).length,
    pendingSettle: activeCars.filter((c) => c.status === CAR_STATUS.PENDING_SETTLE).length,
    maintenanceCars: activeCars.filter((c) => c.status === CAR_STATUS.MAINTENANCE).length,
    soldCars: activeCars.filter((c) => c.status === CAR_STATUS.SOLD).length,
    todayOrders: rentals.filter((r) => inSince(r.createTime, todayStart)).length,
    todayNewCars: activeCars.filter((c) => inSince(c.createTime, todayStart)).length,
    todaySales: sales.filter((s) => inSince(s.saleTime || s.createTime, todayStart)).length,
    todayDeletedCars: deletedCars.filter((c) => inSince(c.deleteTime || c.updateTime, todayStart)).length,
  };

  // 本周统计（周一~周日 7 天）
  const weekRentals = rentals.filter((r) => inSince(r.createTime, weekStart));
  const weekDayCounts = [0, 0, 0, 0, 0, 0, 0];
  weekRentals.forEach((r) => {
    const d = toDate(r.createTime);
    if (!d) return;
    const idx = d.getDay() === 0 ? 6 : d.getDay() - 1;
    weekDayCounts[idx] += 1;
  });

  const weekStats = {
    totalOrders: weekRentals.length,
    newCars: activeCars.filter((c) => inSince(c.createTime, weekStart)).length,
    soldCars: sales.filter((s) => inSince(s.saleTime || s.createTime, weekStart)).length,
    deletedCars: deletedCars.filter((c) => inSince(c.deleteTime || c.updateTime, weekStart)).length,
    chartLabels: i18n.t('common.weekdays'),
    chartData: weekDayCounts,
  };

  // 本月统计（完整自然月 28~31 天）
  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const monthRentals = rentals.filter((r) => inSince(r.createTime, monthStart));
  const monthDayCounts = Array(daysInMonth).fill(0);
  const carCountMap = {};

  monthRentals.forEach((r) => {
    const d = toDate(r.createTime);
    if (d && d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) {
      monthDayCounts[d.getDate() - 1] += 1;
    }
    const name = (r.carSnapshot && r.carSnapshot.name) || i18n.t('common.unknownModel');
    carCountMap[name] = (carCountMap[name] || 0) + 1;
  });

  const topCars = Object.entries(carCountMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count], idx) => ({ rank: idx + 1, name, count }));

  const monthStats = {
    totalOrders: monthRentals.length,
    newCars: activeCars.filter((c) => inSince(c.createTime, monthStart)).length,
    soldCars: sales.filter((s) => inSince(s.saleTime || s.createTime, monthStart)).length,
    deletedCars: deletedCars.filter((c) => inSince(c.deleteTime || c.updateTime, monthStart)).length,
    daysInMonth,
    chartData: monthDayCounts,
    topCars,
  };

  return { todayStats, weekStats, monthStats };
}

module.exports = {
  getStatsBundle,
};
