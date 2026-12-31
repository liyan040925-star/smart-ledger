// ===== 配置读写模块(JSON 文件存储) =====
const fs = require('fs');
const path = require('path');
const CONFIG_FILE = path.join(__dirname, 'configs.json');

function loadConfigs() {
  try { return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch { return {}; }
}
function saveConfigs(configs) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(configs, null, 2), 'utf8');
}
function getConfig(platformId) {
  const configs = loadConfigs();
  return configs[platformId] || configs['default'] || null;
}
function saveConfig(platformId, config) {
  const configs = loadConfigs();
  configs[platformId] = { ...config, platformId };
  saveConfigs(configs);
  return configs[platformId];
}
module.exports = { loadConfigs, saveConfigs, getConfig, saveConfig, CONFIG_FILE };
