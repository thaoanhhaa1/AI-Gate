/**
 * AI Gate API Host — Google Apps Script client
 *
 * File: Assets/AIGateApi.gs
 *
 * Dùng để gọi các API đang host qua devtunnel:
 *   - Tìm provider trên 9Router
 *   - Thêm/xoá model khỏi provider trên 9Router
 *   - Thêm/xoá model khỏi combo trên 9Router
 *   - Xem model trong combo
 *
 * Cài đặt 1 lần trong Apps Script:
 *   1. Mở https://script.google.com → New project.
 *   2. Dán toàn bộ file này vào Code.gs.
 *   3. Vào Project Settings → Script properties, thêm:
 *        AI_GATE_BASE_URL = https://2l0wmr9z-8330.asse.devtunnels.ms
 *        AI_GATE_API_TOKEN = <token copy từ AI Gate → API Host → Copy API Token>
 *   4. Chạy hàm testAIGate() để kiểm tra kết nối.
 *
 * Ghi log & chạy lại:
 *   1. Chạy createUpdateLogSpreadsheet() để tạo Google Sheet log mới, hoặc
 *      configureUpdateLog('<spreadsheet id hoặc url>').
 *   2. Mọi lần thêm/xoá model provider/combo sẽ được ghi vào sheet.
 *   3. Chạy replayUpdates() để chạy lại toàn bộ update đã log.
 *
 * Không hard-code token trong file.
 */

const AI_GATE_DEFAULT_BASE_URL = 'https://2l0wmr9z-8330.asse.devtunnels.ms';
const AI_GATE_BASE_URL_KEY = 'AI_GATE_BASE_URL';
const AI_GATE_TOKEN_KEY = 'AI_GATE_API_TOKEN';
const AI_GATE_LOG_SHEET_ID_KEY = 'AI_GATE_LOG_SHEET_ID';
const AI_GATE_LOG_SHEET_NAME_KEY = 'AI_GATE_LOG_SHEET_NAME';
const AI_GATE_LOG_DEFAULT_SHEET_NAME = 'AI Gate Updates';
const AI_GATE_LOG_COLUMNS = [
  'Timestamp',
  'Action',
  'Target',
  'Model',
  'Name',
  'Type',
  'Status',
  'Replay Status',
  'Replayed At',
  'Payload JSON',
];

/**
 * Lưu cấu hình vào Script Properties.
 * Có thể chạy trực tiếp trong editor:
 *   setAIGateConfig('https://2l0wmr9z-8330.asse.devtunnels.ms', 'your-token');
 */
function setAIGateConfig(baseUrl, token) {
  const props = PropertiesService.getScriptProperties();
  if (baseUrl) {
    props.setProperty(AI_GATE_BASE_URL_KEY, String(baseUrl).trim().replace(/\/+$/, ''));
  }
  if (token) {
    props.setProperty(AI_GATE_TOKEN_KEY, String(token).trim());
  }
  return { ok: true };
}

/** Đọc base URL. */
function getAIGateBaseUrl() {
  const props = PropertiesService.getScriptProperties();
  return (props.getProperty(AI_GATE_BASE_URL_KEY) || AI_GATE_DEFAULT_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
}

/** Đọc cấu hình hiện tại. Không trả token ra ngoài. */
function getAIGateConfig() {
  const props = PropertiesService.getScriptProperties();
  const baseUrl = getAIGateBaseUrl();
  const token = (props.getProperty(AI_GATE_TOKEN_KEY) || '').trim();
  if (!token) {
    throw new Error(
      'Thiếu AI_GATE_API_TOKEN. Vào Project Settings → Script properties để thêm token.'
    );
  }
  return { baseUrl: baseUrl, token: token };
}

/**
 * Gọi API Host.
 * @param {string} method GET | POST | DELETE
 * @param {string} path   /health, /v1/providers/models, ...
 * @param {Object=} payload body JSON cho POST
 * @param {Object=} query   query string
 * @return {Object} JSON response
 */
function aiGateRequest(method, path, payload, query) {
  const config = getAIGateConfig();
  let url = config.baseUrl + path;
  if (query) {
    const parts = [];
    Object.keys(query).forEach(function (key) {
      const value = query[key];
      if (value !== undefined && value !== null && value !== '') {
        parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)));
      }
    });
    if (parts.length) {
      url += '?' + parts.join('&');
    }
  }

  const options = {
    method: String(method || 'GET').toLowerCase(),
    headers: {
      Authorization: 'Bearer ' + config.token,
      Accept: 'application/json',
    },
    muteHttpExceptions: true,
  };
  if (payload !== undefined && payload !== null) {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(payload);
  }

  const response = UrlFetchApp.fetch(url, options);
  const status = response.getResponseCode();
  const text = response.getContentText();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch (err) {
    throw new Error('AI Gate trả JSON không hợp lệ (HTTP ' + status + '): ' + text.slice(0, 300));
  }
  if (status < 200 || status >= 300 || data.ok === false) {
    throw new Error(
      'AI Gate API lỗi (HTTP ' + status + '): ' + (data.error || text.slice(0, 300))
    );
  }
  return data;
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

/** GET /health — không cần token. */
function aiGateHealth() {
  let response;
  try {
    response = UrlFetchApp.fetch(getAIGateBaseUrl() + '/health', {
      method: 'get',
      muteHttpExceptions: true,
    });
  } catch (err) {
    throw new Error(
      'Không kết nối được API Host AI Gate: ' +
      (err && err.message ? err.message : err)
    );
  }

  const status = response.getResponseCode();
  const text = response.getContentText();
  let data;

  try {
    data = text ? JSON.parse(text) : {};
  } catch (err) {
    throw new Error(
      'API Host AI Gate trả JSON không hợp lệ (HTTP ' + status + '): ' +
      text.slice(0, 200)
    );
  }

  if (status < 200 || status >= 300 || data.ok !== true) {
    throw new Error(
      'API Host AI Gate không phản hồi (HTTP ' + status + '): ' +
      (data.error || text.slice(0, 200))
    );
  }

  return data;
}

// ---------------------------------------------------------------------------
// Provider lookup
// ---------------------------------------------------------------------------

/**
 * GET /v1/providers?q=
 * Tìm/list provider khả dụng trên 9Router.
 *
 * @param {string=} query tên, alias hoặc prefix; rỗng = lấy tất cả
 * @return {Array<Object>} [{ alias, name, prefix, type, apiType, source, ... }]
 */
function listProviders(query) {
  const data = aiGateRequest('GET', '/v1/providers', null, { q: query || '' });
  return data.providers || [];
}

/**
 * Tìm đúng 1 provider theo alias/prefix/name.
 * - Khớp chính xác 1 kết quả → trả về provider đó.
 * - Khớp mờ chỉ 1 kết quả → trả về provider đó.
 * - Không có hoặc có nhiều kết quả → throw kèm danh sách để chọn lại.
 *
 * @param {string} nameOrAlias
 * @return {Object} provider
 */
function findProvider(nameOrAlias) {
  const raw = String(nameOrAlias || '').trim();
  if (!raw) {
    throw new Error('findProvider cần alias/prefix/name của provider.');
  }

  const providers = listProviders(raw);
  if (!providers.length) {
    throw new Error('Không tìm thấy provider: ' + raw);
  }

  const needle = raw.toLowerCase();
  function fields(provider) {
    return [provider.alias, provider.prefix, provider.name]
      .filter(Boolean)
      .map(function (value) {
        return String(value).toLowerCase();
      });
  }

  const exact = providers.filter(function (provider) {
    return fields(provider).indexOf(needle) !== -1;
  });
  const byAlias = exact.filter(function (provider) {
    return String(provider.alias || '').toLowerCase() === needle;
  });

  if (byAlias.length === 1) return byAlias[0];
  if (exact.length === 1) return exact[0];
  if (providers.length === 1) return providers[0];

  const candidates = providers
    .map(function (provider) {
      return provider.alias + ' (' + (provider.name || provider.alias) + ')';
    })
    .join(', ');
  throw new Error(
    'Có nhiều provider khớp "' + raw + '": ' + candidates + '. Dùng alias chính xác hơn.'
  );
}

// ---------------------------------------------------------------------------
// Provider models
// ---------------------------------------------------------------------------

/**
 * POST /v1/providers/models
 * Thêm model vào provider trên 9Router.
 *
 * @param {string} provider provider alias hoặc node id (vd: tokenrouter)
 * @param {string} model    model id (vd: deepseek/deepseek-v4-pro)
 * @param {string=} name    tên hiển thị, mặc định = model
 * @param {string=} type    mặc định 'llm'
 * @param {Object=} caps    capabilities tuỳ chọn
 */
function addProviderModel(provider, model, name, type, caps) {
  return runLoggedUpdate_('provider.add', {
    provider: provider,
    model: model,
    name: name || model,
    type: type || 'llm',
    caps: caps || undefined,
  });
}

/**
 * DELETE /v1/providers/models?provider=&model=&type=
 * Xoá model khỏi provider trên 9Router.
 */
function removeProviderModel(provider, model, type) {
  return runLoggedUpdate_('provider.remove', {
    provider: provider,
    model: model,
    type: type || 'llm',
  });
}

// ---------------------------------------------------------------------------
// Combo models
// ---------------------------------------------------------------------------

/**
 * POST /v1/combos/models
 * Thêm model vào combo trên 9Router.
 *
 * @param {string} combo combo name (vd: my-combo)
 * @param {string} model model id hoặc alias
 */
function addComboModel(combo, model) {
  return runLoggedUpdate_('combo.add', {
    combo: combo,
    model: model,
  });
}

/**
 * DELETE /v1/combos/models?combo=&model=
 * Xoá model khỏi combo trên 9Router.
 */
function removeComboModel(combo, model) {
  return runLoggedUpdate_('combo.remove', {
    combo: combo,
    model: model,
  });
}

/**
 * GET /v1/combos/models?combo=
 * Xem danh sách model trong combo.
 */
function listComboModels(combo) {
  return aiGateRequest('GET', '/v1/combos/models', null, { combo: combo });
}

// ---------------------------------------------------------------------------
// Update log (Google Sheet) + replay
// ---------------------------------------------------------------------------

/**
 * Tạo Google Sheet log mới và cấu hình luôn.
 * @param {string=} name tên file sheet
 * @return {Object} { ok, spreadsheetId, sheetName, url }
 */
function createUpdateLogSpreadsheet(name) {
  const spreadsheet = SpreadsheetApp.create(name || 'AI Gate Update Log');
  return configureUpdateLog(spreadsheet.getId(), AI_GATE_LOG_DEFAULT_SHEET_NAME);
}

/**
 * Cấu hình sheet dùng để log update.
 * @param {string} spreadsheetIdOrUrl spreadsheet id hoặc URL đầy đủ
 * @param {string=} sheetName tên tab, mặc định "AI Gate Updates"
 */
function configureUpdateLog(spreadsheetIdOrUrl, sheetName) {
  const value = String(spreadsheetIdOrUrl || '').trim();
  if (!value) {
    throw new Error('configureUpdateLog cần spreadsheet id hoặc URL.');
  }
  const spreadsheet = openSpreadsheetByIdOrUrl_(value);
  const name = String(sheetName || AI_GATE_LOG_DEFAULT_SHEET_NAME).trim() ||
    AI_GATE_LOG_DEFAULT_SHEET_NAME;
  const props = PropertiesService.getScriptProperties();
  props.setProperty(AI_GATE_LOG_SHEET_ID_KEY, value);
  props.setProperty(AI_GATE_LOG_SHEET_NAME_KEY, name);

  let sheet = spreadsheet.getSheetByName(name);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(name);
  }
  ensureUpdateLogHeaders_(sheet);

  return {
    ok: true,
    spreadsheetId: spreadsheet.getId(),
    sheetName: name,
    url: spreadsheet.getUrl(),
  };
}

/** Xem cấu hình log hiện tại. Không trả token. */
function getUpdateLogConfig() {
  const props = PropertiesService.getScriptProperties();
  const spreadsheet = props.getProperty(AI_GATE_LOG_SHEET_ID_KEY) || '';
  const sheetName = props.getProperty(AI_GATE_LOG_SHEET_NAME_KEY) ||
    AI_GATE_LOG_DEFAULT_SHEET_NAME;
  let url = '';
  if (spreadsheet) {
    try {
      url = openSpreadsheetByIdOrUrl_(spreadsheet).getUrl();
    } catch (err) {
      url = '';
    }
  }
  return { spreadsheet: spreadsheet, sheetName: sheetName, url: url };
}

/**
 * Xem các update gần nhất trong sheet log.
 * @param {number=} limit mặc định 50
 */
function listUpdates(limit) {
  const sheet = getUpdateLogSheet_();
  if (!sheet) return [];
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const count = Math.min(lastRow - 1, Math.max(1, Number(limit) || 50));
  const startRow = lastRow - count + 1;
  const values = sheet.getRange(startRow, 1, count, AI_GATE_LOG_COLUMNS.length).getValues();
  return values.map(function (row, index) {
    return {
      row: startRow + index,
      timestamp: row[0],
      action: row[1],
      target: row[2],
      model: row[3],
      name: row[4],
      type: row[5],
      status: row[6],
      replayStatus: row[7],
      replayedAt: row[8],
      payload: row[9],
    };
  });
}

/**
 * Chạy lại các update đã log trong sheet.
 *
 * @param {Object=} options
 * @param {number=} options.startRow bắt đầu từ dòng nào (mặc định 2)
 * @param {boolean=} options.onlyFailed chỉ chạy lại dòng có Status bắt đầu bằng "error"
 * @param {boolean=} options.dryRun chỉ kiểm tra payload, không gọi API
 * @return {Object} summary
 */
function replayUpdates(options) {
  const opts = options || {};
  const sheet = getUpdateLogSheet_();
  if (!sheet) {
    throw new Error(
      'Chưa cấu hình log sheet. Chạy createUpdateLogSpreadsheet() hoặc configureUpdateLog().'
    );
  }

  const lastRow = sheet.getLastRow();
  const summary = {
    ok: true,
    dryRun: !!opts.dryRun,
    host: '',
    total: 0,
    applied: 0,
    failed: 0,
    skipped: 0,
  };
  if (lastRow < 2) return summary;

  // Ping API Host AI Gate trước khi replay.
  getAIGateConfig();
  const health = aiGateHealth();
  summary.host = health.service || 'ai-gate-api-host';

  const startRow = Math.max(2, Number(opts.startRow) || 2);
  if (startRow > lastRow) return summary;

  const count = lastRow - startRow + 1;
  const values = sheet.getRange(startRow, 1, count, AI_GATE_LOG_COLUMNS.length).getValues();

  for (let i = 0; i < values.length; i++) {
    const rowNumber = startRow + i;
    const row = values[i];
    const action = String(row[1] || '').trim();
    const status = String(row[6] || '');
    const payloadText = String(row[9] || '').trim();

    if (!action || !payloadText) {
      summary.skipped++;
      continue;
    }
    if (opts.onlyFailed && status.indexOf('error') !== 0) {
      summary.skipped++;
      continue;
    }
    summary.total++;

    let payload;
    try {
      payload = JSON.parse(payloadText);
    } catch (err) {
      summary.failed++;
      if (!opts.dryRun) {
        sheet.getRange(rowNumber, 8, 1, 2).setValues([
          ['error: invalid payload JSON', new Date()],
        ]);
      }
      continue;
    }

    if (opts.dryRun) {
      summary.applied++;
      continue;
    }

    try {
      applyUpdate_(action, payload);
      sheet.getRange(rowNumber, 8, 1, 2).setValues([['ok', new Date()]]);
      summary.applied++;
    } catch (err) {
      sheet.getRange(rowNumber, 8, 1, 2).setValues([
        ['error: ' + (err && err.message ? err.message : err), new Date()],
      ]);
      summary.failed++;
    }
  }

  SpreadsheetApp.flush();
  return summary;
}

// ---------------------------------------------------------------------------
// Internal update execution
// ---------------------------------------------------------------------------

/** Thực thi 1 update, không ghi log. */
function applyUpdate_(action, payload) {
  switch (action) {
    case 'provider.add':
      return aiGateRequest('POST', '/v1/providers/models', payload);
    case 'provider.remove':
      return aiGateRequest('DELETE', '/v1/providers/models', null, payload);
    case 'combo.add':
      return aiGateRequest('POST', '/v1/combos/models', payload);
    case 'combo.remove':
      return aiGateRequest('DELETE', '/v1/combos/models', null, payload);
    default:
      throw new Error('Action không hợp lệ: ' + action);
  }
}

/** Thực thi update rồi ghi log (nếu đã cấu hình sheet). */
function runLoggedUpdate_(action, payload) {
  let status = 'ok';
  try {
    return applyUpdate_(action, payload);
  } catch (err) {
    status = 'error: ' + (err && err.message ? err.message : err);
    throw err;
  } finally {
    try {
      logUpdate_(action, payload, status);
    } catch (logErr) {
      Logger.log('Không ghi được update log: %s', logErr.message);
    }
  }
}

function logUpdate_(action, payload, status) {
  const sheet = getUpdateLogSheet_();
  if (!sheet) return false;

  const row = [
    new Date(),
    action,
    payload.provider || payload.combo || '',
    payload.model || '',
    payload.name || '',
    payload.type || '',
    status || 'ok',
    '',
    '',
    JSON.stringify(payload),
  ];

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    sheet.appendRow(row);
  } finally {
    try {
      lock.releaseLock();
    } catch (err) {
      // ignore
    }
  }
  return true;
}

function getUpdateLogSheet_() {
  const props = PropertiesService.getScriptProperties();
  const spreadsheetId = props.getProperty(AI_GATE_LOG_SHEET_ID_KEY);
  if (!spreadsheetId) return null;

  const spreadsheet = openSpreadsheetByIdOrUrl_(spreadsheetId);
  const sheetName = props.getProperty(AI_GATE_LOG_SHEET_NAME_KEY) ||
    AI_GATE_LOG_DEFAULT_SHEET_NAME;
  let sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(sheetName);
  }
  ensureUpdateLogHeaders_(sheet);
  return sheet;
}

function openSpreadsheetByIdOrUrl_(idOrUrl) {
  const value = String(idOrUrl || '').trim();
  if (!value) {
    throw new Error('Thiếu spreadsheet id hoặc URL.');
  }
  if (value.indexOf('/spreadsheets/d/') !== -1) {
    return SpreadsheetApp.openByUrl(value);
  }
  return SpreadsheetApp.openById(value);
}

function ensureUpdateLogHeaders_(sheet) {
  if (sheet.getLastRow() > 0) return;
  const range = sheet.getRange(1, 1, 1, AI_GATE_LOG_COLUMNS.length);
  range.setValues([AI_GATE_LOG_COLUMNS]);
  range.setFontWeight('bold');
  sheet.setFrozenRows(1);
}

// ---------------------------------------------------------------------------
// Test
// ---------------------------------------------------------------------------

/** Chạy hàm này sau khi cấu hình để kiểm tra kết nối. */
function testAIGate() {
  const health = aiGateHealth();
  Logger.log('AI Gate health: %s', JSON.stringify(health));
  return health;
}

// ---------------------------------------------------------------------------
// Two runnable flows
// ---------------------------------------------------------------------------

/**
 * CASE 1 — Thêm model vào provider và ghi log.
 *
 * Luồng:
 *   addProviderModelFlow()
 *     → findProvider()
 *     → addProviderModel()
 *       → runLoggedUpdate_()
 *         → applyUpdate_() → aiGateRequest_() → API Host
 *         → logUpdate_() → Google Sheet
 *
 * @param {string} providerQuery alias/prefix/name, vd: 'agentrouter'
 * @param {string} model model id
 * @param {string=} name tên hiển thị
 * @param {string=} type mặc định 'llm'
 * @param {Object=} caps capabilities tuỳ chọn
 * @return {Object} { provider, providerName, model, result }
 */
function addProviderModelFlow(providerQuery, model, name, type, caps) {
  const provider = findProvider(providerQuery);
  const result = addProviderModel(provider.alias, model, name, type, caps);
  return {
    provider: provider.alias,
    providerName: provider.name,
    prefix: provider.prefix,
    model: model,
    result: result,
  };
}

/**
 * CASE 2 — Chạy lại các update đã log trong Google Sheet.
 *
 * Luồng:
 *   replayUpdatesFlow()
 *     → replayUpdates()
 *       → đọc Google Sheet
 *       → applyUpdate_() → aiGateRequest_() → API Host
 *       → ghi Replay Status / Replayed At
 *
 * @param {Object=} options { startRow, onlyFailed, dryRun }
 * @return {Object} summary
 */
function replayUpdatesFlow(options) {
  const summary = replayUpdates(options || {});
  Logger.log('Replay summary: %s', JSON.stringify(summary));
  return summary;
}
