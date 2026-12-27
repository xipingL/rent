const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();

exports.main = async () => {
  const { OPENID } = cloud.getWXContext();
  let role = 'merchant';
  try {
    const res = await db.collection('user').where({ openId: OPENID }).limit(1).get();
    if (res.data && res.data.length > 0 && res.data[0].role === 'admin') {
      role = 'admin';
    }
  } catch (err) {
    console.error('查询用户角色失败:', err);
  }
  return { openId: OPENID, role };
};
