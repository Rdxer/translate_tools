<template>
  <div class="app">
    <div class="header">
      <h1>词条翻译工具</h1>
      <div class="header-actions">
        <el-radio-group v-model="projectType" style="margin-right: 10px">
          <el-radio-button label="android">Android</el-radio-button>
          <el-radio-button label="ios">iOS</el-radio-button>
        </el-radio-group>
        <el-button type="primary" @click="openProjectFile">
          {{ projectType === 'android' ? '选择res目录' : '选择.xcstrings文件' }}
        </el-button>
        <el-button 
          type="warning" 
          v-if="resDirPath || xcstringsPath" 
          @click="reloadProject"
        >
          重新加载
        </el-button>
        <el-button 
          type="success" 
          @click="translateAllEmpty"
          :disabled="(!resDirPath && !xcstringsPath) || !languages.length"
        >
          一键翻译空值
        </el-button>
        <el-button 
          type="danger" 
          @click="clearAll"
          :disabled="(!resDirPath && !xcstringsPath) || !languages.length"
        >
          全部清空
        </el-button>
        <el-button 
          type="warning" 
          @click="exportAll"
          :disabled="(!resDirPath && !xcstringsPath) || !languages.length"
        >
          导出全部
        </el-button>
        <el-select v-if="projectType === 'android'" v-model="exportOrder" style="width: 140px; margin-left: 10px">
          <el-option label="按base顺序" value="base" />
          <el-option label="按原始顺序" value="original" />
        </el-select>
        <el-button type="info" @click="settingsDrawer = true" style="margin-left: 10px">
          设置
        </el-button>
      </div>
    </div>
    
    <div v-if="languages.length" class="toolbar">
      <span>{{ projectType === 'android' ? '目录' : '文件' }}: {{ resDirPath || xcstringsPath }}</span>
      <span style="margin-left: 20px">语言: {{ languages.length }} | 词条: {{ filteredRows.length }}</span>
      <el-input
        v-model="searchText"
        placeholder="搜索词条名或内容"
        style="width: 200px; margin-left: 20px"
        clearable
      />
      <el-select v-model="sortOrder" style="width: 140px; margin-left: 10px">
        <el-option label="按原始顺序" value="original" />
        <el-option label="按key名称" value="name" />
      </el-select>
      <el-checkbox v-model="showEmptyOnly" style="margin-left: 10px">只显示有空值</el-checkbox>
      <span style="margin-left: auto"> | 共 {{ filteredRows.length }} 条</span>
    </div>
    
    <div v-if="languages.length" class="table-container">
      <el-table 
        ref="tableRef"
        :data="displayRows" 
        border 
        stripe
        height="calc(100vh - 200px)"
        :cell-class-name="getCellClassName"
        @scroll="handleScroll"
      >
        <el-table-column prop="index" label="#" width="60" fixed />
        
        <el-table-column label="操作" width="100" fixed>
          <template #default="{ row }">
            <el-button 
              size="small" 
              type="primary" 
              link
              @click="autoTranslateRow(row)"
              title="翻译空值"
            >
              自动
            </el-button>
            <el-button 
              size="small" 
              type="danger" 
              link
              @click="clearRow(row)"
              title="清空该行"
            >
              清空
            </el-button>
          </template>
        </el-table-column>
        
        <el-table-column label="词条名" width="180" fixed>
          <template #default="{ row }">
            <span v-if="row.type === 'string-array'" style="color: #e6a23c">[数组]</span> {{ row.name }}
          </template>
        </el-table-column>
        
        <el-table-column 
          v-for="lang in languages" 
          :key="lang"
          :prop="lang"
          :label="getLangDisplayName(lang) + ' (' + lang + ')'"
          min-width="200"
        >
          <template #header>
            <div class="lang-header">
              <span>{{ getLangDisplayName(lang) + ' (' + lang + ')' }}</span>
              <div class="lang-actions" v-if="lang !== (projectType === 'android' ? 'base' : sourceLanguage)">
                <el-button 
                  size="small" 
                  type="primary" 
                  link
                  @click="autoTranslateLang(lang)"
                  title="自动翻译空值"
                >
                  自动
                </el-button>
                <el-button 
                  size="small" 
                  type="danger" 
                  link
                  @click="clearLang(lang)"
                  title="清空该语言"
                >
                  清空
                </el-button>
              </div>
            </div>
          </template>
          <template #default="{ row, $index }">
            <div 
              class="cell-content" 
              :class="{ 'is-empty': !row[lang], 'is-modified': row._modified && row[lang] }"
              @click="openEditDialog(row, lang)"
            >
              {{ row[lang] || '(空)' }}
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>
    
    <div v-else class="empty-state">
      <el-empty :description="projectType === 'android' ? '请选择 Android res 目录' : '请选择 iOS .xcstrings 文件'">
        <el-button type="primary" @click="openProjectFile">
          {{ projectType === 'android' ? '选择res目录' : '选择.xcstrings文件' }}
        </el-button>
      </el-empty>
    </div>
    
    <el-dialog
      v-model="editDialogVisible"
      title="编辑翻译"
      width="500px"
    >
      <div v-if="editRow">
        <p><strong>词条:</strong> {{ editRow.name }}</p>
        <p><strong>当前语言:</strong> {{ editLang }}</p>
        <p v-if="editLang !== (projectType === 'android' ? 'base' : sourceLanguage)">
          <strong>{{ projectType === 'android' ? 'base' : sourceLanguage }}:</strong> 
          {{ editRow[projectType === 'android' ? 'base' : sourceLanguage] || '(空)' }}  
          <el-button type="primary" size="mini" @click="translateBase(editRow, editLang)">翻译成>{{ editLang }}</el-button>
        </p>
        <el-input
          v-model="editValue"
          type="textarea"
          :rows="4"
          placeholder="请输入翻译内容"
        />
        <p v-if="editRow.type === 'string-array'" style="color: #909399; font-size: 12px; margin-top: 8px;">
          提示: 数组值回车换行分隔多个元素
        </p>
      </div>
      <template #footer>
        <el-button @click="editDialogVisible = false, editValue = '', saveEdit()" type="danger">清空</el-button>
        <el-button @click="editDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="saveEdit">确认</el-button>
      </template>
    </el-dialog>
    
    <el-drawer
      v-model="settingsDrawer"
      title="设置"
      direction="rtl"
      size="400px"
    >
      <div class="settings-content">
        <div style="margin-top: 20px; padding-bottom: 20px; border-bottom: 1px solid #eee;">
          <el-button type="info" @click="exportAllConfig">导出全部配置</el-button>
          <el-button type="primary" @click="importAllConfig">导入全部配置</el-button>
          <el-button type="success" @click="saveAllConfig">全部保存</el-button>
        </div>

        <h4>翻译接口配置</h4>
        <p class="settings-desc">配置自定义翻译 API 的参数</p>
        
        <div class="api-config" style="margin-top: 10px;">
          <el-form label-width="120px">
            <el-form-item label="API URL">
              <el-input v-model="apiConfig.apiUrl" placeholder="请输入翻译 API URL" style="width: 400px" />
            </el-form-item>
            <el-form-item label="请求方式">
              <el-select v-model="apiConfig.method" style="width: 150px">
                <el-option label="POST" value="post" />
                <el-option label="GET" value="get" />
              </el-select>
            </el-form-item>
            <el-form-item label="请求参数">
              <el-input 
                v-model="apiConfig.requestParams" 
                type="textarea" 
                :rows="9" 
                placeholder='请输入请求参数 JSON\n示例：{"q":"{text}","from":"{sourceLang}","to":"{targetLang}"}'
                style="width: 400px; font-family: monospace; font-size: 12px;" 
              />
            </el-form-item>
            <el-form-item label="响应JSON路径">
              <el-input v-model="apiConfig.responsePath" placeholder="请输入翻译结果的 JSON 路径，如: data.translated" style="width: 400px" />
            </el-form-item>
            <el-form-item label="并发限制">
              <el-input-number v-model="apiConfig.maxConcurrent" :min="1" :max="100" style="width: 100px" />
            </el-form-item>
            <el-form-item label="请求延迟(ms)">
              <el-input-number v-model="apiConfig.requestInterval" :min="100" :max="5000" style="width: 100px" />
            </el-form-item>
          </el-form>
        </div>
        
        <div style="margin-top: 20px;">
          <el-button type="info" @click="exportApiConfig">导出</el-button>
          <el-button type="primary" @click="importApiConfig">导入</el-button>
          <el-button type="info" @click="resetApiConfig">重置</el-button>
          <el-button type="success" @click="saveApiConfig">保存</el-button>
        </div>

        <h4 style="margin-top: 30px;">语言代码映射</h4>
        <p class="settings-desc">配置 Android 文件夹名称与翻译接口语言代码的映射关系</p>
        
        <el-table :data="languageMappingList" border size="small" v-if="languageMappingList.length">
          <el-table-column prop="folder" label="文件夹名称" width="120" />
          <el-table-column label="翻译语言代码" width="150">
            <template #default="{ row }">
              <el-input 
                v-model="row.code" 
                size="small" 
                placeholder="语言代码" 
                @change="updateMapping(row.folder, row.code)"
              />
            </template>
          </el-table-column>
          <el-table-column label="操作" width="70">
            <template #default="{ row, $index }">
              <el-button type="danger" link size="small" @click="removeMapping($index)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
        
        <div class="add-mapping" style="margin-top: 10px;">
          <el-input v-model="newMappingFolder" placeholder="文件夹名" size="small" style="width: 120px; margin-right: 10px" />
          <el-input v-model="newMappingCode" placeholder="语言代码" size="small" style="width: 120px; margin-right: 10px" />
          <el-button type="primary" size="small" @click="addMapping">添加</el-button>
        </div>
        
        <div class="common-codes" style="margin-top: 20px;">
          <h5>常用语言代码参考</h5>
          <div class="code-list">
            <el-tag v-for="item in commonLangCodes" :key="item.code" size="small" style="margin: 2px;">
              {{ item.code }} ({{ item.name }})
            </el-tag>
          </div>
        </div>
        
        <div style="margin-top: 20px;">    
          <el-button type="info" @click="exportLanguageMappings">导出</el-button>
          <el-button type="primary" @click="importLanguageMappings">导入</el-button>
          <el-button type="info" @click="resetLanguageMappings">重置</el-button>
          <el-button type="success" @click="saveLanguageMappings">保存</el-button>
        </div>

        <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #eee;">
          <h4>关于</h4>
          <div style="margin-top: 15px; font-size: 14px; color: #666;">
            <p>版本: {{ packageInfo.version }}</p>
            <p style="margin-top: 8px;">
              <a href="https://github.com/rdxer" target="_blank" style="color: #409EFF; text-decoration: none;">
                GitHub: @rdxer
              </a>
            </p>
            <p style="margin-top: 8px;">作者: {{ packageInfo.author }}</p>
            <p style="margin-top: 8px; font-size: 12px; color: #999;">
              词条翻译工具 - 支持 Android 和 iOS 项目的多语言翻译
            </p>
          </div>
        </div>
      </div>
    </el-drawer>
  </div>
</template>

<script setup>
import { ref, onMounted, computed, shallowRef, nextTick, watch, markRaw, triggerRef } from 'vue';
import { ElMessage, ElLoading } from 'element-plus';
import packageInfo from '../package.json';


const languages = ref([]);
const rows = shallowRef([]);
const resDirPath = ref('');
const xcstringsPath = ref('');
const languageFolders = ref({});
const searchText = ref('');
const tableRef = ref(null);
const sortOrder = ref('original');
const showEmptyOnly = ref(false);
const exportOrder = ref('original');
const editDialogVisible = ref(false);
const editRow = ref(null);
const editLang = ref('');
const editValue = ref('');
const settingsDrawer = ref(false);
const newMappingFolder = ref('');
const newMappingCode = ref('');
const projectType = ref('android');
const sourceLanguage = ref('en');
let scrollTimeout = null;

const commonLangCodes = [
  { code: 'zh', name: '中文' },
  { code: 'en', name: '英语' },
  { code: 'ja', name: '日语' },
  { code: 'ko', name: '韩语' },
  { code: 'es', name: '西班牙语' },
  { code: 'fr', name: '法语' },
  { code: 'de', name: '德语' },
  { code: 'ru', name: '俄语' },
  { code: 'pt', name: '葡萄牙语' },
  { code: 'it', name: '意大利语' },
  { code: 'ar', name: '阿拉伯语' },
  { code: 'th', name: '泰语' },
  { code: 'vi', name: '越南语' },
  { code: 'id', name: '印尼语' },
  { code: 'ms', name: '马来语' },
  { code: 'tr', name: '土耳其语' },
  { code: 'pl', name: '波兰语' },
  { code: 'nl', name: '荷兰语' },
  { code: 'hi', name: '印地语' },
];

// 语言代码到中文名称的映射
const LANG_NAME_MAP = {
  'base': '基础语言',
  'zh': '中文',
  'zh-rCN': '中文(简体)',
  'zh-rTW': '中文(繁体)',
  'zh-cn': '中文(简体)',
  'zh-tw': '中文(繁体)',
  'zh-hk': '中文(繁体)',
  'zh-Hans': '中文(简体)',
  'zh-Hant': '中文(繁体)',
  'en': '英语',
  'en-rUS': '英语(美国)',
  'en-rGB': '英语(英国)',
  'ja': '日语',
  'ko': '韩语',
  'es': '西班牙语',
  'fr': '法语',
  'de': '德语',
  'ru': '俄语',
  'pt': '葡萄牙语',
  'pt-rBR': '葡萄牙语(巴西)',
  'it': '意大利语',
  'ar': '阿拉伯语',
  'th': '泰语',
  'vi': '越南语',
  'id': '印尼语',
  'ms': '马来语',
  'tr': '土耳其语',
  'pl': '波兰语',
  'nl': '荷兰语',
  'hi': '印地语',
  'sv': '瑞典语',
};

// 获取语言的中文显示名称
function getLangDisplayName(langCode) {
  return LANG_NAME_MAP[langCode] || langCode;
}

// https://help.aliyun.com/zh/machine-translation/support/supported-languages-and-codes?spm=api-workbench.api_explorer.0.0.1f3b4eecwjl7cj
const DEFAULT_LANGUAGE_MAPPINGS = {
  // Android
  'zh-rCN': 'zh',
  'zh-rTW': 'zh-tw',
  'zh-cn': 'zh',
  'zh-tw': 'zh-tw',
  'zh-hk': 'zh-tw',
  // iOS
  'zh-Hans': 'zh',
  'zh-Hant': 'zh-tw',
  
  // 安卓的默认语言为英语，可以修改为其他语言，或者设置为 auto
  'base': 'en',
  // 其他语言代码映射
  'ja': 'ja',
  'ko': 'ko',
  'en': 'en',
  'en-rUS': 'en',
  'en-rGB': 'en',
  'es': 'es',
  'fr': 'fr',
  'de': 'de',
  'ru': 'ru',
  'pt': 'pt',
  'pt-rBR': 'pt',
  'it': 'it',
  'ar': 'ar',
  'th': 'th',
  'vi': 'vi',
  'id': 'id',
  'ms': 'ms',
  'tr': 'tr',
  'pl': 'pl',
  'nl': 'nl',
  'hi': 'hi',
};

const languageMappings = ref({ ...DEFAULT_LANGUAGE_MAPPINGS });
const languageMappingList = computed({
  get: () => {
    return Object.entries(languageMappings.value).map(([folder, code]) => ({
      folder,
      code
    }));
  }
  // set: (list) => {
  //   console.log(`>> 输入映射列表: ${JSON.stringify(list)}`);
  //   const newMappings = {};
  //   list.forEach(item => {
  //     // if (item.folder && item.code) {
  //     //   newMappings[item.folder] = item.code;
  //     // }
  //     // 只有当 folder 存在时才添加，code 可以为空
  //     if (item.folder) {
  //       newMappings[item.folder] = item.code || '';
  //     }
  //   });
  //   languageMappings.value = newMappings;
  // }
});

// 翻译接口配置
const DEFAULT_API_CONFIG = {
  apiUrl: '-your-api-url-',
  method: 'post',
  requestParams: JSON.stringify(JSON.parse('{"text":"{text}","source_lang":"{sourceLang}","target_lang":"{targetLang}","access_token":"-your-token-"}'), null, 2),
  responsePath: 'translated_text',
  maxConcurrent: 40,
  requestInterval: 1000
};

const apiConfig = ref({ ...DEFAULT_API_CONFIG });

function addMapping() {
  if (newMappingFolder.value && newMappingCode.value) {
    languageMappings.value[newMappingFolder.value] = newMappingCode.value;
    newMappingFolder.value = '';
    newMappingCode.value = '';
    ElMessage.success('映射添加成功');
  } else {
    ElMessage.warning('请填写完整信息');
  }
}

function removeMapping(index) {
  const list = [...languageMappingList.value];
  const item = list[index];
  if (item && item.folder) {
    delete languageMappings.value[item.folder];
  }
}

function updateMapping(folder, code) {
  if (folder) {
    languageMappings.value[folder] = code || '';
  }
}

function saveLanguageMappings() {
  localStorage.setItem('languageMappings', JSON.stringify(languageMappings.value));
  ElMessage.success('映射配置已保存');
}

function resetLanguageMappings() {
  languageMappings.value = { ...DEFAULT_LANGUAGE_MAPPINGS };
  ElMessage.success('已重置为默认映射');
  // console.log(JSON.stringify(languageMappings.value));
}

function saveApiConfig() {
  localStorage.setItem('apiConfig', JSON.stringify(apiConfig.value));
  ElMessage.success('接口配置已保存');
}

function resetApiConfig() {
  apiConfig.value = { ...DEFAULT_API_CONFIG };
  ElMessage.success('已重置为默认接口配置');
}

function exportLanguageMappings() {
  const data = JSON.stringify(languageMappings.value, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'translate_tools_language-mappings.json';
  a.click();
  URL.revokeObjectURL(url);
  ElMessage.success('映射配置已导出');
}

function importLanguageMappings() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target.result);
        languageMappings.value = { ...DEFAULT_LANGUAGE_MAPPINGS, ...data };
        ElMessage.success('映射配置已导入');
      } catch (error) {
        ElMessage.error('导入失败：JSON 格式错误');
      }
    };
    reader.readAsText(file);
  };
  input.click();
}

function exportApiConfig() {
  const data = JSON.stringify(apiConfig.value, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'translate_tools_api-config.json';
  a.click();
  URL.revokeObjectURL(url);
  ElMessage.success('接口配置已导出');
}

function importApiConfig() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target.result);
        apiConfig.value = { ...DEFAULT_API_CONFIG, ...data };
        ElMessage.success('接口配置已导入');
      } catch (error) {
        ElMessage.error('导入失败：JSON 格式错误');
      }
    };
    reader.readAsText(file);
  };
  input.click();
}

function exportAllConfig() {
  const allConfig = {
    languageMappings: languageMappings.value,
    apiConfig: apiConfig.value
  };
  const data = JSON.stringify(allConfig, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'translate_tools_config.json';
  a.click();
  URL.revokeObjectURL(url);
  ElMessage.success('全部配置已导出');
}

function importAllConfig() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target.result);
        if (data.languageMappings) {
          languageMappings.value = { ...DEFAULT_LANGUAGE_MAPPINGS, ...data.languageMappings };
        }
        if (data.apiConfig) {
          apiConfig.value = { ...DEFAULT_API_CONFIG, ...data.apiConfig };
        }
        ElMessage.success('全部配置已导入');
      } catch (error) {
        ElMessage.error('导入失败：JSON 格式错误');
      }
    };
    reader.readAsText(file);
  };
  input.click();
}

function saveAllConfig() {
  localStorage.setItem('languageMappings', JSON.stringify(languageMappings.value));
  localStorage.setItem('apiConfig', JSON.stringify(apiConfig.value));
  ElMessage.success('全部配置已保存');
}

function getMappedLangCode(lang) {

  console.log(`>> 输入语言: ${lang} => ${languageMappings.value[lang]} 映射结果: ${languageMappings.value[lang]}`);

  if (languageMappings.value[lang]) {
    return languageMappings.value[lang];
  }
  const lowerLang = lang.toLowerCase();
  if (languageMappings.value[lowerLang]) {
    return languageMappings.value[lowerLang];
  }
  for (const [folder, code] of Object.entries(languageMappings.value)) {
    if (lang.toLowerCase() === folder.toLowerCase()) {
      return code;
    }
  }
  return lang;
}

// 存储待处理的翻译请求（支持并发）
const pendingTranslates = new Map();
let translateRequestId = 0;

// 翻译 base 值的 Promise 包装（支持并发）
function translateBaseAsync(text, targetLang) {
  return new Promise((resolve) => {
    const requestId = ++translateRequestId;
    pendingTranslates.set(requestId, resolve);
    const mappedTargetLang = getMappedLangCode(targetLang);
    const rawSourceLang = projectType.value === 'android' ? 'base' : sourceLanguage.value;
    const mappedSourceLang = getMappedLangCode(rawSourceLang);
    
    // 只传递必要的 API 配置属性，确保可以序列化
    const serializableApiConfig = {
      apiUrl: apiConfig.value.apiUrl,
      method: apiConfig.value.method,
      requestParams: apiConfig.value.requestParams,
      responsePath: apiConfig.value.responsePath,
      maxConcurrent: apiConfig.value.maxConcurrent,
      requestInterval: apiConfig.value.requestInterval
    };
    
    window.electron.ipcRenderer.send('translate-base', { 
      requestId,
      text, 
      sourceLang: mappedSourceLang,
      targetLang: mappedTargetLang,
      apiConfig: serializableApiConfig
    });
  });
}

// 批量翻译（用于 for 循环）
async function translateBaseBatch(row, targetLang) {
  const baseLang = projectType.value === 'android' ? 'base' : sourceLanguage.value;
  const baseValue = row[baseLang];
  if (!baseValue || !baseValue.trim()) return null;
  const result = await translateBaseAsync(baseValue, targetLang);
  return result.success ? result.value : null;
}

// 单个翻译（用于编辑对话框）
async function translateBase(row, targetLang) {
  const baseLang = projectType.value === 'android' ? 'base' : sourceLanguage.value;
  const baseValue = row[baseLang];
  
  if (!baseValue || !baseValue.trim()) {
    ElMessage.warning(`${baseLang} 值为空，无法翻译`);
    return;
  }
  
  const result = await translateBaseAsync(baseValue, targetLang);
  
  if (result.success) {
    editValue.value = result.value;
    ElMessage.success('翻译成功');
  } else {
    ElMessage.error(result.message || '翻译失败');
  }
}


function handleScroll({ scrollTop }) {
  if (scrollTimeout) return;
  scrollTimeout = setTimeout(() => {
    scrollTimeout = null;
    const tableBody = document.querySelector('.el-table__body-wrapper');
    if (!tableBody) return;
    const { scrollTop: st, scrollHeight, clientHeight } = tableBody;
    if (st + clientHeight >= scrollHeight - 50 && !allLoaded.value) {
      console.log('滚动到底部，加载更多');
      loadMore();
    }
  }, 100);
}

const filteredRows = ref([]);

const loadedCount = ref(30);
const batchSize = 20;
const displayRows = computed(() => {
  return filteredRows.value.slice(0, loadedCount.value);
});
const allLoaded = computed(() => loadedCount.value >= filteredRows.value.length);

function loadMore() {
  console.log('loadMore触发, 当前loadedCount:', loadedCount.value);
  if (!allLoaded.value) {
    loadedCount.value += batchSize;
    console.log('加载后loadedCount:', loadedCount.value);
  }
}

watch([searchText, sortOrder, rows, showEmptyOnly], () => {
  console.log('watch触发');
  if (!rows.value || rows.value.length === 0) return;
  
  let result = [...rows.value];
  
  if (searchText.value) {
    const keyword = searchText.value.toLowerCase();
    const langs = languages.value;
    result = result.filter(row => {
      if (row.name && row.name.toLowerCase().includes(keyword)) return true;
      for (const lang of langs) {
        if (row[lang] && row[lang].toLowerCase().includes(keyword)) return true;
      }
      return false;
    });
  }
  
  if (showEmptyOnly.value) {
    const baseLang = projectType.value === 'android' ? 'base' : sourceLanguage.value;
    const langs = languages.value.filter(l => l !== baseLang);
    result = result.filter(row => {
      for (const lang of langs) {
        if (!row[lang] || !row[lang].trim()) return true;
      }
      return false;
    });
  }
  
  if (sortOrder.value === 'name') {
    result.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }
  
  console.log('过滤后行数:', result.length);
  filteredRows.value = result;
  loadedCount.value = 30;
  console.log('filteredRows赋值完成, loadedCount重置为10');
}, { immediate: true });

const fallbackIpc = {
  send: (channel, data) => {
    console.log('发送消息:', channel, data);
  },
  on: (channel, func) => {
    console.log('注册监听:', channel);
  }
};

const ipcRenderer = (window.electron && window.electron.ipcRenderer) || fallbackIpc;

const openProjectFile = () => {
  isLoaded = false;
  languages.value = [];
  rows.value = [];
  resDirPath.value = '';
  xcstringsPath.value = '';
  
  if (projectType.value === 'android') {
    ipcRenderer.send('open-res-dialog');
  } else {
    ipcRenderer.send('open-xcstrings-dialog');
  }
};

const reloadProject = () => {
  isLoaded = false;
  if (projectType.value === 'android' && resDirPath.value) {
    ipcRenderer.send('reload-res', resDirPath.value);
  } else if (projectType.value === 'ios' && xcstringsPath.value) {
    ipcRenderer.send('reload-xcstrings', xcstringsPath.value);
  }
};

// 自动翻译空值到目标语言， 一列
const autoTranslateLang = async (targetLang) => {
  const baseLang = projectType.value === 'android' ? 'base' : sourceLanguage.value;
  const emptyRows = rows.value.filter(row => !row[targetLang] && row[baseLang] && row.attrs?.translatable !== 'false');

  if (emptyRows.length === 0) {
    ElMessage.info(`没有需要翻译的空值`);
    return;
  }

  const total = emptyRows.length;
  let translatedCount = 0;

  // 使用 Loading 服务显示进度
  const loading = ElLoading.service({
    lock: false,
    text: `正在翻译 ${targetLang}... 0/${total}`,
    background: 'rgba(0, 0, 0, 0.4)',
    target: '.table-container'
  });

  for (let i = 0; i < emptyRows.length; i++) {
    const row = emptyRows[i];
    const translated = await translateBaseBatch(row, targetLang);
    if (translated) {
      row[targetLang] = translated;
      translatedCount++;
    }
    // 每翻译5个或最后一个是更新进度
    if ((i + 1) % 5 === 0 || i === emptyRows.length - 1) {
      loading.setText(`正在翻译 ${targetLang}... ${i + 1}/${total}`);
    }
  }

  loading.close();
  triggerRef(rows);
  ElMessage.success(`已自动翻译 ${translatedCount} 个空值到 ${targetLang}`);
};

const clearLang = (lang) => {
  rows.value.forEach(row => {
    row[lang] = '';
  });
  triggerRef(rows);
  ElMessage.success(`已清空 ${lang} 列`);
};

// 自动翻译 一行
const autoTranslateRow = async (row) => {
  const baseLang = projectType.value === 'android' ? 'base' : sourceLanguage.value;
  const targetLangs = languages.value.filter(l => l !== baseLang);
  const emptyLangs = targetLangs.filter(targetLang => !row[targetLang] && row[baseLang]);

  if (emptyLangs.length === 0) {
    ElMessage.info('没有需要翻译的空值');
    return;
  }

  const total = emptyLangs.length;
  let count = 0;

  // 使用 Loading 服务显示进度
  const loading = ElLoading.service({
    lock: false,
    text: `正在翻译词条 "${row.name}"... 0/${total}`,
    background: 'rgba(0, 0, 0, 0.4)',
    target: '.table-container'
  });

  for (let i = 0; i < emptyLangs.length; i++) {
    const targetLang = emptyLangs[i];
    const translated = await translateBaseBatch(row, targetLang);
    if (translated) {
      row[targetLang] = translated;
      count++;
    }
    loading.setText(`正在翻译词条 "${row.name}"... ${i + 1}/${total}`);
  }

  loading.close();
  if (count > 0) {
    triggerRef(rows);
    ElMessage.success(`已翻译 ${count} 个空值`);
  }
};

const clearRow = (row) => {
  const baseLang = projectType.value === 'android' ? 'base' : sourceLanguage.value;
  const targetLangs = languages.value.filter(l => l !== baseLang);
  
  targetLangs.forEach(targetLang => {
    row[targetLang] = '';
  });
  
  triggerRef(rows);
  ElMessage.success('已清空该行');
};

// 自动翻译 所有空值
const translateAllEmpty = async () => {
  const baseLang = projectType.value === 'android' ? 'base' : sourceLanguage.value;
  const targetLangs = languages.value.filter(l => l !== baseLang);
  let totalTranslated = 0;

  // 计算总任务数（排除 translatable="false" 的词条）
  let totalTasks = 0;
  for (const targetLang of targetLangs) {
    totalTasks += rows.value.filter(row => !row[targetLang] && row[baseLang] && row.attrs?.translatable !== 'false').length;
  }

  if (totalTasks === 0) {
    ElMessage.info('没有需要翻译的空值');
    return;
  }

  let processedCount = 0;

  // 使用 Loading 服务显示进度
  const loading = ElLoading.service({
    lock: false,
    text: `批量翻译中... 0/${totalTasks}`,
    background: 'rgba(0, 0, 0, 0.4)',
    target: '.table-container'
  });

  for (const targetLang of targetLangs) {
    const emptyRows = rows.value.filter(row => !row[targetLang] && row[baseLang] && row.attrs?.translatable !== 'false');

    for (const row of emptyRows) {
      const translated = await translateBaseBatch(row, targetLang);
      if (translated) {
        row[targetLang] = translated;
        totalTranslated++;
      }
      processedCount++;
      // 每翻译10个或最后一个是更新进度
      if (processedCount % 10 === 0 || processedCount === totalTasks) {
        loading.setText(`批量翻译中... ${processedCount}/${totalTasks}`);
      }
    }
  }

  loading.close();
  triggerRef(rows);
  ElMessage.success(`共翻译了 ${totalTranslated} 个空值`);
};

const clearAll = () => {
  const baseLang = projectType.value === 'android' ? 'base' : sourceLanguage.value;
  const targetLangs = languages.value.filter(l => l !== baseLang);
  
  rows.value.forEach(row => {
    targetLangs.forEach(targetLang => {
      row[targetLang] = '';
    });
  });
  
  triggerRef(rows);
  ElMessage.success('已清空所有翻译');
};

const handleCellChange = (index, lang) => {
  console.log('单元格变更:', { 行: index, 语言: lang });
  const row = rows.value[index];
  if (row) {
    row._modified = true;
  }
};

const openEditDialog = (row, lang) => {
  editRow.value = row;
  editLang.value = lang;
  // 如果是 数组，分行显示每个元素
  if (row.type === 'string-array') {
    editValue.value = (row[lang].split('|||') || []).join('\n');
  } else {
    editValue.value = row[lang] || '';
  }
  editDialogVisible.value = true;
};

const saveEdit = () => {
  if (editRow.value && editLang.value) {
    // 如果是 数组，使用 ||| 分隔多个元素
    if (editRow.value.type === 'string-array') {
      editRow.value[editLang.value] = editValue.value.split('\n').join('|||');
    } else {
      editRow.value[editLang.value] = editValue.value;
    }
    editRow.value._modified = true;
    triggerRef(rows);
  }else{
    ElMessage.warning('请先输入翻译内容');
  }
  editDialogVisible.value = false;
};

const exportAll = () => {
  if (projectType.value === 'android') {
    ipcRenderer.send('export-all', {
      rows: JSON.parse(JSON.stringify(rows.value)),
      languages: [...languages.value],
      resDirPath: resDirPath.value,
      languageFolders: JSON.parse(JSON.stringify(languageFolders.value)),
      exportOrder: exportOrder.value
    });
  } else {
    ipcRenderer.send('export-xcstrings', {
      rows: JSON.parse(JSON.stringify(rows.value)),
      sourceLanguage: sourceLanguage.value,
      filePath: xcstringsPath.value
    });
  }
};

let isLoaded = false;

onMounted(() => {
  console.log('组件已挂载');
  
  const savedMappings = localStorage.getItem('languageMappings');
  if (savedMappings) {
    try {
      languageMappings.value = { ...DEFAULT_LANGUAGE_MAPPINGS, ...JSON.parse(savedMappings) };
    } catch (e) {
      console.error('加载语言映射配置失败:', e);
    }
  }
  
  const savedApiConfig = localStorage.getItem('apiConfig');
  if (savedApiConfig) {
    try {
      apiConfig.value = { ...DEFAULT_API_CONFIG, ...JSON.parse(savedApiConfig) };
    } catch (e) {
      console.error('加载接口配置失败:', e);
    }
  }
  
  ipcRenderer.on('res-loaded', (event, data) => {
    if (isLoaded) return;
    isLoaded = true;
    
    console.log('收到数据:', { 语言: data.languages.length, 行数: data.rows.length });
    console.log('开始赋值...');
    languages.value = data.languages;
    console.log('languages赋值完成');
      
    setTimeout(() => {
     console.log('开始设置rows...');
     console.log('第一行数据:', data.rows[0]);
     const rawRows = data.rows.map(row => markRaw(row));
     rows.value = rawRows;
     console.log('rows赋值完成');
     filteredRows.value = rawRows;
     console.log('filteredRows赋值完成');
     resDirPath.value = data.resDirPath;
     languageFolders.value = data.languageFolders || {};
     console.log('赋值全部完成');
       
     nextTick(() => {
      console.log('nextTick执行，弹出提示');
      ElMessage.success(`加载成功: ${data.languages.length} 种语言, ${data.rows.length} 个词条`);
     });
   }, 50);
  });
  
  ipcRenderer.on('res-dialog-canceled', () => {
    console.log('取消选择目录');
  });
  
  ipcRenderer.on('xcstrings-dialog-canceled', () => {
    console.log('取消选择文件');
  });
  
  ipcRenderer.on('all-exported', () => {
    ElMessage.success('导出成功');
  });
  
  ipcRenderer.on('xcstrings-exported', () => {
    ElMessage.success('导出成功');
  });
  
  ipcRenderer.on('error', (event, data) => {
    ElMessage.error(data);
  });
  
  // 注册 base-translated 监听器（支持并发）
  window.electron.ipcRenderer.on('base-translated', (event, result) => {
    const { requestId } = result;
    const resolve = pendingTranslates.get(requestId);
    if (resolve) {
      resolve(result);
      pendingTranslates.delete(requestId);
    }
  });
  
  // iOS: 处理 xcstrings 文件加载
  ipcRenderer.on('xcstrings-loaded', (event, data) => {
    if (isLoaded) return;
    isLoaded = true;
    
    console.log('收到 iOS 数据:', { 语言: data.languages.length, 行数: data.strings.length });
    languages.value = data.languages;
    sourceLanguage.value = data.sourceLanguage;
    
    setTimeout(() => {
      const rawRows = data.strings.map(row => markRaw(row));
      rows.value = rawRows;
      filteredRows.value = rawRows;
      xcstringsPath.value = data.filePath;
      
      nextTick(() => {
        ElMessage.success(`加载成功: ${data.languages.length} 种语言, ${data.strings.length} 个词条`);
      });
    }, 50);
  });
});

const getCellClassName = ({ row, column }) => {
  const lang = column.property;
  if (!lang || lang === 'index' || lang === 'name') return '';
  
  if (row._modified && row[lang]) {
    return 'modified-cell';
  }
  
  if (!row[lang]) {
    return 'empty-cell';
  }
  return '';
};
</script>

<style scoped>
.app {
  padding: 20px;
  height: 100vh;
  display: flex;
  flex-direction: column;
}

.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.header h1 {
  margin: 0;
}

.header-actions {
  display: flex;
  gap: 10px;
}

.toolbar {
  margin-bottom: 10px;
  color: #666;
}

.table-container {
  flex: 1;
  overflow: auto;
}

.lang-header {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.lang-actions {
  display: flex;
  gap: 4px;
  font-size: 12px;
}

.empty-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}

:deep(.empty-cell) {
  background-color: #fff7e6;
}

:deep(.modified-cell) {
  background-color: #e8f5e9 !important;
}

:deep(.modified-cell .el-input__wrapper),
:deep(.modified-cell .el-textarea__inner) {
  background-color: transparent;
}

:deep(.el-table__body-wrapper) {
  overflow: auto;
}

.cell-content {
  min-height: 32px;
  padding: 4px 8px;
  cursor: pointer;
  border-radius: 4px;
  transition: background-color 0.2s;
  word-break: break-all;
  line-height: 1.5;
}

.cell-content:hover {
  background-color: #f5f7fa;
}

.cell-content.is-empty {
  color: #c0c4cc;
  font-style: italic;
}

.cell-content.is-modified {
  background-color: #e8f5e9;
}

.cell-content.is-modified:hover {
  background-color: #c8e6c9;
}

.array-cell {
  display: flex;
  align-items: center;
  gap: 6px;
}

.array-badge {
  background-color: #e6a23c;
  color: white;
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 12px;
  flex-shrink: 0;
}

.array-value {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: #909399;
}

.settings-content h4 {
  margin: 0 0 10px 0;
}

.settings-content h5 {
  margin: 0 0 8px 0;
  color: #606266;
}

.settings-desc {
  color: #909399;
  font-size: 13px;
  margin-bottom: 15px;
}

.code-list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
</style>