function isCloudFile(path) {
  return typeof path === 'string' && path.startsWith('cloud://');
}

function isRemoteOrData(path) {
  return typeof path === 'string' && (
    path.startsWith('cloud://') ||
    path.startsWith('http://') ||
    path.startsWith('https://') ||
    path.startsWith('data:')
  );
}

/**
 * 上传单张本地图片到云存储；演示模式或已是云端 fileID 时直接透传
 */
async function uploadSingle(localPath, folder = 'uploads') {
  if (!localPath) return '';
  if (isCloudFile(localPath) || localPath.startsWith('data:')) return localPath;

  const app = getApp();
  if (app && app.globalData && app.globalData.demoMode) {
    return localPath;
  }

  const ext = (localPath.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) || 'jpg';
  const cloudPath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const res = await wx.cloud.uploadFile({
    cloudPath,
    filePath: localPath,
  });
  return res.fileID;
}

/**
 * 批量上传图片（兼容真机 wxfile:// 与开发者工具 http://tmp/，保留已上传 cloud://）
 */
async function uploadMany(paths = [], folder = 'uploads') {
  if (!Array.isArray(paths) || paths.length === 0) return [];
  const valid = paths.filter(Boolean);
  if (valid.length === 0) return [];
  return Promise.all(valid.map((p) => uploadSingle(p, folder)));
}

/**
 * 批量将 cloud:// fileID 换取临时 HTTPS URL（演示/非云路径直接原样返回）
 */
async function resolveTempUrls(fileIds = []) {
  const uniqueCloud = [...new Set((fileIds || []).filter(isCloudFile))];
  const map = {};
  if (uniqueCloud.length === 0) return map;

  const app = getApp();
  if (app && app.globalData && app.globalData.demoMode) {
    uniqueCloud.forEach((id) => { map[id] = id; });
    return map;
  }

  // 微信 getTempFileURL 单次最多 50 个，自动分片
  for (let i = 0; i < uniqueCloud.length; i += 50) {
    const chunk = uniqueCloud.slice(i, i + 50);
    try {
      const res = await wx.cloud.getTempFileURL({ fileList: chunk });
      (res.fileList || []).forEach((item) => {
        if (item.fileID && item.tempFileURL) {
          map[item.fileID] = item.tempFileURL;
        }
      });
    } catch (err) {
      console.error('换取临时图片链接失败:', err);
    }
  }
  return map;
}

async function deleteCloudFiles(fileIds = []) {
  const targets = [...new Set((fileIds || []).filter(isCloudFile))];
  if (targets.length === 0) return;
  const app = getApp();
  if (app && app.globalData && app.globalData.demoMode) return;

  for (let i = 0; i < targets.length; i += 50) {
    try {
      await wx.cloud.deleteFile({ fileList: targets.slice(i, i + 50) });
    } catch (err) {
      console.error('删除云文件失败:', err);
    }
  }
}

module.exports = {
  isCloudFile,
  isRemoteOrData,
  uploadSingle,
  uploadMany,
  resolveTempUrls,
  deleteCloudFiles,
};
