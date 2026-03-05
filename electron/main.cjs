const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { parseString, Builder } = require('xml2js');
const axios = require('axios');
const crypto = require('crypto');

let mainWindow;

const TRANSLATE_API_URL = '-your-api-url-';
const ACCESS_TOKEN = '-your-token-';

const MAX_CONCURRENT = 40;
const REQUEST_INTERVAL = 1000;
let requestQueue = [];
let isProcessingQueue = false;
let requestCount = 0;
let lastResetTime = Date.now();

// 根据 JSON 路径获取值
function getValueByPath(obj, path) {
  if (!path) return obj;
  const keys = path.split('.');
  let result = obj;
  for (const key of keys) {
    if (result === undefined || result === null) break;
    result = result[key];
  }
  return result;
}

// 替换请求参数中的通配符
function replacePlaceholders(str, data) {
  return str.replace(/{(\w+)}/g, (match, key) => {
    return data[key] || match;
  });
}

async function translateText(text, sourceLang, targetLang, apiConfig) {
  try {
    console.log(`>> 执行翻译: ${text} [${sourceLang}] -> ${targetLang}`);
    
    // 使用传递的 API 配置，如果没有则使用默认配置
    const apiUrl = apiConfig?.apiUrl || TRANSLATE_API_URL;
    const method = apiConfig?.method || 'post';
    const requestParamsStr = apiConfig?.requestParams || '{"text":"{text}","source_lang":"{sourceLang}","target_lang":"{targetLang}","access_token":"-your-token-"}';
    const responsePath = apiConfig?.responsePath || 'translated_text';
    
    // 替换请求参数中的通配符
    const replacedParamsStr = replacePlaceholders(requestParamsStr, {
      text: text,
      sourceLang: sourceLang,
      targetLang: targetLang
    });
    
    const requestParams = JSON.parse(replacedParamsStr);
    
    // 构建请求配置
    const requestConfig = {
      method: method,
      url: apiUrl,
      headers: {
        'Content-Type': 'application/json'
      },
      timeout: 10000
    };
    
    // 根据请求方式设置参数
    if (method.toLowerCase() === 'get') {
      requestConfig.params = requestParams;
    } else {
      requestConfig.data = requestParams;
    }
    
    const response = await axios(requestConfig);
    
    // 根据响应路径获取翻译结果
    const translatedText = getValueByPath(response.data, responsePath);
    
    if (translatedText !== undefined) {
      console.log(`>>>> 翻译成功: ${text} [${sourceLang}] -> ${targetLang}` + `>> 翻译结果: ${translatedText}`);
      return {
        success: true,
        value: translatedText
      };
    } else {
      console.log(`>>>> 翻译失败: ${text} [${sourceLang}] -> ${targetLang}` + `>> 翻译结果格式错误: ${response.data}`);
      return {
        success: false,
        message: '翻译结果格式错误'
      };
    }
  } catch (error) {
    console.log(`>>>> 翻译失败: ${text} [${sourceLang}] -> ${targetLang}` + `>> 翻译请求失败: ${error.message} ${JSON.stringify(error.response?.data) || ''}`);
    return {
      success: false,
      message: error.message || '翻译请求失败'
    };
  }
}

async function processQueue() {
  if (isProcessingQueue) return;
  isProcessingQueue = true;
  
  while (requestQueue.length > 0) {
    // 获取第一个请求的 API 配置，如果没有则使用默认配置
    const firstRequest = requestQueue[0];
    const apiConfig = firstRequest?.apiConfig || {};
    const maxConcurrent = apiConfig.maxConcurrent || MAX_CONCURRENT;
    const requestInterval = apiConfig.requestInterval || REQUEST_INTERVAL;
    
    const now = Date.now();
    if (now - lastResetTime >= requestInterval) {
      requestCount = 0;
      lastResetTime = now;
    }
    
    if (requestCount >= maxConcurrent) {
      const waitTime = requestInterval - (now - lastResetTime);
      await new Promise(resolve => setTimeout(resolve, waitTime));
      requestCount = 0;
      lastResetTime = Date.now();
    }
    
    const batch = requestQueue.splice(0, Math.min(maxConcurrent - requestCount, requestQueue.length));
    requestCount += batch.length;
    
    const promises = batch.map(async ({ requestId, text, sourceLang, targetLang, event, apiConfig }) => {
      const result = await translateText(text, sourceLang, targetLang, apiConfig);
      event.reply('base-translated', { 
        requestId, 
        success: result.success, 
        value: result.value,
        message: result.message 
      });
    });
    
    await Promise.all(promises);
  }
  
  isProcessingQueue = false;
}

function addToTranslateQueue(requestId, text, sourceLang, targetLang, event, apiConfig) {
  requestQueue.push({ requestId, text, sourceLang, targetLang, event, apiConfig });
  processQueue();
}

// 解码 XML 实体
function decodeXmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (match, dec) => String.fromCharCode(dec))
    .replace(/&#x([0-9a-fA-F]+);/g, (match, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function createWindow() {
  const preloadPath = path.join(__dirname, 'preload.cjs');
  const iconPath = path.join(__dirname, 'icon.png');
  
  const windowOptions = {
    width: 1400,
    height: 900,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      enableRemoteModule: false
    }
  };
  
  if (fs.existsSync(iconPath)) {
    windowOptions.icon = iconPath;
    console.log(`>> 图标文件存在: ${iconPath}`);
  }else{
    console.log(`XX 图标文件不存在: ${iconPath}`);
  }
  
  mainWindow = new BrowserWindow(windowOptions);

  const isDev = !app.isPackaged;
  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit();
});

function readStringsXml(filePath) {
  return new Promise((resolve, reject) => {
    fs.readFile(filePath, 'utf8', (err, data) => {
      if (err) {
        reject(err);
        return;
      }
      
      // 使用正则表达式按顺序提取所有 string 和 string-array 元素
      const stringArray = [];
      
      // 移除注释和 XML 声明
      const cleanedData = data
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<\?xml[^?]*\?>/g, '');
      
      // 匹配 <resources> 标签内的内容
      const resourcesMatch = cleanedData.match(/<resources[^>]*>([\s\S]*)<\/resources>/i);
      if (!resourcesMatch) {
        resolve([]);
        return;
      }
      
      const content = resourcesMatch[1];
      
      // 按顺序匹配 string 和 string-array 元素
      const elementRegex = /<(string|string-array)(\s+[^>]*)>([\s\S]*?)<\/\1>/gi;
      let match;
      
      while ((match = elementRegex.exec(content)) !== null) {
        const tagName = match[1].toLowerCase();
        const attrsString = match[2];
        const innerContent = match[3].trim();
        
        // 解析所有属性（支持命名空间如 tools:ignore）
        const attrs = {};
        const attrRegex = /([\w:]+)=["']([^"']*)["']/g;
        let attrMatch;
        while ((attrMatch = attrRegex.exec(attrsString)) !== null) {
          attrs[attrMatch[1]] = attrMatch[2];
        }
        
        const name = attrs.name;
        if (!name) continue;
        
        // 调试：检查特定词条
        if (name === 'conenct_device' || name === 'modeldmx') {
          console.log(`解析词条 ${name}:`, { attrsString, attrs });
        }
        
        // 移除 name 属性，保留其他属性
        delete attrs.name;
        
        if (tagName === 'string') {
          stringArray.push({
            name: name,
            value: innerContent,
            type: 'string',
            attrs: Object.keys(attrs).length > 0 ? attrs : undefined
          });
        } else if (tagName === 'string-array') {
          // 提取所有 <item> 内容和属性
          const items = [];
          const itemRegex = /<item(\s+[^>]*)?>([\s\S]*?)<\/item>/gi;
          let itemMatch;
          while ((itemMatch = itemRegex.exec(innerContent)) !== null) {
            const itemAttrsString = itemMatch[1] || '';
            const itemContent = itemMatch[2].trim();
            
            // 解析 item 的属性
            const itemAttrs = {};
            const itemAttrRegex = /([\w:]+)=["']([^"']*)["']/g;
            let itemAttrMatch;
            while ((itemAttrMatch = itemAttrRegex.exec(itemAttrsString)) !== null) {
              itemAttrs[itemAttrMatch[1]] = itemAttrMatch[2];
            }
            
            items.push({
              value: itemContent,
              attrs: Object.keys(itemAttrs).length > 0 ? itemAttrs : undefined
            });
          }
          
          if (items.length > 0) {
            stringArray.push({
              name: name,
              value: items.map(i => i.value).join('|||'),
              type: 'string-array',
              attrs: Object.keys(attrs).length > 0 ? attrs : undefined,
              itemAttrs: items.some(i => i.attrs) ? items.map(i => i.attrs || {}) : undefined
            });
          }
        }
      }
      
      resolve(stringArray);
    });
  });
}

function exportStringsXml(strings, outputPath) {
  return new Promise((resolve, reject) => {
    const builder = new Builder({
      renderOpts: {
        pretty: true,
        indent: '    '
      }
    });
    
    // 保持原始顺序构建 XML 子元素
    const resourceChildren = [];
    for (const item of strings) {
      // 构建属性对象，包含 name 和其他自定义属性
      const attrs = { name: item.name };
      if (item.attrs) {
        Object.assign(attrs, item.attrs);
      }
      
      // 调试：检查特定词条
      if (item.name === 'conenct_device' || item.name === 'modeldmx') {
        console.log(`导出词条 ${item.name}:`, { attrs, type: item.type });
      }
      
      if (!item.type || item.type === 'string') {
        resourceChildren.push({
          string: {
            $: attrs,
            _: decodeXmlEntities(item.value) || ''
          }
        });
      } else if (item.type === 'string-array') {
        const values = item.value.split('|||');
        const items = values.map((v, index) => {
          const itemObj = { _: decodeXmlEntities(v) };
          // 如果有 item 的属性，添加进去
          if (item.itemAttrs && item.itemAttrs[index]) {
            Object.assign(itemObj, { $: item.itemAttrs[index] });
          }
          return itemObj;
        });
        resourceChildren.push({
          'string-array': {
            $: attrs,
            item: items.length === 1 ? items[0] : items
          }
        });
      }
    }
    
    const resources = {
      resources: resourceChildren
    };
    
    const xml = builder.buildObject(resources);
    
    const dirPath = path.dirname(outputPath);
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
    
    fs.writeFile(outputPath, xml, 'utf8', (err) => {
      if (err) {
        reject(err);
        return;
      }
      resolve();
    });
  });
}

function getLanguageFromFolder(folderName) {
  if (folderName === 'values') return 'base';
  const match = folderName.match(/^values-(.+)$/);
  if (!match) return null;
  let lang = match[1];
  lang = lang.replace(/-r([A-Z]{2})/g, '-$1');
  return lang.toLowerCase();
}

// 读取 iOS .xcstrings 文件
function readXcstringsFile(filePath) {
  return new Promise((resolve, reject) => {
    fs.readFile(filePath, 'utf8', (err, data) => {
      if (err) {
        reject(err);
        return;
      }
      
      try {
        const xcstrings = JSON.parse(data);
        const strings = xcstrings.strings || {};
        const sourceLanguage = xcstrings.sourceLanguage || 'en';
        
        // 收集所有语言
        const languagesSet = new Set([sourceLanguage]);
        
        // 转换为统一格式
        const result = Object.entries(strings).map(([key, value]) => {
          const localizations = value.localizations || {};
          
          // 收集该词条的所有语言
          Object.keys(localizations).forEach(lang => languagesSet.add(lang));
          
          // 构建词条对象
          const entry = {
            name: key,
            comment: value.comment || '',
            extractionState: value.extractionState || 'manual',
            type: 'string'
          };
          
          // 添加各语言的翻译
          Object.entries(localizations).forEach(([lang, localization]) => {
            if (localization.stringUnit) {
              entry[lang] = localization.stringUnit.value || '';
            }
          });
          
          return entry;
        });
        
        resolve({
          sourceLanguage,
          languages: Array.from(languagesSet),
          strings: result
        });
      } catch (error) {
        reject(new Error('解析 .xcstrings 文件失败: ' + error.message));
      }
    });
  });
}

// 导出 iOS .xcstrings 文件
function exportXcstringsFile(strings, sourceLanguage, outputPath) {
  return new Promise((resolve, reject) => {
    try {
      // 收集所有语言（除了 name, comment, extractionState, type）
      const languages = new Set();
      strings.forEach(item => {
        Object.keys(item).forEach(key => {
          if (!['name', 'comment', 'extractionState', 'type', 'index', '_modified'].includes(key)) {
            languages.add(key);
          }
        });
      });
      
      // 构建 .xcstrings 结构
      const xcstringsData = {
        sourceLanguage,
        strings: {},
        version: '1.1'
      };
      
      strings.forEach(item => {
        const localizations = {};
        
        languages.forEach(lang => {
          const value = item[lang];
          if (value && value.trim()) {
            localizations[lang] = {
              stringUnit: {
                state: 'translated',
                value: value
              }
            };
          }
        });
        
        xcstringsData.strings[item.name] = {
          comment: item.comment || '',
          extractionState: item.extractionState || 'manual',
          localizations
        };
      });
      
      fs.writeFile(outputPath, JSON.stringify(xcstringsData, null, 2), 'utf8', (err) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    } catch (error) {
      reject(error);
    }
  });
}

async function readResDirectory(resDirPath) {
  const items = fs.readdirSync(resDirPath, { withFileTypes: true });
  
  const allDirs = items.filter(item => item.isDirectory() && item.name.startsWith('values')).map(i => i.name);
  console.log('所有values目录:', allDirs);
  
  const valuesDirs = items
    .filter(item => item.isDirectory() && item.name.startsWith('values') && !item.name.startsWith('values-'))
    .map(item => item.name);
  
  const valuesLangDirs = items
    .filter(item => item.isDirectory() && item.name.match(/^values-[a-zA-Z]+(-r[A-Z]{2})?$/))
    .map(item => item.name);
  
  console.log('语言目录:', valuesLangDirs);
  
  const allValuesDirs = [...valuesDirs, ...valuesLangDirs];
  
  const languages = allValuesDirs.map(getLanguageFromFolder).filter(Boolean);
  languages.sort((a, b) => {
    if (a === 'base') return -1;
    if (b === 'base') return 1;
    const aOrder = ['zh', 'en', 'ja', 'ko', 'fr', 'de', 'es', 'it', 'pt', 'ru', 'nl', 'pl', 'sv', 'th', 'vi'];
    const aIndex = aOrder.indexOf(a);
    const bIndex = aOrder.indexOf(b);
    if (aIndex !== -1 && bIndex !== -1) return aIndex - bIndex;
    if (aIndex !== -1) return -1;
    if (bIndex !== -1) return 1;
    return a.localeCompare(b);
  });
  
  const languageData = {};
  
  const readPromises = languages.map(async (lang) => {
    let folderName = lang === 'base' ? 'values' : `values-${lang}`;
    
    if (lang !== 'base') {
      const foundDir = allValuesDirs.find(d => getLanguageFromFolder(d) === lang);
      if (foundDir) folderName = foundDir;
    }
    
    const xmlPath = path.join(resDirPath, folderName, 'strings.xml');
    console.log('读取语言:', lang, '文件夹:', folderName, '路径:', xmlPath, '存在:', fs.existsSync(xmlPath));
    
    if (fs.existsSync(xmlPath)) {
      const strings = await readStringsXml(xmlPath);
      if (lang === 'base') {
        const arrays = strings.filter(s => s.type === 'string-array');
        console.log('base数组:', arrays.slice(0, 2));
      }
      return { lang, strings };
    }
    return { lang, strings: [] };
  });
  
  const results = await Promise.all(readPromises);
  results.forEach(({ lang, strings }) => {
    languageData[lang] = strings;
  });
  
  // 使用 base 语言的顺序作为基准，保持原始 XML 顺序
  const baseStrings = languageData['base'] || [];
  const baseOrder = baseStrings.map(item => item.name);
  
  // 收集所有其他语言的词条（base 中没有的）
  const otherNames = [];
  for (const lang of languages) {
    if (lang === 'base' || !languageData[lang]) continue;
    for (const item of languageData[lang]) {
      if (!baseOrder.includes(item.name) && !otherNames.includes(item.name)) {
        otherNames.push(item.name);
      }
    }
  }
  
  // base 语言的词条按原始顺序，其他语言的词条追加在后面
  const sortedNames = [...baseOrder, ...otherNames.sort()];
  
  const baseItems = languageData['base'] || [];
  const rows = sortedNames.map((name, index) => {
    const row = { index: index + 1, name };
    const baseItem = baseItems.find(item => item.name === name);
    
    // 查找第一个有该词条的语言来确定类型和base值
    let firstItem = baseItem;
    if (!firstItem) {
      for (const lang of languages) {
        const item = languageData[lang]?.find(item => item.name === name);
        if (item) {
          firstItem = item;
          break;
        }
      }
    }
    row.type = firstItem?.type || 'string';
    row.attrs = firstItem?.attrs;
    row.itemAttrs = firstItem?.itemAttrs;
    
    for (const lang of languages) {
      const langItem = languageData[lang]?.find(item => item.name === name);
      row[lang] = langItem ? langItem.value : '';
    }
    return row;
  });
  
  const languageFolders = {};
  allValuesDirs.forEach(dir => {
    const lang = getLanguageFromFolder(dir);
    if (lang) languageFolders[lang] = dir;
  });
  
  console.log('准备返回数据:', { languages: languages.length, rows: rows.length });
  console.log('语言文件夹映射:', languageFolders);
  console.log('带attrs的词条:', rows.filter(r => r.attrs).slice(0, 3).map(r => ({ name: r.name, attrs: r.attrs })));
  // 检查特定词条
  const targetRows = rows.filter(r => r.name === 'conenct_device' || r.name === 'modeldmx');
  console.log('目标词条:', targetRows.map(r => ({ name: r.name, attrs: r.attrs, type: r.type })));
  return { languages, rows, resDirPath, languageFolders };
}

ipcMain.on('open-res-dialog', async (event) => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
      title: '选择Android res目录'
    });
    
    if (result.canceled) {
      event.reply('res-dialog-canceled');
      return;
    }
    
    const resPath = result.filePaths[0];
    
    if (!fs.existsSync(resPath)) {
      throw new Error('目录不存在: ' + resPath);
    }
    
    const data = await readResDirectory(resPath);
    console.log('发送数据到前端');
    event.reply('res-loaded', data);
    console.log('数据已发送');
  } catch (error) {
    event.reply('error', error.message);
  }
});

ipcMain.on('reload-res', async (event, resPath) => {
  try {
    if (!fs.existsSync(resPath)) {
      throw new Error('目录不存在: ' + resPath);
    }
    
    const data = await readResDirectory(resPath);
    event.reply('res-loaded', data);
  } catch (error) {
    event.reply('error', error.message);
  }
});

ipcMain.on('translate-cell', async (event, { text, fromLang, toLang }) => {
  try {
    const result = await translateText(text, toLang);
    event.reply('cell-translated', { 
      text: result.success ? result.value : text, 
      toLang,
      error: result.success ? null : result.message
    });
  } catch (error) {
    event.reply('error', error.message);
  }
});

// 翻译 base 值到目标语言
ipcMain.on('translate-base', async (event, { requestId, text, sourceLang, targetLang, apiConfig }) => {
  console.log(`翻译请求: ${text} [${sourceLang}] -> ${targetLang}`);
  addToTranslateQueue(requestId, text, sourceLang, targetLang, event, apiConfig);
});

ipcMain.on('translate-all-empty', async (event, { rows, baseLang, targetLang }) => {
  try {
    const translated = rows.map(row => ({
      ...row,
      [targetLang]: row[targetLang] || `[${targetLang}] ${row[baseLang]}`
    }));
    
    setTimeout(() => {
      event.reply('all-translated', { rows: translated, targetLang });
    }, 500);
  } catch (error) {
    event.reply('error', error.message);
  }
});

ipcMain.on('export-all', async (event, { rows, languages, resDirPath, languageFolders, exportOrder }) => {
  try {
    for (const lang of languages) {
      if (lang === 'base') continue;
      
      const folderName = languageFolders[lang] || `values-${lang}`;
      const folderPath = path.join(resDirPath, folderName);
      const xmlPath = path.join(folderPath, 'strings.xml');
      
      // 读取原始XML文件获取顺序
      let orderedRows = rows;
      if (exportOrder === 'original' && fs.existsSync(xmlPath)) {
        try {
          const originalStrings = await readStringsXml(xmlPath);
          const originalOrder = originalStrings.map(s => s.name);
          // 按原始顺序排序，原始文件中没有的按当前顺序追加
          const rowMap = new Map(rows.map(r => [r.name, r]));
          orderedRows = [
            ...originalOrder.map(name => rowMap.get(name)).filter(Boolean),
            ...rows.filter(r => !originalOrder.includes(r.name))
          ];
          console.log('读取原始顺序成功:', originalOrder);
        } catch (e) {
          console.log('读取原始顺序失败，使用base顺序:', e.message);
        }
      }
      
      const strings = orderedRows
        .filter(row => row[lang] && row[lang].trim())
        .map(row => ({
          name: row.name,
          value: row[lang],
          type: row.type,
          attrs: row.attrs,
          itemAttrs: row.itemAttrs
        }));
      
      if (strings.length === 0) {
        const builder = new Builder();
        const xml = builder.buildObject({ resources: {} });
        const dirPath = path.dirname(xmlPath);
        if (!fs.existsSync(dirPath)) {
          fs.mkdirSync(dirPath, { recursive: true });
        }
        fs.writeFileSync(xmlPath, xml, 'utf8');
        continue;
      }
      
      await exportStringsXml(strings, xmlPath);
    }
    
    event.reply('all-exported');
  } catch (error) {
    event.reply('error', error.message);
  }
});

// iOS: 打开 .xcstrings 文件对话框
ipcMain.on('open-xcstrings-dialog', async (event) => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      title: '选择 iOS Localizable.xcstrings 文件',
      filters: [
        { name: 'String Catalog', extensions: ['xcstrings'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    
    if (result.canceled) {
      event.reply('xcstrings-dialog-canceled');
      return;
    }
    
    const filePath = result.filePaths[0];
    
    if (!fs.existsSync(filePath)) {
      throw new Error('文件不存在: ' + filePath);
    }
    
    const data = await readXcstringsFile(filePath);
    console.log('发送 iOS 数据到前端');
    event.reply('xcstrings-loaded', { ...data, filePath });
    console.log('iOS 数据已发送');
  } catch (error) {
    event.reply('error', error.message);
  }
});

// iOS: 重新加载 .xcstrings 文件
ipcMain.on('reload-xcstrings', async (event, filePath) => {
  try {
    if (!fs.existsSync(filePath)) {
      throw new Error('文件不存在: ' + filePath);
    }
    
    const data = await readXcstringsFile(filePath);
    event.reply('xcstrings-loaded', { ...data, filePath });
  } catch (error) {
    event.reply('error', error.message);
  }
});

// iOS: 导出 .xcstrings 文件
ipcMain.on('export-xcstrings', async (event, { rows, sourceLanguage, filePath }) => {
  try {
    await exportXcstringsFile(rows, sourceLanguage, filePath);
    event.reply('xcstrings-exported');
  } catch (error) {
    event.reply('error', error.message);
  }
});
