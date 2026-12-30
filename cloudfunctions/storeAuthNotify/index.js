const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();

const AUTH_RESULT_TEMPLATE = process.env.STORE_AUTH_RESULT_TMPL || 'REPLACE_WITH_AUTH_RESULT_TEMPLATE_ID';
const ADMIN_REVIEW_TEMPLATE = process.env.ADMIN_PENDING_REVIEW_TMPL || 'REPLACE_WITH_ADMIN_REVIEW_TEMPLATE_ID';

function formatTime(date) {
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const REQUIRED_COLLECTIONS = ['user', 'store', 'car', 'rental', 'sale', 'operation_log'];

async function ensureAdmin(openId) {
  const adminRes = await db.collection('user').where({ openId, role: 'admin' }).limit(1).get();
  return Boolean(adminRes.data && adminRes.data.length > 0);
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { action } = event || {};

  if (action === 'initCollections') {
    const results = {};
    for (const name of REQUIRED_COLLECTIONS) {
      try {
        await db.createCollection(name);
        results[name] = 'created';
      } catch (err) {
        const msg = String((err && err.message) || err || '');
        if (msg.includes('exist') || msg.includes('Table exist') || msg.includes('-501001')) {
          results[name] = 'exists';
        } else {
          results[name] = `error: ${msg}`;
        }
      }
    }
    return { success: true, results };
  }

  if (action === 'listStores') {
    if (!(await ensureAdmin(OPENID))) {
      return { success: false, message: '无管理员权限' };
    }
    const batchSize = 100;
    let all = [];
    for (let page = 0; page < 30; page += 1) {
      const res = await db.collection('store')
        .orderBy('submitTime', 'desc')
        .skip(page * batchSize)
        .limit(batchSize)
        .get();
      const rows = res.data || [];
      all = all.concat(rows);
      if (rows.length < batchSize) break;
    }
    return { success: true, data: all };
  }

  if (action === 'getStore') {
    if (!(await ensureAdmin(OPENID))) {
      return { success: false, message: '无管理员权限' };
    }
    const { storeId } = event;
    if (!storeId) return { success: false, message: '缺少门店 ID' };
    const res = await db.collection('store').doc(storeId).get();
    return { success: true, data: res.data || null };
  }

  if (action === 'notifyAdmin') {
    const { storeId, storeName } = event;
    const admins = await db.collection('user').where({ role: 'admin' }).get();
    const list = admins.data || [];
    let sent = 0;
    await Promise.allSettled(
      list.map(async (admin) => {
        if (!admin.openId) return;
        await cloud.openapi.subscribeMessage.send({
          touser: admin.openId,
          templateId: ADMIN_REVIEW_TEMPLATE,
          page: `subPackages/admin/pages/admin-review/admin-review?id=${storeId}`,
          data: {
            thing1: { value: (storeName || '新门店认证申请').slice(0, 20) },
            time2: { value: formatTime(Date.now()) },
          },
        });
        sent += 1;
      })
    );
    return { success: true, sent };
  }

  if (action === 'reviewStore') {
    // 严格在服务端校验管理员身份
    if (!(await ensureAdmin(OPENID))) {
      return { success: false, message: '无管理员权限' };
    }

    const { storeId, status, rejectReason = '' } = event;
    if (!['approved', 'rejected', 'disabled'].includes(status)) {
      return { success: false, message: '非法状态参数' };
    }

    const storeRes = await db.collection('store').doc(storeId).get();
    const store = storeRes.data;
    if (!store) return { success: false, message: '门店记录不存在' };

    await db.collection('store').doc(storeId).update({
      data: {
        status,
        rejectReason: status === 'rejected' ? rejectReason : '',
        reviewedBy: OPENID,
        reviewTime: db.serverDate(),
        updateTime: db.serverDate(),
      },
    });

    // 若审核通过，同步绑定 user.storeId
    if (status === 'approved' && store.ownerOpenId) {
      await db.collection('user').where({ openId: store.ownerOpenId }).update({
        data: { storeId, updateTime: db.serverDate() },
      });
    }

    // 推送审核结果给门店
    if (store.ownerOpenId && (status === 'approved' || status === 'rejected')) {
      try {
        await cloud.openapi.subscribeMessage.send({
          touser: store.ownerOpenId,
          templateId: AUTH_RESULT_TEMPLATE,
          page: status === 'approved' ? 'pages/home/home' : 'pages/auth-gate/auth-gate',
          data: {
            thing1: { value: (store.storeName || '门店认证').slice(0, 20) },
            phrase2: { value: status === 'approved' ? '审核通过' : '审核驳回' },
            thing3: { value: (status === 'approved' ? '已解锁全部门店功能' : (rejectReason || '请核对资料后重新提交')).slice(0, 20) },
          },
        });
      } catch (err) {
        console.error('发送审核结果订阅消息失败:', err.message);
      }
    }

    return { success: true, status };
  }

  return { success: false, message: '未知 action' };
};
