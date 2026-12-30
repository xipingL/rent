const mock = require('./mock-store');
const storage = require('./storage');
const logService = require('./log');
const { fetchAll } = require('./db-helper');
const { CAR_STATUS } = require('../config/constants');

function getScope() {
  const app = getApp();
  return {
    demoMode: app.globalData.demoMode,
    openId: app.globalData.openId,
    storeId: app.globalData.storeId || app.globalData.openId,
  };
}

async function attachDisplayUrls(cars = []) {
  const fileIds = [];
  cars.forEach((c) => {
    if (c.image) fileIds.push(c.image);
    if (c.photoFront) fileIds.push(c.photoFront);
    if (c.photoSide) fileIds.push(c.photoSide);
    if (c.photoBack) fileIds.push(c.photoBack);
    if (c.frameNoPhoto) fileIds.push(c.frameNoPhoto);
    if (c.plateNoPhoto) fileIds.push(c.plateNoPhoto);
    if (c.originOwnerIdFront) fileIds.push(c.originOwnerIdFront);
    if (c.originOwnerIdBack) fileIds.push(c.originOwnerIdBack);
    (c.extraPhotos || []).forEach((f) => fileIds.push(f));
    (c.acquisitionAgreementPhotos || []).forEach((f) => fileIds.push(f));
    (c.legalCommitmentPhotos || []).forEach((f) => fileIds.push(f));
  });
  const map = await storage.resolveTempUrls(fileIds);
  const tr = (v) => (v && map[v] ? map[v] : v || '');
  return cars.map((c) => ({
    ...c,
    coverUrl: tr(c.image || c.photoFront),
    photoFrontUrl: tr(c.photoFront),
    photoSideUrl: tr(c.photoSide),
    photoBackUrl: tr(c.photoBack),
    frameNoPhotoUrl: tr(c.frameNoPhoto),
    plateNoPhotoUrl: tr(c.plateNoPhoto),
    originOwnerIdFrontUrl: tr(c.originOwnerIdFront),
    originOwnerIdBackUrl: tr(c.originOwnerIdBack),
    extraPhotoUrls: (c.extraPhotos || []).map(tr),
    acquisitionAgreementUrls: (c.acquisitionAgreementPhotos || []).map(tr),
    legalCommitmentUrls: (c.legalCommitmentPhotos || []).map(tr),
  }));
}

async function listCars(includeDeleted = false) {
  const { demoMode, openId, storeId } = getScope();
  let list = [];
  if (demoMode) {
    list = mock.state.cars
      .filter((c) => c.storeId === storeId && (includeDeleted || !c.is_delete))
      .sort((a, b) => new Date(b.createTime) - new Date(a.createTime));
  } else {
    const db = wx.cloud.database();
    const _ = db.command;
    const ownerFilter = storeId && storeId !== openId
      ? _.or([{ storeId }, { create_by: openId }])
      : { create_by: openId };
    const where = includeDeleted ? ownerFilter : _.and([ownerFilter, { is_delete: false }]);
    list = await fetchAll('car', where, 'createTime', 'desc');
  }
  return attachDisplayUrls(list);
}

async function getCarById(carId) {
  const { demoMode, openId, storeId } = getScope();
  let car = null;
  if (demoMode) {
    car = mock.state.cars.find((c) => c._id === carId && !c.is_delete) || null;
  } else {
    const db = wx.cloud.database();
    const _ = db.command;
    const ownerFilter = storeId && storeId !== openId
      ? _.or([{ storeId }, { create_by: openId }])
      : { create_by: openId };
    const res = await db.collection('car')
      .where(_.and([{ _id: carId, is_delete: false }, ownerFilter]))
      .limit(1)
      .get();
    car = res.data && res.data.length ? res.data[0] : null;
  }
  if (!car) return null;
  const [hydrated] = await attachDisplayUrls([car]);
  return hydrated;
}

async function isPlateDuplicate(plateNo, excludeCarId = '') {
  const normalized = String(plateNo || '').trim().toUpperCase();
  if (!normalized) return false;
  const cars = await listCars(false);
  return cars.some(
    (c) => c._id !== excludeCarId && String(c.plateNo || '').trim().toUpperCase() === normalized
  );
}

async function isFrameNoDuplicate(frameNo, excludeCarId = '') {
  const normalized = String(frameNo || '').trim().toUpperCase();
  if (!normalized) return false;
  const cars = await listCars(false);
  return cars.some(
    (c) => c._id !== excludeCarId && String(c.frameNo || '').trim().toUpperCase() === normalized
  );
}

async function addCar(form) {
  const { demoMode, openId, storeId } = getScope();
  const isAcq = form.sourceType === 'acquisition';

  const [
    photoFront,
    photoSide,
    photoBack,
    frameNoPhoto,
    plateNoPhoto,
    extraPhotos,
    originOwnerIdFront,
    originOwnerIdBack,
    acquisitionAgreementPhotos,
    legalCommitmentPhotos,
  ] = await Promise.all([
    storage.uploadSingle(form.photoFront, 'car-media'),
    storage.uploadSingle(form.photoSide, 'car-media'),
    storage.uploadSingle(form.photoBack, 'car-media'),
    storage.uploadSingle(form.frameNoPhoto, 'car-media'),
    storage.uploadSingle(form.plateNoPhoto, 'car-media'),
    storage.uploadMany(form.extraPhotos || [], 'car-media'),
    isAcq ? storage.uploadSingle(form.originOwnerIdFront, 'car-acquisition') : Promise.resolve(''),
    isAcq ? storage.uploadSingle(form.originOwnerIdBack, 'car-acquisition') : Promise.resolve(''),
    isAcq ? storage.uploadMany(form.acquisitionAgreementPhotos || [], 'car-acquisition') : Promise.resolve([]),
    isAcq ? storage.uploadMany(form.legalCommitmentPhotos || [], 'car-acquisition') : Promise.resolve([]),
  ]);

  const cover = photoFront || extraPhotos[0] || '';
  const data = {
    storeId,
    sourceType: form.sourceType || 'acquisition',
    name: form.name.trim(),
    brand: (form.brand || '').trim(),
    frameNo: (form.frameNo || '').trim().toUpperCase(),
    plateNo: form.plateNo.trim().toUpperCase(),
    color: (form.color || '').trim(),
    battery: (form.battery || '').trim(),
    note: (form.note || '').trim(),
    image: cover,
    photoFront,
    photoSide,
    photoBack,
    frameNoPhoto,
    plateNoPhoto,
    extraPhotos,
    originOwnerName: isAcq ? (form.originOwnerName || '').trim() : '',
    originOwnerPhone: isAcq ? (form.originOwnerPhone || '').trim() : '',
    originOwnerIdFront,
    originOwnerIdBack,
    acquisitionAgreementPhotos,
    legalCommitmentPhotos,
    status: CAR_STATUS.IDLE,
    is_delete: false,
    create_by: openId,
  };

  let newId = '';
  if (demoMode) {
    newId = mock.uid('car');
    mock.state.cars.unshift({
      _id: newId,
      ...data,
      acquisitionTime: isAcq ? new Date() : null,
      createTime: new Date(),
    });
  } else {
    const db = wx.cloud.database();
    const res = await db.collection('car').add({
      data: {
        ...data,
        acquisitionTime: isAcq ? db.serverDate() : null,
        createTime: db.serverDate(),
      },
    });
    newId = res._id;
  }

  await logService.addLog({
    action: 'create',
    collection: 'car',
    record_id: newId,
    car_id: newId,
    remark: isAcq
      ? `收车登记 ${data.name}[${data.plateNo}]，原车主 ${data.originOwnerName}`
      : `自有入库 ${data.name}[${data.plateNo}]`,
  });

  return newId;
}

async function updateCar(carId, form) {
  const { demoMode } = getScope();
  const [photoFront, photoSide, photoBack, frameNoPhoto, plateNoPhoto, extraPhotos] = await Promise.all([
    storage.uploadSingle(form.photoFront, 'car-media'),
    storage.uploadSingle(form.photoSide, 'car-media'),
    storage.uploadSingle(form.photoBack, 'car-media'),
    storage.uploadSingle(form.frameNoPhoto, 'car-media'),
    storage.uploadSingle(form.plateNoPhoto, 'car-media'),
    storage.uploadMany(form.extraPhotos || [], 'car-media'),
  ]);

  const patch = {
    name: form.name.trim(),
    brand: (form.brand || '').trim(),
    frameNo: (form.frameNo || '').trim().toUpperCase(),
    plateNo: form.plateNo.trim().toUpperCase(),
    color: (form.color || '').trim(),
    battery: (form.battery || '').trim(),
    note: (form.note || '').trim(),
    image: photoFront || extraPhotos[0] || '',
    photoFront,
    photoSide,
    photoBack,
    frameNoPhoto,
    plateNoPhoto,
    extraPhotos,
  };

  if (demoMode) {
    const target = mock.state.cars.find((c) => c._id === carId);
    if (target) Object.assign(target, patch, { updateTime: new Date() });
  } else {
    const db = wx.cloud.database();
    await db.collection('car').doc(carId).update({
      data: { ...patch, updateTime: db.serverDate() },
    });
  }

  await logService.addLog({
    action: 'update',
    collection: 'car',
    record_id: carId,
    car_id: carId,
    remark: `编辑车辆 ${patch.name}[${patch.plateNo}]`,
  });
}

async function setMaintenanceStatus(car, toMaintenance) {
  const { demoMode } = getScope();
  const nextStatus = toMaintenance ? CAR_STATUS.MAINTENANCE : CAR_STATUS.IDLE;
  if (demoMode) {
    const target = mock.state.cars.find((c) => c._id === car._id);
    if (target) target.status = nextStatus;
  } else {
    const db = wx.cloud.database();
    await db.collection('car').doc(car._id).update({
      data: { status: nextStatus, updateTime: db.serverDate() },
    });
  }
  await logService.addLog({
    action: 'maintenance',
    collection: 'car',
    record_id: car._id,
    car_id: car._id,
    remark: `${car.name}[${car.plateNo}] ${toMaintenance ? '标记为维修中' : '维修完成恢复空闲'}`,
  });
}

async function softDeleteCar(car) {
  if (car.status !== CAR_STATUS.IDLE && car.status !== CAR_STATUS.MAINTENANCE) {
    throw new Error('仅空闲或维修中车辆允许删除');
  }
  const { demoMode } = getScope();
  if (demoMode) {
    const target = mock.state.cars.find((c) => c._id === car._id);
    if (target) {
      target.is_delete = true;
      target.deleteTime = new Date();
    }
  } else {
    const db = wx.cloud.database();
    await db.collection('car').doc(car._id).update({
      data: { is_delete: true, deleteTime: db.serverDate() },
    });
  }
  await logService.addLog({
    action: 'delete',
    collection: 'car',
    record_id: car._id,
    car_id: car._id,
    remark: `删除车辆 ${car.name}[${car.plateNo}]`,
  });
}

module.exports = {
  listCars,
  getCarById,
  isPlateDuplicate,
  isFrameNoDuplicate,
  addCar,
  updateCar,
  setMaintenanceStatus,
  softDeleteCar,
};
