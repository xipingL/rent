const mock = require('./mock-store');
const { fetchAll } = require('./db-helper');
const { ACTION_TEXT } = require('../config/constants');
const { formatDateTime } = require('../utils/date');

async function addLog({ action, collection, record_id, car_id, remark }) {
  const app = getApp();
  const { openId, storeId, demoMode } = app.globalData;
  if (!openId) return;

  const row = {
    storeId: storeId || openId,
    operator: openId,
    action,
    collection,
    record_id: record_id || '',
    car_id: car_id || '',
    remark: remark || '',
  };

  if (demoMode) {
    mock.state.logs.unshift({
      _id: mock.uid('log'),
      ...row,
      createTime: new Date(),
    });
    return;
  }

  try {
    const db = wx.cloud.database();
    await db.collection('operation_log').add({
      data: { ...row, createTime: db.serverDate() },
    });
  } catch (err) {
    console.error('写入操作日志失败:', err);
  }
}

async function listLogs() {
  const app = getApp();
  const { openId, storeId, demoMode } = app.globalData;
  let logs = [];
  if (demoMode) {
    logs = mock.state.logs.map((l) => ({ ...l }));
  } else {
    logs = await fetchAll('operation_log', { storeId: storeId || openId }, 'createTime', 'desc');
  }

  return logs.map((l) => ({
    ...l,
    actionLabel: ACTION_TEXT[l.action] || '业务操作',
    createTimeStr: formatDateTime(l.createTime),
  }));
}

module.exports = {
  addLog,
  listLogs,
};
