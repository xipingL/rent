const mock = require('./mock-store');
const storage = require('./storage');
const logService = require('./log');
const { fetchAll } = require('./db-helper');
const { CAR_STATUS, RENTAL_STATUS } = require('../config/constants');
const { formatDate, formatDateTime, calcRemainingInfo } = require('../utils/date');

function getScope() {
  const app = getApp();
  return {
    demoMode: app.globalData.demoMode,
    openId: app.globalData.openId,
    storeId: app.globalData.storeId || app.globalData.openId,
  };
}

async function hydrateRentals(rentals = []) {
  const fileIds = [];
  rentals.forEach((r) => {
    if (r.idCardFront) fileIds.push(r.idCardFront);
    if (r.idCardBack) fileIds.push(r.idCardBack);
    if (r.personCarPhoto) fileIds.push(r.personCarPhoto);
    (r.vehiclePhotos || []).forEach((f) => fileIds.push(f));
    (r.settlePhotos || []).forEach((f) => fileIds.push(f));
  });
  const map = await storage.resolveTempUrls(fileIds);
  const tr = (v) => (v && map[v] ? map[v] : v || '');
  return rentals.map((r) => ({
    ...r,
    startTimeStr: formatDateTime(r.startTime),
    startDateStr: formatDate(r.startTime),
    expireTimeStr: formatDateTime(r.expireTime),
    expireDateStr: formatDate(r.expireTime),
    settleTimeStr: r.settleTime ? formatDateTime(r.settleTime) : '',
    idCardFrontUrl: tr(r.idCardFront),
    idCardBackUrl: tr(r.idCardBack),
    personCarPhotoUrl: tr(r.personCarPhoto),
    vehiclePhotoUrls: (r.vehiclePhotos || []).map(tr),
    settlePhotoUrls: (r.settlePhotos || []).map(tr),
  }));
}

async function listAllRentals() {
  const { demoMode, openId, storeId } = getScope();
  let rows = [];
  if (demoMode) {
    rows = mock.state.rentals
      .filter((r) => r.storeId === storeId && !r.is_delete)
      .sort((a, b) => new Date(b.startTime) - new Date(a.startTime));
  } else {
    const db = wx.cloud.database();
    const _ = db.command;
    const ownerFilter = storeId && storeId !== openId
      ? _.or([{ storeId }, { create_by: openId }])
      : { create_by: openId };
    rows = await fetchAll('rental', _.and([ownerFilter, { is_delete: false }]), 'startTime', 'desc');
  }
  return hydrateRentals(rows);
}

async function listCarRentals(carId, onlyActive = false) {
  const all = await listAllRentals();
  return all
    .filter((r) => r.carId === carId && (!onlyActive || r.status !== RENTAL_STATUS.SETTLED))
    .sort((a, b) => new Date(a.createTime) - new Date(b.createTime));
}

/**
 * 订单监控页聚合：按车合并当前未结算周期，以最新一条（含续租）的 expireTime 作为真实到期时间
 */
async function listActiveOrdersByCar(carsMap = {}) {
  const all = await listAllRentals();
  const active = all.filter((r) => r.status !== RENTAL_STATUS.SETTLED);

  const grouped = {};
  active.forEach((r) => {
    if (!grouped[r.carId]) grouped[r.carId] = [];
    grouped[r.carId].push(r);
  });

  const result = Object.values(grouped).map((chain) => {
    chain.sort((a, b) => new Date(a.createTime) - new Date(b.createTime));
    const first = chain.find((x) => x.type === 0) || chain[0];
    const latest = chain[chain.length - 1];
    const car = carsMap[first.carId] || {};
    const remaining = calcRemainingInfo(latest.expireTime);
    const isPending = latest.status === RENTAL_STATUS.PENDING_SETTLE || remaining.expired;

    return {
      _id: first._id,
      latestRentalId: latest._id,
      carId: first.carId,
      carName: car.name || (first.carSnapshot && first.carSnapshot.name) || '未知车辆',
      carPlateNo: car.plateNo || (first.carSnapshot && first.carSnapshot.plateNo) || '-',
      carCoverUrl: car.coverUrl || '',
      renterName: first.renterName || latest.renterName || '-',
      renterPhone: first.renterPhone || latest.renterPhone || '-',
      startTimeStr: first.startTimeStr,
      expireTime: latest.expireTime,
      expireTimeStr: latest.expireTimeStr,
      renewCount: chain.filter((x) => x.type === 1).length,
      isPending,
      remainingText: remaining.text,
      expired: remaining.expired,
    };
  });

  result.sort((a, b) => new Date(a.expireTime) - new Date(b.expireTime));
  return result;
}

async function createRental(car, form) {
  if (car.status !== CAR_STATUS.IDLE) {
    throw new Error('该车辆当前不可租赁');
  }
  const { demoMode, openId, storeId } = getScope();

  const [idCardFront, idCardBack, personCarPhoto, uploadedVehiclePhotos] = await Promise.all([
    storage.uploadSingle(form.idCardFront, 'rental'),
    storage.uploadSingle(form.idCardBack, 'rental'),
    storage.uploadSingle(form.personCarPhoto, 'rental'),
    storage.uploadMany(form.vehiclePhotos || [], 'rental'),
  ]);

  const fallbackPhotos = [car.photoFront, car.photoSide, car.photoBack].filter(Boolean);
  const payload = {
    storeId,
    carId: car._id,
    carSnapshot: {
      name: car.name,
      brand: car.brand || '',
      plateNo: car.plateNo || '',
      frameNo: car.frameNo || '',
    },
    type: 0,
    parentRentalId: '',
    renterName: form.renterName.trim(),
    renterPhone: form.renterPhone.trim(),
    idCardFront,
    idCardBack,
    personCarPhoto,
    vehiclePhotos: uploadedVehiclePhotos.length > 0 ? uploadedVehiclePhotos : fallbackPhotos,
    startTime: new Date(form.startTime),
    expireTime: new Date(form.expireTime),
    durationUnit: form.durationUnit,
    durationValue: form.durationValue,
    durationDays: form.durationDays,
    status: RENTAL_STATUS.RENTING,
    remark: (form.remark || '').trim(),
    notifyOpenId: openId,
    is_delete: false,
    create_by: openId,
  };

  let rentalId = '';
  if (demoMode) {
    rentalId = mock.uid('rent');
    mock.state.rentals.unshift({
      _id: rentalId,
      ...payload,
      rootRentalId: rentalId,
      createTime: new Date(),
    });
    const targetCar = mock.state.cars.find((c) => c._id === car._id);
    if (targetCar) targetCar.status = CAR_STATUS.RENTING;
  } else {
    const db = wx.cloud.database();
    const res = await db.collection('rental').add({
      data: { ...payload, createTime: db.serverDate() },
    });
    rentalId = res._id;
    await Promise.all([
      db.collection('rental').doc(rentalId).update({ data: { rootRentalId: rentalId } }),
      db.collection('car').doc(car._id).update({ data: { status: CAR_STATUS.RENTING, updateTime: db.serverDate() } }),
    ]);
  }

  await logService.addLog({
    action: 'rent',
    collection: 'rental',
    record_id: rentalId,
    car_id: car._id,
    remark: `${payload.renterName} 租 ${car.name}[${car.plateNo}]，${formatDate(payload.startTime)}至${formatDate(payload.expireTime)}`,
  });

  return rentalId;
}

async function createRenew(car, activeChain, form) {
  if (!activeChain || activeChain.length === 0) {
    throw new Error('无有效租赁记录');
  }
  const { demoMode, openId, storeId } = getScope();
  const first = activeChain.find((r) => r.type === 0) || activeChain[0];
  const latest = activeChain[activeChain.length - 1];

  const payload = {
    storeId,
    carId: car._id,
    carSnapshot: {
      name: car.name,
      brand: car.brand || '',
      plateNo: car.plateNo || '',
      frameNo: car.frameNo || '',
    },
    type: 1,
    parentRentalId: latest._id,
    rootRentalId: first.rootRentalId || first._id,
    renterName: first.renterName || '',
    renterPhone: first.renterPhone || '',
    startTime: new Date(latest.expireTime),
    expireTime: new Date(form.expireTime),
    durationUnit: form.durationUnit,
    durationValue: form.durationValue,
    durationDays: form.durationDays,
    status: RENTAL_STATUS.RENTING,
    remark: (form.remark || '').trim(),
    notifyOpenId: openId,
    is_delete: false,
    create_by: openId,
  };

  let renewId = '';
  if (demoMode) {
    renewId = mock.uid('rent');
    mock.state.rentals.unshift({ _id: renewId, ...payload, createTime: new Date() });
    // 修复旧版 P0 Bug：已到期车辆续租后自动恢复为租赁中(1)
    const targetCar = mock.state.cars.find((c) => c._id === car._id);
    if (targetCar) targetCar.status = CAR_STATUS.RENTING;
  } else {
    const db = wx.cloud.database();
    const res = await db.collection('rental').add({
      data: { ...payload, createTime: db.serverDate() },
    });
    renewId = res._id;
    await db.collection('car').doc(car._id).update({
      data: { status: CAR_STATUS.RENTING, updateTime: db.serverDate() },
    });
  }

  await logService.addLog({
    action: 'renew',
    collection: 'rental',
    record_id: renewId,
    car_id: car._id,
    remark: `${payload.renterName} 续租 ${car.name}[${car.plateNo}]，延长至 ${formatDate(payload.expireTime)}`,
  });

  return renewId;
}

async function settleCarRentals(car, activeChain, { settlePhotos = [], settleRemark = '' }) {
  if (!activeChain || activeChain.length === 0) {
    throw new Error('无待结算的租赁记录');
  }
  const { demoMode } = getScope();
  const uploaded = settlePhotos.length > 0 ? await storage.uploadMany(settlePhotos, 'settle') : [];
  const first = activeChain.find((r) => r.type === 0) || activeChain[0];

  if (demoMode) {
    const nowDate = new Date();
    activeChain.forEach((item) => {
      const target = mock.state.rentals.find((r) => r._id === item._id);
      if (target) {
        target.status = RENTAL_STATUS.SETTLED;
        target.settleTime = nowDate;
        target.settlePhotos = uploaded;
        target.settleRemark = settleRemark.trim();
      }
    });
    const targetCar = mock.state.cars.find((c) => c._id === car._id);
    if (targetCar) targetCar.status = CAR_STATUS.IDLE;
  } else {
    const db = wx.cloud.database();
    const tasks = activeChain.map((item) =>
      db.collection('rental').doc(item._id).update({
        data: {
          status: RENTAL_STATUS.SETTLED,
          settleTime: db.serverDate(),
          settlePhotos: uploaded,
          settleRemark: settleRemark.trim(),
        },
      })
    );
    tasks.push(
      db.collection('car').doc(car._id).update({
        data: { status: CAR_STATUS.IDLE, updateTime: db.serverDate() },
      })
    );
    await Promise.all(tasks);
  }

  await logService.addLog({
    action: 'settle',
    collection: 'rental',
    record_id: first._id,
    car_id: car._id,
    remark: `${first.renterName || '租客'} 归还 ${car.name}[${car.plateNo}]，已结算释放`,
  });
}

module.exports = {
  listAllRentals,
  listCarRentals,
  listActiveOrdersByCar,
  createRental,
  createRenew,
  settleCarRentals,
};
