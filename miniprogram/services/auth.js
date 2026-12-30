const mock = require('./mock-store');
const storage = require('./storage');
const { STORE_STATUS } = require('../config/constants');

async function initSession(demoMode) {
  if (demoMode) {
    const store = mock.state.stores.find((s) => s.ownerOpenId === mock.state.openId) || null;
    return {
      openId: mock.state.openId,
      role: mock.state.role,
      userInfo: { ...mock.state.user },
      store: store ? { ...store } : null,
    };
  }

  const fnRes = await wx.cloud.callFunction({ name: 'getOpenId' });
  const openId = fnRes.result.openId;
  const role = fnRes.result.role || 'merchant';

  const db = wx.cloud.database();
  const userRes = await db.collection('user').where({ openId }).limit(1).get();
  let userInfo;
  if (userRes.data && userRes.data.length > 0) {
    userInfo = userRes.data[0];
  } else {
    const addRes = await db.collection('user').add({
      data: {
        openId,
        role,
        storeId: '',
        name: '商家用户',
        avatar: '',
        createTime: db.serverDate(),
      },
    });
    userInfo = { _id: addRes._id, openId, role, storeId: '', name: '商家用户', avatar: '' };
  }

  const store = await getMyStore(openId, false);
  return { openId, role: userInfo.role || role, userInfo, store };
}

async function getMyStore(openId, demoMode) {
  if (demoMode) {
    const s = mock.state.stores.find((item) => item.ownerOpenId === openId) || null;
    return s ? { ...s } : null;
  }
  const db = wx.cloud.database();
  const res = await db.collection('store').where({ ownerOpenId: openId }).limit(1).get();
  return res.data && res.data.length > 0 ? res.data[0] : null;
}

async function submitStoreAuth(form) {
  const app = getApp();
  const { openId, demoMode } = app.globalData;

  const [licenseId, idFrontId, idBackId] = await Promise.all([
    storage.uploadSingle(form.businessLicense, 'store-auth'),
    storage.uploadSingle(form.legalIdCardFront, 'store-auth'),
    storage.uploadSingle(form.legalIdCardBack, 'store-auth'),
  ]);

  const payload = {
    ownerOpenId: openId,
    storeName: form.storeName.trim(),
    region: form.region,
    street: form.street.trim(),
    reporterName: form.reporterName.trim(),
    reporterPhone: form.reporterPhone.trim(),
    businessLicense: licenseId,
    legalPersonName: form.legalPersonName.trim(),
    legalPersonPhone: form.legalPersonPhone.trim(),
    legalIdCardFront: idFrontId,
    legalIdCardBack: idBackId,
    status: STORE_STATUS.PENDING,
    rejectReason: '',
  };

  if (demoMode) {
    const idx = mock.state.stores.findIndex((s) => s.ownerOpenId === openId);
    const record = {
      ...(idx >= 0 ? mock.state.stores[idx] : { _id: mock.uid('store'), createTime: new Date() }),
      ...payload,
      submitTime: new Date(),
      updateTime: new Date(),
    };
    if (idx >= 0) mock.state.stores[idx] = record;
    else mock.state.stores.unshift(record);
    app.globalData.store = { ...record };
    app.globalData.storeId = record._id;
    return record;
  }

  const db = wx.cloud.database();
  const existing = await getMyStore(openId, false);
  let storeId;
  if (existing) {
    storeId = existing._id;
    await db.collection('store').doc(storeId).update({
      data: { ...payload, submitTime: db.serverDate(), updateTime: db.serverDate() },
    });
  } else {
    const addRes = await db.collection('store').add({
      data: { ...payload, submitTime: db.serverDate(), createTime: db.serverDate(), updateTime: db.serverDate() },
    });
    storeId = addRes._id;
  }

  // 触发通知管理员云函数（非阻断）
  wx.cloud.callFunction({
    name: 'storeAuthNotify',
    data: { action: 'notifyAdmin', storeId, storeName: payload.storeName },
  }).catch(() => {});

  return app.refreshStore();
}

async function updateStoreBasic(storeId, { storeName, region, street, reporterName, reporterPhone }) {
  const app = getApp();
  const patch = {
    storeName: storeName.trim(),
    region,
    street: street.trim(),
    reporterName: reporterName.trim(),
    reporterPhone: reporterPhone.trim(),
  };

  if (app.globalData.demoMode) {
    const s = mock.state.stores.find((item) => item._id === storeId);
    if (s) Object.assign(s, patch, { updateTime: new Date() });
    app.globalData.store = s ? { ...s } : null;
    return app.globalData.store;
  }

  const db = wx.cloud.database();
  await db.collection('store').doc(storeId).update({
    data: { ...patch, updateTime: db.serverDate() },
  });
  return app.refreshStore();
}

async function updateUserProfile(patch) {
  const app = getApp();
  const userInfo = app.globalData.userInfo;
  if (!userInfo) return null;

  const nextPatch = { ...patch };
  if (nextPatch.avatar && !storage.isCloudFile(nextPatch.avatar) && !nextPatch.avatar.startsWith('data:')) {
    // 数据库只存 fileID，避免临时链接过期
    nextPatch.avatar = await storage.uploadSingle(nextPatch.avatar, 'user-avatar');
  }

  if (app.globalData.demoMode) {
    Object.assign(mock.state.user, nextPatch);
    app.globalData.userInfo = { ...mock.state.user };
    return app.globalData.userInfo;
  }

  const db = wx.cloud.database();
  await db.collection('user').doc(userInfo._id).update({
    data: { ...nextPatch, updateTime: db.serverDate() },
  });
  app.globalData.userInfo = { ...userInfo, ...nextPatch };
  return app.globalData.userInfo;
}

// 管理员接口（通过云函数在服务端校验管理员身份，仅操作门店审核与启停，不涉及业务明细）
async function listAllStores() {
  const app = getApp();
  if (app.globalData.demoMode) {
    return mock.state.stores.map((s) => ({ ...s }));
  }
  const res = await wx.cloud.callFunction({
    name: 'storeAuthNotify',
    data: { action: 'listStores' },
  });
  const result = (res && res.result) || {};
  if (!result.success) {
    throw new Error(result.message || '加载门店列表失败');
  }
  return result.data || [];
}

async function getStoreById(storeId) {
  const app = getApp();
  if (app.globalData.demoMode) {
    const s = mock.state.stores.find((item) => item._id === storeId);
    return s ? { ...s } : null;
  }
  const res = await wx.cloud.callFunction({
    name: 'storeAuthNotify',
    data: { action: 'getStore', storeId },
  });
  const result = (res && res.result) || {};
  if (!result.success) {
    throw new Error(result.message || '加载门店资料失败');
  }
  return result.data || null;
}

async function reviewStore(storeId, status, rejectReason = '') {
  const app = getApp();
  if (app.globalData.demoMode) {
    const s = mock.state.stores.find((item) => item._id === storeId);
    if (s) {
      s.status = status;
      s.rejectReason = status === STORE_STATUS.REJECTED ? rejectReason : '';
      s.reviewTime = new Date();
      s.reviewedBy = app.globalData.openId;
      if (s.ownerOpenId === app.globalData.openId) {
        app.globalData.store = { ...s };
      }
    }
    return s;
  }

  const res = await wx.cloud.callFunction({
    name: 'storeAuthNotify',
    data: {
      action: 'reviewStore',
      storeId,
      status,
      rejectReason,
    },
  });
  const result = (res && res.result) || {};
  if (!result.success) {
    throw new Error(result.message || '审核提交失败');
  }
  return result;
}

// 演示模式便捷切换身份（仅 demoMode 可用）
function switchDemoRole(role, storeStatus) {
  const app = getApp();
  if (!app.globalData.demoMode) return;
  mock.state.role = role;
  app.globalData.role = role;
  if (storeStatus) {
    const s = mock.state.stores.find((item) => item.ownerOpenId === mock.state.openId);
    if (s) {
      s.status = storeStatus;
      app.globalData.store = { ...s };
    }
  }
}

module.exports = {
  initSession,
  getMyStore,
  submitStoreAuth,
  updateStoreBasic,
  updateUserProfile,
  listAllStores,
  getStoreById,
  reviewStore,
  switchDemoRole,
};
