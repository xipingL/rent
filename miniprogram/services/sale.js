const mock = require('./mock-store');
const storage = require('./storage');
const logService = require('./log');
const { fetchAll } = require('./db-helper');
const { CAR_STATUS } = require('../config/constants');
const { formatDateTime } = require('../utils/date');

function getScope() {
  const app = getApp();
  return {
    demoMode: app.globalData.demoMode,
    openId: app.globalData.openId,
    storeId: app.globalData.storeId || app.globalData.openId,
  };
}

async function hydrateSales(sales = []) {
  const fileIds = [];
  sales.forEach((s) => {
    if (s.buyerIdCardFront) fileIds.push(s.buyerIdCardFront);
    if (s.buyerIdCardBack) fileIds.push(s.buyerIdCardBack);
    (s.saleAgreementPhotos || []).forEach((f) => fileIds.push(f));
    const snap = s.carSnapshot || {};
    if (snap.photoFront) fileIds.push(snap.photoFront);
  });
  const map = await storage.resolveTempUrls(fileIds);
  const tr = (v) => (v && map[v] ? map[v] : v || '');
  return sales.map((s) => ({
    ...s,
    saleTimeStr: formatDateTime(s.saleTime || s.createTime),
    buyerRegionText: Array.isArray(s.buyerRegion) ? s.buyerRegion.join(' ') : '',
    buyerIdCardFrontUrl: tr(s.buyerIdCardFront),
    buyerIdCardBackUrl: tr(s.buyerIdCardBack),
    saleAgreementUrls: (s.saleAgreementPhotos || []).map(tr),
    carCoverUrl: tr(s.carSnapshot && s.carSnapshot.photoFront),
  }));
}

async function listSales() {
  const { demoMode, openId, storeId } = getScope();
  let rows = [];
  if (demoMode) {
    rows = mock.state.sales
      .filter((s) => s.storeId === storeId && !s.is_delete)
      .sort((a, b) => new Date(b.saleTime) - new Date(a.saleTime));
  } else {
    const db = wx.cloud.database();
    const _ = db.command;
    const ownerFilter = storeId && storeId !== openId
      ? _.or([{ storeId }, { create_by: openId }])
      : { create_by: openId };
    rows = await fetchAll('sale', _.and([ownerFilter, { is_delete: false }]), 'saleTime', 'desc');
  }
  return hydrateSales(rows);
}

async function getCarSale(carId) {
  const all = await listSales();
  return all.find((s) => s.carId === carId) || null;
}

async function createSale(car, form) {
  if (car.status !== CAR_STATUS.IDLE) {
    throw new Error('仅空闲在库车辆允许办理销售');
  }
  const { demoMode, openId, storeId } = getScope();

  const [buyerIdCardFront, buyerIdCardBack, saleAgreementPhotos] = await Promise.all([
    storage.uploadSingle(form.buyerIdCardFront, 'sale'),
    storage.uploadSingle(form.buyerIdCardBack, 'sale'),
    storage.uploadMany(form.saleAgreementPhotos || [], 'sale'),
  ]);

  const payload = {
    storeId,
    carId: car._id,
    carSnapshot: {
      name: car.name,
      brand: car.brand || '',
      plateNo: car.plateNo || '',
      frameNo: car.frameNo || '',
      photoFront: car.photoFront || car.image || '',
      photoSide: car.photoSide || '',
      photoBack: car.photoBack || '',
      frameNoPhoto: car.frameNoPhoto || '',
      plateNoPhoto: car.plateNoPhoto || '',
    },
    buyerName: form.buyerName.trim(),
    buyerPhone: form.buyerPhone.trim(),
    buyerIdCardNo: (form.buyerIdCardNo || '').trim(),
    buyerIdCardFront,
    buyerIdCardBack,
    buyerRegion: form.buyerRegion || [],
    buyerAddress: form.buyerAddress.trim(),
    saleAgreementPhotos,
    saleTime: new Date(form.saleTime || Date.now()),
    remark: (form.remark || '').trim(),
    is_delete: false,
    create_by: openId,
  };

  let saleId = '';
  if (demoMode) {
    saleId = mock.uid('sale');
    mock.state.sales.unshift({ _id: saleId, ...payload, createTime: new Date() });
    const targetCar = mock.state.cars.find((c) => c._id === car._id);
    if (targetCar) targetCar.status = CAR_STATUS.SOLD;
  } else {
    const db = wx.cloud.database();
    const res = await db.collection('sale').add({
      data: { ...payload, createTime: db.serverDate() },
    });
    saleId = res._id;
    await db.collection('car').doc(car._id).update({
      data: { status: CAR_STATUS.SOLD, updateTime: db.serverDate() },
    });
  }

  await logService.addLog({
    action: 'sale',
    collection: 'sale',
    record_id: saleId,
    car_id: car._id,
    remark: `售出 ${car.name}[${car.plateNo}] 给新车主 ${payload.buyerName}`,
  });

  return saleId;
}

module.exports = {
  listSales,
  getCarSale,
  createSale,
};
