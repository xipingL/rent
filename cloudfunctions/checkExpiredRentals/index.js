const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const EXPIRE_TEMPLATE = process.env.RENTAL_EXPIRE_TMPL || 'Kpp_Cw-mOX28aKmWmvfcE-XCmi8YtkpU6_el84_4Ttc';

function formatTime(time) {
  const d = new Date(time);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function fetchAllActiveRentals() {
  const batchSize = 100;
  let all = [];
  for (let page = 0; page < 50; page++) {
    const res = await db.collection('rental')
      .where({ status: 0, is_delete: false })
      .skip(page * batchSize)
      .limit(batchSize)
      .get();
    const rows = res.data || [];
    all = all.concat(rows);
    if (rows.length < batchSize) break;
  }
  return all;
}

exports.main = async () => {
  const nowMs = Date.now();
  const rentals = await fetchAllActiveRentals();
  const expired = rentals.filter((r) => r.expireTime && new Date(r.expireTime).getTime() < nowMs);

  if (expired.length === 0) {
    return { success: true, expiredCount: 0, checkTime: formatTime(nowMs) };
  }

  // 1. 批量更新过期订单状态为 1（待结算）
  const expiredIds = expired.map((r) => r._id);
  for (let i = 0; i < expiredIds.length; i += 100) {
    await db.collection('rental')
      .where({ _id: _.in(expiredIds.slice(i, i + 100)), status: 0, is_delete: false })
      .update({ data: { status: 1 } });
  }

  // 2. 更新关联车辆状态（仅当该车已无其他进行中订单时更新为待结算 2）
  const carIds = [...new Set(expired.map((r) => r.carId).filter(Boolean))];
  const carsStillActive = new Set();
  await Promise.all(
    carIds.map(async (carId) => {
      const { total } = await db.collection('rental')
        .where({ carId, status: 0, is_delete: false })
        .count();
      if (total > 0) {
        carsStillActive.add(carId);
      } else {
        await db.collection('car')
          .where({ _id: carId, status: 1, is_delete: false })
          .update({ data: { status: 2, updateTime: db.serverDate() } });
      }
    })
  );

  // 3. 仅向已无后续有效续租单的到期订单所属门店发送订阅提醒
  let sentCount = 0;
  await Promise.allSettled(
    expired.map(async (rental) => {
      if (carsStillActive.has(rental.carId)) return;
      const toUser = rental.notifyOpenId || rental.create_by;
      if (!toUser) return;
      const plateNo = (rental.carSnapshot && rental.carSnapshot.plateNo) || '未知车牌';
      await cloud.openapi.subscribeMessage.send({
        touser: toUser,
        templateId: EXPIRE_TEMPLATE,
        page: `pages/orders/orders?id=${rental.rootRentalId || rental._id}`,
        data: {
          car_number2: { value: plateNo },
          time3: { value: formatTime(rental.startTime) },
          time6: { value: formatTime(rental.expireTime) },
        },
      });
      sentCount += 1;
    })
  );

  return {
    success: true,
    expiredCount: expired.length,
    sentCount,
    checkTime: formatTime(nowMs),
  };
};
