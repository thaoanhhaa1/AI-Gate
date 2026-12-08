/**
 * FREE MODELS WATCHER — theo dõi model MIỄN PHÍ của nhiều site
 *
 * Nguồn:
 *   - ckey.vn        (HTML cards, mỗi provider 1 sheet "ckey.vn · <provider>")
 *   - kiraai.vn      (JSON API, 1 sheet "kiraai.vn")
 *   - tokenrouter.com (JSON pricing API, 1 sheet "tokenrouter.com")
 *   - scalerouter.net (JSON models API, 1 sheet "scalerouter.net")
 *
 * So với log trên Google Sheet → CHỈ gửi Zalo những thay đổi:
 *   + thêm mới free / free lại
 *   - hết free (vẫn còn trong catalog nhưng không còn free)
 *   x bị xoá khỏi catalog
 *
 * Tự động thêm model FREE mới / free lại vào 9Router:
 *   applyFreeModelsTo9Router_()
 *     → addProviderModel() / addComboModel()
 *       → runLoggedUpdate_()
 *         → applyUpdate_()
 *           → aiGateRequest()
 *             → API Host
 *         → logUpdate_()
 *           → Google Sheet "AI Gate Updates"
 *
 * Combo:
 *   NEW/BACK        → addComboModel()
 *   UNFREE/REMOVED  → removeComboModel()
 *
 * Provider 9Router của mỗi site:
 *   site['9router'] = tiền tố provider; khớp startsWith, không phân biệt hoa thường.
 *   vd 'ckey' → mọi provider có alias/prefix/name bắt đầu bằng "ckey".
 *
 * Phụ thuộc: dán kèm Assets/AIGateApi.gs trong CÙNG project Apps Script.
 *   AIGateApi.gs giữ client API Host + log sheet dùng chung
 *   (aiGateRequest, addProviderModel, addComboModel, runLoggedUpdate_, logUpdate_, …).
 *   Không khai báo lại các hàm/const đó trong file này để tránh trùng.
 *
 * Script properties bắt buộc:
 *   ZALO_BOT_TOKEN, ZALO_CHAT_ID
 *   AI_GATE_BASE_URL, AI_GATE_API_TOKEN   (cho phần 9Router sync)
 * Tùy chọn:
 *   CKEY_COOKIE, KIRAAI_COOKIE, TOKENROUTER_COOKIE, SCALEROUTER_COOKIE
 *     (nếu API yêu cầu đăng nhập)
 *   AI_GATE_LOG_SHEET_ID (mặc định dùng AI_FREE_CONFIG.SPREADSHEET_ID)
 **********************************************************************/

const AI_FREE_CONFIG = {
  SPREADSHEET_ID: '1BRHKd5dCkhl7rAS-RaNfz4_cHnucDwEy8H0Tghk9QHQ',

  // Tự thêm model FREE mới / free lại vào provider 9Router.
  AUTO_ADD_TO_9ROUTER: true,
  AI_GATE_LOG_SHEET_NAME: 'AI Gate Updates',

  // Tự đồng bộ combo: NEW/BACK → thêm; UNFREE/REMOVED → xoá.
  AUTO_SYNC_COMBO: true,
  // Có thể override từng site bằng site.nineRouterCombos.
  NINE_ROUTER_COMBOS: ['auto-combo'],

  SITES: [
    {
      key: 'ckey',
      // Tiền tố provider 9Router (startsWith, không phân biệt hoa thường).
      '9router': 'ckey',
      kind: 'ckey',
      label: 'ckey.vn',
      baseUrl: 'https://ckey.vn',
      catalogPath: '/ajax/apiai-public-catalog',
      referer: 'https://ckey.vn/llm-api?sort=price_low',
      perPage: 100,
      maxPages: 40,
      cookieProperty: 'CKEY_COOKIE',
      // Mỗi provider 1 sheet: "<sheetPrefix> · <provider>"
      sheetPrefix: 'ckey.vn',
      splitByProvider: true,
    },
    {
      key: 'kiraai',
      '9router': 'kira',
      kind: 'kiraai',
      label: 'kiraai.vn',
      baseUrl: 'https://kiraai.vn',
      catalogUrl:
        'https://kiraai.vn/api/v1/user/models?group=all&type=all&search=&sort=price-asc',
      referer: 'https://kiraai.vn/models/',
      cookieProperty: 'KIRAAI_COOKIE',
      // Cả site là 1 provider → 1 sheet "kiraai.vn"
      sheetPrefix: 'kiraai.vn',
      splitByProvider: false,
    },
    {
      key: 'tokenrouter',
      '9router': 'tokenrouter',
      kind: 'tokenrouter',
      label: 'tokenrouter.com',
      baseUrl: 'https://www.tokenrouter.com',
      // API public (không cần đăng nhập) trả toàn bộ model + giá
      catalogUrl:
        'https://tokenrouter-backend-api.tokenrouter.com/backend-api/api/pricing',
      referer: 'https://www.tokenrouter.com/models/',
      cookieProperty: 'TOKENROUTER_COOKIE',
      // Nhiều vendor nhưng model đã có tiền tố vendor → 1 sheet "tokenrouter.com"
      sheetPrefix: 'tokenrouter.com',
      splitByProvider: false,
    },
    {
      key: 'scalerouter',
      '9router': 'scalerouter',
      kind: 'scalerouter',
      label: 'scalerouter.net',
      baseUrl: 'https://scalerouter.net',
      // API public trả toàn bộ model + giá + đơn vị tính
      catalogUrl: 'https://api.scalerouter.net/api/v1/models',
      referer: 'https://scalerouter.net/dashboard/models',
      cookieProperty: 'SCALEROUTER_COOKIE',
      // Nhiều vendor nhưng model id (slug) đã đủ → 1 sheet "scalerouter.net"
      sheetPrefix: 'scalerouter.net',
      splitByProvider: false,
    },
  ],

  COOKIE_PROPERTY: 'CKEY_COOKIE',
  ZALO_TOKEN_PROPERTY: 'ZALO_BOT_TOKEN',
  ZALO_CHAT_ID_PROPERTY: 'ZALO_CHAT_ID',

  // Zalo giới hạn ~4096 ký tự / tin.
  ZALO_MESSAGE_MAX_CHARS: 3900,

  RETRY: 2,
  RETRY_WAIT_MS: 3000,
  LOCK_WAIT_MS: 30000,
};

/** Cột (1-based) trong sheet log. */
const COT = {
  MODEL: 1,
  TEN: 2,
  FAMILY: 3,
  SUCCESS: 4,
  REQUESTS: 5,
  GIA: 6,
  TRANG_THAI: 7,
  LINK: 8,
  LAN_DAU: 9,
  LAN_CAP_NHAT: 10,
  GHI_CHU: 11,
};

const HEADER = [
  'Model',
  'Tên hiển thị',
  'Nhóm / Family',
  'Success / Uptime %',
  'Requests',
  'Giá',
  'Trạng thái',
  'Link chi tiết',
  'Lần đầu thấy',
  'Lần cập nhật',
  'Ghi chú thay đổi',
];

const AI_FREE_TRANG_THAI = {
  FREE: 'FREE',
  HET_FREE: 'HẾT FREE',
  BI_XOA: 'BỊ XOÁ',
};

const LOAI_THAY_DOI = {
  NEW: 'NEW', //lần đầu thấy free
  BACK: 'BACK', //trước đó hết free / bị xoá, nay free lại
  UNFREE: 'UNFREE', //vẫn trong catalog nhưng hết free
  REMOVED: 'REMOVED', //không còn trong catalog
};

const NHAN_THAY_DOI = {
  NEW: 'Thêm mới',
  BACK: 'Free lại',
  UNFREE: 'Hết free',
  REMOVED: 'Bị xoá',
};

/**********************************************************************
 * 1. TIỆN ÍCH CHUNG
 **********************************************************************/

function getScriptProperty_(name, required) {
  const value = PropertiesService.getScriptProperties().getProperty(name);
  if (required && !value) {
    throw new Error(
      'Thiếu Script Property "' + name + '". ' +
      'Vào Project Settings → Script properties để cấu hình.'
    );
  }
  return value ? value.trim() : '';
}

/** Đọc giá trị 1 cột (1-based) trong mảng dòng của sheet. */
function layCot_(row, cot) {
  const value = row[cot - 1];
  return value === null || value === undefined ? '' : String(value);
}

function escapeHtml_(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function giaiMaHtml_(value) {
  return String(value || '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function bayGio_() {
  return Utilities.formatDate(
    new Date(),
    Session.getScriptTimeZone() || 'Asia/Ho_Chi_Minh',
    'dd/MM/yyyy HH:mm'
  );
}

function sheetLink_() {
  return (
    'https://docs.google.com/spreadsheets/d/' +
    AI_FREE_CONFIG.SPREADSHEET_ID +
    '/edit'
  );
}

/**********************************************************************
 * 2. GỌI CATALOG API
 **********************************************************************/

function taoQueryString_(params) {
  return Object.keys(params)
    .map(function (key) {
      return encodeURIComponent(key) + '=' + encodeURIComponent(params[key]);
    })
    .join('&');
}

function goiCatalogPage_(site, page) {
  const url =
    site.baseUrl +
    site.catalogPath +
    '?' +
    taoQueryString_({
      lang: 'vi',
      page: page,
      per_page: site.perPage,
      sort: 'price_low',
    });

  const headers = {
    accept: 'application/json',
    'accept-language': 'vi,en;q=0.9',
    referer: site.referer,
    'user-agent': 'Mozilla/5.0 (compatible; GoogleAppsScript/1.0)',
  };

  const cookie = getScriptProperty_(
    site.cookieProperty || AI_FREE_CONFIG.COOKIE_PROPERTY,
    false
  );
  if (cookie) headers.Cookie = cookie;

  const res = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: headers,
    muteHttpExceptions: true,
    followRedirects: true,
  });

  const code = res.getResponseCode();
  const text = res.getContentText();

  if (code < 200 || code >= 300) {
    throw new Error(
      'Catalog API lỗi HTTP ' + code + ': ' + text.slice(0, 300)
    );
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error('Catalog API trả về JSON không hợp lệ.');
  }

  if (data.ok !== true) {
    throw new Error('Catalog API trả về ok=false: ' + text.slice(0, 300));
  }

  return data;
}

/** GET 1 JSON API chung (dùng cho các site trả JSON như kiraai.vn). */
function goiJsonApi_(site, url) {
  const headers = {
    accept: '*/*',
    'accept-language': 'vi,en;q=0.9',
    referer: site.referer,
    'user-agent': 'Mozilla/5.0 (compatible; GoogleAppsScript/1.0)',
  };

  const cookie = getScriptProperty_(
    site.cookieProperty || AI_FREE_CONFIG.COOKIE_PROPERTY,
    false
  );
  if (cookie) headers.Cookie = cookie;

  let lanThu = 0;
  while (true) {
    const res = UrlFetchApp.fetch(url, {
      method: 'get',
      headers: headers,
      muteHttpExceptions: true,
      followRedirects: true,
    });

    const code = res.getResponseCode();
    const text = res.getContentText();

    if (code >= 200 && code < 300) {
      try {
        return JSON.parse(text);
      } catch (e) {
        throw new Error('API trả về JSON không hợp lệ.');
      }
    }

    lanThu++;
    if (lanThu >= AI_FREE_CONFIG.RETRY) {
      throw new Error('API lỗi HTTP ' + code + ': ' + text.slice(0, 300));
    }
    Utilities.sleep(AI_FREE_CONFIG.RETRY_WAIT_MS);
  }
}

/** Đọc attribute trong thẻ HTML. */
function docAttribute_(html, attributeName) {
  const regex = new RegExp(
    attributeName + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')',
    'i'
  );
  const match = html.match(regex);
  return match ? giaiMaHtml_(match[1] != null ? match[1] : match[2]) : '';
}

/** Lấy toàn bộ model của 1 site: { model: record }. */
function layCatalogSite_(site) {
  if (site.kind === 'kiraai') return layKiraCatalog_(site);
  if (site.kind === 'tokenrouter') return layTokenrouterCatalog_(site);
  if (site.kind === 'scalerouter') return layScalerouterCatalog_(site);
  return layCkeyCatalog_(site);
}

/** ckey.vn: đọc tất cả các trang HTML cards. */
function layCkeyCatalog_(site) {
  const models = {};
  let page = 1;
  let pageCount = 1;

  while (page <= pageCount && page <= site.maxPages) {
    let data;
    let lanThu = 0;

    while (true) {
      try {
        data = goiCatalogPage_(site, page);
        break;
      } catch (e) {
        lanThu++;
        if (lanThu >= AI_FREE_CONFIG.RETRY) throw e;
        Utilities.sleep(AI_FREE_CONFIG.RETRY_WAIT_MS);
      }
    }

    parseModelCards_(String(data.cards_html || '')).forEach(function (m) {
      models[m.model] = m;
    });

    pageCount = Number(data.page_count) || 1;
    page++;
  }

  return models;
}

/** Parse toàn bộ <article> trong cards_html (cả free và trả phí). */
function parseModelCards_(cardsHtml) {
  const articles = cardsHtml.match(/<article\b[\s\S]*?<\/article>/gi) || [];
  const models = [];

  articles.forEach(function (articleHtml) {
    const openingTagMatch = articleHtml.match(/<article\b[^>]*>/i);
    if (!openingTagMatch) return;

    const tag = openingTagMatch[0];
    const model = docAttribute_(tag, 'data-model');
    if (!model) return;

    const detailMatch = articleHtml.match(
      /<a\b[^>]*href=["']([^"']*\/llm-api\/m\/[^"']*)["']/i
    );

    let detailUrl = '';
    if (detailMatch) {
      const path = giaiMaHtml_(detailMatch[1]);
      detailUrl =
        path.indexOf('http') === 0 ? path : 'https://ckey.vn' + path;
    } else {
      detailUrl =
        'https://ckey.vn/llm-api/m/' +
        model
          .split('/')
          .map(function (part) {
            return encodeURIComponent(part);
          })
          .join('/');
    }

    models.push({
      model: model,
      displayName:
        docAttribute_(tag, 'data-public-name') ||
        docAttribute_(tag, 'data-display') ||
        model,
      provider:
        model.indexOf('/') >= 0 ? model.split('/')[0] : '(khac)',
      family: docAttribute_(tag, 'data-family-label'),
      success: docAttribute_(tag, 'data-success'),
      requests: docAttribute_(tag, 'data-requests'),
      pricing: docAttribute_(tag, 'data-pricing').toLowerCase(),
      price: docAttribute_(tag, 'data-price'),
      detailUrl: detailUrl,
    });
  });

  return models;
}

/** Định dạng giá 1M token của kiraai.vn. */
function moTaGiaKira_(pricing) {
  const p = pricing || {};
  const input = Number(p.price_input_per_1m_vnd);
  const output = Number(p.price_output_per_1m_vnd);
  const hopLe = function (value) {
    return isFinite(value) && value > 0;
  };
  if (!hopLe(input) && !hopLe(output)) return '0 VND';
  return (
    'In ' +
    (hopLe(input) ? input : 0) +
    ' · Out ' +
    (hopLe(output) ? output : 0) +
    ' VND/1M'
  );
}

/** Chuẩn hoá 1 model của kiraai.vn về record chung. */
function taoRecordKira_(m, site) {
  const free = m.is_free === true;
  return {
    model: String(m.key),
    displayName: m.name || String(m.key),
    provider: '(site)',
    family: m.group || '',
    success: m.uptime && m.uptime.sla_pct != null ? String(m.uptime.sla_pct) : '',
    requests: '',
    pricing: free ? 'free' : 'paid',
    price: '',
    giaText: free ? 'Miễn phí' : moTaGiaKira_(m.pricing),
    detailUrl:
      site.baseUrl + '/models/' + encodeURIComponent(String(m.key)),
  };
}

/** kiraai.vn: 1 request JSON trả toàn bộ models (kèm featured_models trùng). */
function layKiraCatalog_(site) {
  const data = goiJsonApi_(site, site.catalogUrl);
  if (data.success !== true) {
    throw new Error('KiraAI API trả về success=false.');
  }

  const models = {};
  (data.models || []).forEach(function (m) {
    if (!m || !m.key) return;
    models[m.key] = taoRecordKira_(m, site);
  });

  return models;
}

/** Link chi tiết model của tokenrouter.com (encode từng đoạn, giữ dấu /). */
function duongDanModelTokenrouter_(modelName, site) {
  const path = String(modelName)
    .split('/')
    .map(encodeURIComponent)
    .join('/');
  return site.baseUrl + '/models/' + path + '/';
}

/** Định dạng giá của tokenrouter.com (USD). */
function moTaGiaTokenrouter_(m) {
  const quota = Number(m.quota_type);
  const gia = Number(m.model_price);

  // quota_type = 1: tính giá mỗi lần gọi, không theo token
  if (quota === 1) return '$' + gia + ' / lần gọi';

  // quota_type = 0: model_ratio * $2 / 1M token, output nhân completion_ratio
  const input = Number(m.model_ratio) * 2;
  const output = input * (Number(m.completion_ratio) || 1);
  return 'In $' + input + ' · Out $' + output + ' /1M';
}

/** Chuẩn hoá 1 model của tokenrouter.com về record chung. */
function taoRecordTokenrouter_(m, site) {
  const modelName = String(m.model_name);
  // Free khi không tính tiền cả theo token lẫn theo lần gọi
  const free = Number(m.model_ratio) === 0 && Number(m.model_price) === 0;
  return {
    model: modelName,
    displayName: modelName,
    provider: '(site)',
    family: m.tags || '',
    success: '',
    requests: '',
    pricing: free ? 'free' : 'paid',
    price: '',
    giaText: free ? 'Miễn phí' : moTaGiaTokenrouter_(m),
    detailUrl: duongDanModelTokenrouter_(modelName, site),
  };
}

/** tokenrouter.com: 1 request JSON public trả toàn bộ models + giá. */
function layTokenrouterCatalog_(site) {
  const data = goiJsonApi_(site, site.catalogUrl);
  if (String(data.success) !== 'true') {
    throw new Error('TokenRouter API trả về success=false.');
  }

  const models = {};
  (data.data || []).forEach(function (m) {
    if (!m || !m.model_name) return;
    models[m.model_name] = taoRecordTokenrouter_(m, site);
  });

  return models;
}

/** Định dạng giá của scalerouter.net (VND). */
function moTaGiaScalerouter_(m) {
  // TOKEN: giá theo 1M token; IMAGE/VIDEO: giá mỗi lần gọi
  if (String(m.pricingUnit || '').toUpperCase() === 'TOKEN') {
    return (
      'In ' + (Number(m.pricePrompt1M) || 0) +
      ' · Out ' + (Number(m.priceCompletion1M) || 0) +
      ' VND/1M'
    );
  }
  return (Number(m.priceVndPerUnit) || 0) + ' VND / lần gọi';
}

/** Link danh sách model (lọc theo provider) của scalerouter.net. */
function duongDanModelScalerouter_(m, site) {
  const provider = String(m.providerSlug || '').trim();
  return (
    site.baseUrl + '/models' +
    (provider ? '?provider=' + encodeURIComponent(provider) : '')
  );
}

/** Chuẩn hoá 1 model của scalerouter.net về record chung. */
function taoRecordScalerouter_(m, site) {
  const model = String(m.slug);
  const laToken = String(m.pricingUnit || '').toUpperCase() === 'TOKEN';
  const ngung = m.isActive === false;
  const coGia = m.pricePrompt1M != null && m.priceCompletion1M != null;
  // Chỉ model text (TOKEN) mới đẩy vào 9Router; free khi giá vào/ra đều 0.
  const free =
    laToken &&
    !ngung &&
    coGia &&
    Number(m.pricePrompt1M) === 0 &&
    Number(m.priceCompletion1M) === 0;
  return {
    model: model,
    displayName: m.displayName || model,
    provider: '(site)',
    family: (m.provider && m.provider.name) || m.providerSlug || '',
    success: '',
    requests: '',
    pricing: free ? 'free' : 'paid',
    price: '',
    giaText: free
      ? 'Miễn phí'
      : (ngung ? 'Ngừng hoạt động' : moTaGiaScalerouter_(m)),
    detailUrl: duongDanModelScalerouter_(m, site),
  };
}

/** scalerouter.net: 1 request JSON public trả toàn bộ model + giá + unit. */
function layScalerouterCatalog_(site) {
  const data = goiJsonApi_(site, site.catalogUrl);
  const rows = data.data || [];
  if (!rows.length) {
    throw new Error('ScaleRouter API trả về danh sách model rỗng.');
  }

  const models = {};
  rows.forEach(function (m) {
    if (!m || !m.slug) return;
    models[String(m.slug)] = taoRecordScalerouter_(m, site);
  });

  return models;
}

function laFree_(m) {
  return !!m && m.pricing === 'free';
}

function moTaGia_(m) {
  if (!m) return '';
  if (m.giaText) return m.giaText;
  if (laFree_(m)) return 'Miễn phí';
  if (m.price !== '') return m.price + ' VND';
  return m.pricing || '?';
}

/** Mô tả phụ cho tin Zalo (model hiển thị riêng): "97.4%". */
function moTaNgan_(m) {
  if (!m) return '';
  return m.success ? m.success + '%' : '';
}

/**********************************************************************
 * 3. ZALO
 **********************************************************************/

function sendZaloMessage(text, chatId) {
  const token = getScriptProperty_(AI_FREE_CONFIG.ZALO_TOKEN_PROPERTY, true);
  const target =
    chatId || getScriptProperty_(AI_FREE_CONFIG.ZALO_CHAT_ID_PROPERTY, true);

  const res = UrlFetchApp.fetch(
    'https://bot-api.zapps.me/bot' + token + '/sendMessage',
    {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        chat_id: target,
        text: text,
        parse_mode: 'HTML',
      }),
      muteHttpExceptions: true,
    }
  );

  const code = res.getResponseCode();
  const body = res.getContentText();

  if (code < 200 || code >= 300) {
    throw new Error('Zalo HTTP ' + code + ': ' + body.slice(0, 300));
  }

  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch (e) {
    throw new Error('Zalo trả về dữ liệu không phải JSON.');
  }

  if (parsed.ok === false) {
    throw new Error('Zalo từ chối tin nhắn: ' + body.slice(0, 300));
  }

  return parsed;
}

/** Chia tin nhắn dài thành nhiều phần theo dòng. */
function chiaTinNhan_(text, maxChars) {
  const chunks = [];
  let current = '';

  String(text)
    .split('\n')
    .forEach(function (line) {
      const candidate = current ? current + '\n' + line : line;

      if (candidate.length <= maxChars) {
        current = candidate;
        return;
      }

      if (current) chunks.push(current);

      if (line.length <= maxChars) {
        current = line;
        return;
      }

      for (let i = 0; i < line.length; i += maxChars) {
        chunks.push(line.slice(i, i + maxChars));
      }
      current = '';
    });

  if (current) chunks.push(current);
  return chunks;
}

/**********************************************************************
 * 4. SHEET LOG
 **********************************************************************/

function tenSheet_(site, provider) {
  const prefix = site.sheetPrefix || site.label;
  const name = site.splitByProvider ? prefix + ' · ' + provider : prefix;
  // Sheet name: tối đa 100 ký tự, không chứa : \ / ? * [ ]
  return name.replace(/[:\\/?*[\]]/g, '-').slice(0, 100);
}

/** Khoá provider của 1 model: theo provider (ckey) hoặc cả site (kiraai). */
function khoaProvider_(site, m) {
  if (!site.splitByProvider) return '(site)';
  return (m && m.provider) || '(khac)';
}

/** Tên provider hiển thị trong tin Zalo. */
function hienThiProvider_(site, provider) {
  return provider === '(site)' ? site.label : provider;
}

function laySheet_(ss, site, provider) {
  const name = tenSheet_(site, provider);
  let sheet = ss.getSheetByName(name);

  if (sheet) return sheet;

  sheet = ss.insertSheet(name);
  sheet.getRange(1, 1, 1, HEADER.length).setValues([HEADER]);
  sheet.getRange(1, 1, 1, HEADER.length).setFontWeight('bold');
  sheet.setFrozenRows(1);
  return sheet;
}

/** Các provider đã có sheet log của site này. */
function lietKeProviderSheets_(ss, site) {
  const prefix = site.sheetPrefix || site.label;

  if (!site.splitByProvider) {
    const coSheet = ss.getSheets().some(function (sheet) {
      return sheet.getName() === prefix;
    });
    return coSheet ? ['(site)'] : [];
  }

  const dau = prefix + ' · ';
  const providers = {};

  ss.getSheets().forEach(function (sheet) {
    const name = sheet.getName();
    if (name.indexOf(dau) !== 0) return;
    const provider = name.slice(dau.length).trim();
    if (provider) providers[provider] = true;
  });

  return Object.keys(providers);
}

function taoDongMoi_(m, nowText) {
  const row = [];
  row[COT.MODEL - 1] = m.model;
  row[COT.TEN - 1] = m.displayName;
  row[COT.FAMILY - 1] = m.family;
  row[COT.SUCCESS - 1] = m.success;
  row[COT.REQUESTS - 1] = m.requests;
  row[COT.GIA - 1] = moTaGia_(m);
  row[COT.TRANG_THAI - 1] = AI_FREE_TRANG_THAI.FREE;
  row[COT.LINK - 1] = m.detailUrl;
  row[COT.LAN_DAU - 1] = nowText;
  row[COT.LAN_CAP_NHAT - 1] = nowText;
  row[COT.GHI_CHU - 1] = '';
  return row;
}

/**
 * So sánh danh sách free hiện tại của 1 provider với sheet log,
 * cập nhật sheet và trả về danh sách thay đổi.
 */
function xuLyProvider_(ss, site, provider, freeMap, allMap, nowText) {
  const sheet = laySheet_(ss, site, provider);
  const range = sheet.getDataRange();
  const raw =
    range.getNumRows() > 1 ? range.getValues().slice(1) : [];

  const data = raw.map(function (row) {
    const out = [];
    for (let i = 0; i < HEADER.length; i++) {
      out.push(row[i] === null || row[i] === undefined ? '' : row[i]);
    }
    return out;
  });

  const viTri = {};
  data.forEach(function (row, index) {
    const model = String(row[COT.MODEL - 1] || '').trim();
    if (model) viTri[model] = index;
  });

  const changes = [];

  // --- 4.1 Model đang free ---
  Object.keys(freeMap).forEach(function (model) {
    const m = freeMap[model];
    const index = viTri[model];

    if (index === undefined) {
      data.push(taoDongMoi_(m, nowText));
      viTri[model] = data.length - 1;
      changes.push({
        loai: LOAI_THAY_DOI.NEW,
        model: model,
        provider: provider,
        moTa: moTaNgan_(m),
      });
      return;
    }

    const row = data[index];
    const trangThaiCu = String(row[COT.TRANG_THAI - 1] || '');
    const successCu = String(row[COT.SUCCESS - 1] || '');

    if (trangThaiCu !== AI_FREE_TRANG_THAI.FREE) {
      changes.push({
        loai: LOAI_THAY_DOI.BACK,
        model: model,
        provider: provider,
        moTa:
          (moTaNgan_(m) ? moTaNgan_(m) + ' ' : '') +
          '(trước: ' +
          (trangThaiCu || '?') +
          ')',
      });
      row[COT.GHI_CHU - 1] = 'Free lại (trước: ' + (trangThaiCu || '?') + ')';
    } else if (successCu !== m.success) {
      row[COT.GHI_CHU - 1] =
        'Success: ' + (successCu || '?') + '% → ' + (m.success || '?') + '%';
    }

    row[COT.TEN - 1] = m.displayName;
    row[COT.FAMILY - 1] = m.family;
    row[COT.SUCCESS - 1] = m.success;
    row[COT.REQUESTS - 1] = m.requests;
    row[COT.GIA - 1] = moTaGia_(m);
    row[COT.TRANG_THAI - 1] = AI_FREE_TRANG_THAI.FREE;
    row[COT.LINK - 1] = m.detailUrl;
    row[COT.LAN_CAP_NHAT - 1] = nowText;
  });

  // --- 4.2 Model từng free, giờ không còn free ---
  Object.keys(viTri).forEach(function (model) {
    if (freeMap[model]) return;

    const row = data[viTri[model]];
    const trangThaiCu = String(row[COT.TRANG_THAI - 1] || '');

    // Dòng đã hết free từ lượt trước: chỉ cập nhật số liệu, không báo.
    if (trangThaiCu !== AI_FREE_TRANG_THAI.FREE) {
      const m = allMap[model];
      if (m) {
        row[COT.GIA - 1] = moTaGia_(m);
        row[COT.SUCCESS - 1] = m.success;
        row[COT.REQUESTS - 1] = m.requests;
        row[COT.LAN_CAP_NHAT - 1] = nowText;
      } else if (trangThaiCu === AI_FREE_TRANG_THAI.HET_FREE) {
        row[COT.TRANG_THAI - 1] = AI_FREE_TRANG_THAI.BI_XOA;
        row[COT.GHI_CHU - 1] = 'Không còn trong catalog';
        row[COT.LAN_CAP_NHAT - 1] = nowText;
      }
      return;
    }

    const conTrongCatalog = allMap[model];

    if (conTrongCatalog) {
      row[COT.TRANG_THAI - 1] = AI_FREE_TRANG_THAI.HET_FREE;
      row[COT.GIA - 1] = moTaGia_(conTrongCatalog);
      row[COT.GHI_CHU - 1] = 'Hết free → ' + moTaGia_(conTrongCatalog);
      changes.push({
        loai: LOAI_THAY_DOI.UNFREE,
        model: model,
        provider: provider,
        moTa: moTaGia_(conTrongCatalog),
      });
    } else {
      row[COT.TRANG_THAI - 1] = AI_FREE_TRANG_THAI.BI_XOA;
      row[COT.GHI_CHU - 1] = 'Không còn trong catalog';
      changes.push({
        loai: LOAI_THAY_DOI.REMOVED,
        model: model,
        provider: provider,
        moTa: '',
      });
    }

    row[COT.LAN_CAP_NHAT - 1] = nowText;
  });

  // --- 4.3 Ghi lại toàn bộ (1 lần gọi) ---
  if (data.length > 0) {
    const canRows = data.length + 1;
    if (sheet.getMaxRows() < canRows) {
      sheet.insertRowsAfter(
        sheet.getMaxRows(),
        canRows - sheet.getMaxRows()
      );
    }
    sheet
      .getRange(2, 1, data.length, HEADER.length)
      .setValues(data);
  }

  return changes;
}

/**********************************************************************
 * 5. TIN NHẮN ZALO
 **********************************************************************/

function taoTinNhan_(site, changes, freeModels, nowText, nineRouterSync) {
  const counts = {};
  changes.forEach(function (change) {
    counts[change.loai] = (counts[change.loai] || 0) + 1;
  });

  const tomTat = [
    LOAI_THAY_DOI.NEW,
    LOAI_THAY_DOI.BACK,
    LOAI_THAY_DOI.UNFREE,
    LOAI_THAY_DOI.REMOVED,
  ]
    .filter(function (loai) {
      return counts[loai];
    })
    .map(function (loai) {
      return counts[loai] + ' ' + NHAN_THAY_DOI[loai].toLowerCase();
    })
    .join(' · ');

  const lines = [
    '<b>' + escapeHtml_(site.label) + ' — model free thay đổi</b>',
    escapeHtml_(nowText) + ' · ' + tomTat,
    '',
  ];

  const theoProvider = {};
  changes.forEach(function (change) {
    const provider = change.provider || '(khac)';
    if (!theoProvider[provider]) theoProvider[provider] = [];
    theoProvider[provider].push(change);
  });

  Object.keys(theoProvider).forEach(function (provider) {
    if (site.splitByProvider) {
      lines.push(
        '<b>' + escapeHtml_(hienThiProvider_(site, provider)) + '</b>'
      );
    }

    [LOAI_THAY_DOI.NEW, LOAI_THAY_DOI.BACK, LOAI_THAY_DOI.UNFREE, LOAI_THAY_DOI.REMOVED].forEach(
      function (loai) {
        const items = theoProvider[provider].filter(function (change) {
          return change.loai === loai;
        });
        if (!items.length) return;

        const dauHieu =
          loai === LOAI_THAY_DOI.NEW
            ? '+'
            : loai === LOAI_THAY_DOI.BACK
              ? '↺'
              : loai === LOAI_THAY_DOI.UNFREE
                ? '-'
                : 'x';

        items.forEach(function (item) {
          lines.push(
            dauHieu +
              ' ' +
              escapeHtml_(item.model) +
              (item.moTa ? ' · ' + escapeHtml_(item.moTa) : '')
          );
        });
      }
    );

    lines.push('');
  });

  const freeNow = (freeModels || []).slice().sort();
  lines.push(
    freeNow.length
      ? '<b>Còn free (' +
          freeNow.length +
          ')</b>: ' +
          freeNow.map(escapeHtml_).join(', ')
      : '<b>Còn free (0)</b>'
  );
  lines.push('');

  const dong9Router = taoDong9Router_(nineRouterSync);
  if (dong9Router) {
    lines.push(dong9Router);
    lines.push('');
  }

  lines.push('Log: ' + escapeHtml_(sheetLink_()));
  return lines.join('\n');
}

/**********************************************************************
 * 6. ENTRY POINT
 **********************************************************************/

function theoDoiModelFree() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(AI_FREE_CONFIG.LOCK_WAIT_MS)) {
    Logger.log('Đang có lượt chạy khác, bỏ qua lượt này.');
    return;
  }

  try {
    const nowText = bayGio_();
    const ss = SpreadsheetApp.openById(AI_FREE_CONFIG.SPREADSHEET_ID);
    const tinNhan = [];

    AI_FREE_CONFIG.SITES.forEach(function (site) {
      try {
        const all = layCatalogSite_(site);

        const freeMap = {};
        Object.keys(all).forEach(function (model) {
          if (laFree_(all[model])) freeMap[model] = all[model];
        });

        const providers = {};
        Object.keys(freeMap).forEach(function (model) {
          providers[khoaProvider_(site, freeMap[model])] = true;
        });
        lietKeProviderSheets_(ss, site).forEach(function (provider) {
          providers[provider] = true;
        });

        const changes = [];
        Object.keys(providers).forEach(function (provider) {
          const freeCuaProvider = {};
          Object.keys(freeMap).forEach(function (model) {
            if (khoaProvider_(site, freeMap[model]) === provider) {
              freeCuaProvider[model] = freeMap[model];
            }
          });

          changes.push.apply(
            changes,
            xuLyProvider_(ss, site, provider, freeCuaProvider, all, nowText)
          );
        });

        Logger.log(
          site.label +
            ': ' +
            Object.keys(all).length +
            ' model, ' +
            Object.keys(freeMap).length +
            ' free, ' +
            changes.length +
            ' thay đổi'
        );

        let nineRouterSync = null;

        if (changes.length > 0 && AI_FREE_CONFIG.AUTO_ADD_TO_9ROUTER === true) {
          try {
            nineRouterSync = applyFreeModelsTo9Router_(site, changes);

            Logger.log(
              '9Router ' + site.label +
              ': provider +' + nineRouterSync.added.length +
              ', combo +' + nineRouterSync.comboAdded.length +
              '/-' + nineRouterSync.comboRemoved.length +
              ', lỗi ' +
              (nineRouterSync.failed.length + nineRouterSync.comboFailed.length)
            );
          } catch (e) {
            Logger.log('9Router sync lỗi ' + site.label + ': ' + (e && e.message));
          }
        }

        if (changes.length > 0) {
          tinNhan.push(
            taoTinNhan_(
              site,
              changes,
              Object.keys(freeMap),
              nowText,
              nineRouterSync
            )
          );
        }
      } catch (e) {
        Logger.log('Lỗi site ' + site.label + ': ' + (e && e.message));
      }
    });

    if (!tinNhan.length) {
      Logger.log('Không có thay đổi, không gửi Zalo.');
      return;
    }

    const chatId = getScriptProperty_(
      AI_FREE_CONFIG.ZALO_CHAT_ID_PROPERTY,
      true
    );

    const messages = chiaTinNhan_(
      tinNhan.join('\n\n'),
      AI_FREE_CONFIG.ZALO_MESSAGE_MAX_CHARS
    );

    messages.forEach(function (chunk, index) {
      sendZaloMessage(chunk, chatId);
      if (index < messages.length - 1) Utilities.sleep(500);
    });

    Logger.log('Đã gửi ' + messages.length + ' tin nhắn Zalo.');
  } finally {
    lock.releaseLock();
  }
}

/** Chạy thử: chỉ log, không ghi sheet và không gửi Zalo. */
function kiemTraCatalog() {
  AI_FREE_CONFIG.SITES.forEach(function (site) {
    const all = layCatalogSite_(site);
    const freeModels = Object.keys(all)
      .map(function (model) {
        return all[model];
      })
      .filter(laFree_);

    Logger.log(site.label + ': ' + Object.keys(all).length + ' model');
    freeModels.forEach(function (m) {
      Logger.log(
        'FREE ' + m.model + (m.success ? ' · ' + m.success + '%' : '')
      );
    });
  });
}

/**********************************************************************
 * 7. 9ROUTER SYNC
 **********************************************************************/

/**
 * Áp dụng model free vào 9Router.
 *
 * Provider:
 *   NEW/BACK → addProviderModel()
 *   Không tự xoá provider khi UNFREE/REMOVED.
 *
 * Combo:
 *   NEW/BACK → addComboModel()   với id "<provider alias>/<model>"
 *   UNFREE/REMOVED → removeComboModel()
 */
function applyFreeModelsTo9Router_(site, changes) {
  const result = {
    providers: [],
    added: [],
    failed: [],
    combos: [],
    comboAdded: [],
    comboRemoved: [],
    comboFailed: [],
  };

  const targets = resolveNineRouterProviders_(site);
  result.providers = targets.map(function (provider) {
    return {
      alias: provider.alias,
      name: provider.name || provider.alias,
      prefix: provider.prefix || '',
    };
  });

  if (!(changes || []).length) return result;

  ensureAIGateUpdateLog_();

  const wanted = (changes || []).filter(function (change) {
    return (
      change.loai === LOAI_THAY_DOI.NEW ||
      change.loai === LOAI_THAY_DOI.BACK
    );
  });

  const seen = {};
  if (targets.length) {
    wanted.forEach(function (change) {
      const model = String(change.model || '').trim();
      if (!model) return;

      targets.forEach(function (provider) {
        const key = provider.alias + '|' + model;
        if (seen[key]) return;
        seen[key] = true;

        try {
          addProviderModel(provider.alias, model, model, 'llm');
          result.added.push({
            model: model,
            provider: provider.alias,
          });
        } catch (err) {
          result.failed.push({
            model: model,
            provider: provider.alias,
            error: err && err.message ? err.message : String(err),
          });
        }
      });
    });
  }

  const combo = applyFreeModelsToCombo_(site, changes, targets);
  result.combos = combo.combos;
  result.comboAdded = combo.added;
  result.comboRemoved = combo.removed;
  result.comboFailed = combo.failed;

  return result;
}

/**
 * Id model dùng trong combo 9Router: "<provider prefix>/<model>".
 *
 * 9Router tách provider ở dấu "/" đầu tiên, nên model thô của site
 * (vd "dungcsnd113/subq-savant-1.4") phải có tiền tố prefix provider
 * ("ckey-r/dungcsnd113/subq-savant-1.4"). Model đã có tiền tố thì giữ nguyên.
 *
 * Provider node dùng provider.prefix (alias của node là id nội bộ, không dùng
 * được trong combo). Provider builtin không có prefix → fallback về alias.
 */
function comboModelId_(provider, model) {
  const prefix = String((provider && provider.prefix) || '').trim();
  const alias = String((provider && provider.alias) || '').trim();
  const tienTo = prefix || alias;
  const value = String(model || '').trim();
  if (!value) return '';
  if (!tienTo) return value;
  return value.indexOf(tienTo + '/') === 0 ? value : tienTo + '/' + value;
}

/**
 * Đồng bộ combo 9Router.
 *
 * NEW/BACK        → addComboModel() với "<provider prefix>/<model>"
 * UNFREE/REMOVED  → removeComboModel() cho cả id có tiền tố và id thô cũ
 *
 * @param {Object} site Site config.
 * @param {Array} changes Danh sách thay đổi của site.
 * @param {Array=} targets Provider 9Router đã resolve của site.
 */
function applyFreeModelsToCombo_(site, changes, targets) {
  const result = {
    combos: [],
    added: [],
    removed: [],
    failed: [],
  };

  if (AI_FREE_CONFIG.AUTO_SYNC_COMBO !== true) return result;

  const combos = resolveNineRouterCombos_(site);
  result.combos = combos;
  if (!combos.length) return result;

  const providers = (targets || []).filter(function (provider) {
    return provider && (provider.prefix || provider.alias);
  });

  const addModels = {};
  const removeModels = {};

  (changes || []).forEach(function (change) {
    const model = String(change.model || '').trim();
    if (!model) return;

    if (
      change.loai === LOAI_THAY_DOI.NEW ||
      change.loai === LOAI_THAY_DOI.BACK
    ) {
      addModels[model] = true;
    } else if (
      change.loai === LOAI_THAY_DOI.UNFREE ||
      change.loai === LOAI_THAY_DOI.REMOVED
    ) {
      removeModels[model] = true;
    }
  });

  // Model đang free lại trong cùng lượt thì ưu tiên giữ lại.
  Object.keys(addModels).forEach(function (model) {
    delete removeModels[model];
  });

  // model gốc → danh sách id combo ("<prefix>/<model>").
  const addIds = {};
  const removeIds = {};

  const providerMacDinh = providers.length ? providers : [{ prefix: '', alias: '' }];

  // Tiền tố provider trong combo: prefix (provider node) hoặc alias (builtin).
  function tienToProvider_(provider) {
    return String((provider && (provider.prefix || provider.alias)) || '').trim();
  }

  // Model đã có sẵn tiền tố 1 provider → chỉ thuộc provider đó.
  function providerDaCoTienTo_(model) {
    for (let i = 0; i < providers.length; i++) {
      const tienTo = tienToProvider_(providers[i]);
      if (tienTo && model.indexOf(tienTo + '/') === 0) return providers[i];
    }
    return null;
  }

  Object.keys(addModels).forEach(function (model) {
    const daCo = providerDaCoTienTo_(model);
    const ds = daCo ? [daCo] : providerMacDinh;
    ds.forEach(function (provider) {
      const id = comboModelId_(provider, model);
      addIds[id] = { id: id, model: model };
    });
  });

  Object.keys(removeModels).forEach(function (model) {
    const daCo = providerDaCoTienTo_(model);
    const ds = daCo ? [daCo] : providerMacDinh;
    ds.forEach(function (provider) {
      const id = comboModelId_(provider, model);
      removeIds[id] = { id: id, model: model };
    });
    // Dọn luôn id thô do bản cũ thêm sai (thiếu tiền tố provider).
    if (!daCo) removeIds[model] = { id: model, model: model };
  });

  const seen = {};
  Object.keys(addIds).forEach(function (id) {
    const item = addIds[id];
    combos.forEach(function (combo) {
      const key = 'add|' + combo + '|' + id;
      if (seen[key]) return;
      seen[key] = true;

      try {
        addComboModel(combo, id);
        result.added.push({ combo: combo, model: item.model, comboModel: id });
      } catch (err) {
        result.failed.push({
          combo: combo,
          model: id,
          action: 'add',
          error: err && err.message ? err.message : String(err),
        });
      }
    });
  });

  Object.keys(removeIds).forEach(function (id) {
    const item = removeIds[id];
    combos.forEach(function (combo) {
      const key = 'remove|' + combo + '|' + id;
      if (seen[key]) return;
      seen[key] = true;

      try {
        removeComboModel(combo, id);
        result.removed.push({ combo: combo, model: item.model, comboModel: id });
      } catch (err) {
        result.failed.push({
          combo: combo,
          model: id,
          action: 'remove',
          error: err && err.message ? err.message : String(err),
        });
      }
    });
  });

  return result;
}

/** Combo đích cho 1 site: site.nineRouterCombos → NINE_ROUTER_COMBOS. */
function resolveNineRouterCombos_(site) {
  const raw = (site.nineRouterCombos && site.nineRouterCombos.length)
    ? site.nineRouterCombos
    : (AI_FREE_CONFIG.NINE_ROUTER_COMBOS || []);

  const combos = {};
  raw.forEach(function (name) {
    const value = String(name || '').trim();
    if (value) combos[value] = true;
  });

  return Object.keys(combos);
}

/**
 * Resolve danh sách provider 9Router cho 1 site.
 *
 * site['9router'] là tiền tố provider, khớp startsWith trên
 * alias/prefix/name và không phân biệt hoa thường.
 * vd 'ckey' → ckey-c, ckey-r.
 */
function resolveNineRouterProviders_(site) {
  const cauHinh = site['9router'];
  const queries = Array.isArray(cauHinh)
    ? cauHinh
    : (cauHinh ? [cauHinh] : []);

  if (!queries.length) {
    throw new Error(
      'Site "' + (site.label || site.key) + '" chưa cấu hình 9router.'
    );
  }

  const providers = {};
  queries.forEach(function (query) {
    const prefix = String(query || '').trim().toLowerCase();
    if (!prefix) return;

    const found = listProviders(prefix);
    if (!found.length) {
      throw new Error('Không tìm thấy provider 9Router: ' + prefix);
    }

    const batDauBang = function (value) {
      return String(value || '').toLowerCase().indexOf(prefix) === 0;
    };

    const chosen = found.filter(function (provider) {
      return (
        batDauBang(provider.alias) ||
        batDauBang(provider.prefix) ||
        batDauBang(provider.name)
      );
    });

    if (!chosen.length) {
      throw new Error(
        'Không có provider 9Router nào bắt đầu bằng "' + prefix + '". Ứng viên: ' +
        found.map(function (provider) {
          return provider.alias + ' (' + (provider.name || provider.alias) + ')';
        }).join(', ')
      );
    }

    chosen.forEach(function (provider) {
      providers[provider.alias] = provider;
    });
  });

  return Object.keys(providers).map(function (alias) {
    return providers[alias];
  });
}

/** Nếu chưa cấu hình AI Gate log sheet, dùng luôn spreadsheet của watcher. */
function ensureAIGateUpdateLog_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty(AI_GATE_LOG_SHEET_ID_KEY)) return;

  props.setProperty(AI_GATE_LOG_SHEET_ID_KEY, AI_FREE_CONFIG.SPREADSHEET_ID);
  props.setProperty(
    AI_GATE_LOG_SHEET_NAME_KEY,
    AI_FREE_CONFIG.AI_GATE_LOG_SHEET_NAME || AI_GATE_LOG_DEFAULT_SHEET_NAME
  );
}

/** Dòng tóm tắt 9Router để chèn vào tin Zalo. */
function taoDong9Router_(sync) {
  if (!sync) return '';

  const addedModels = {};
  const addedProviders = {};
  sync.added.forEach(function (item) {
    addedModels[item.model] = true;
    addedProviders[item.provider] = true;
  });

  const comboAdded = {};
  const comboRemoved = {};
  sync.comboAdded.forEach(function (item) {
    comboAdded[item.model] = true;
  });
  sync.comboRemoved.forEach(function (item) {
    comboRemoved[item.model] = true;
  });

  const parts = [];

  if (Object.keys(addedModels).length) {
    parts.push(
      '+' + Object.keys(addedModels).length + ' model vào ' +
      Object.keys(addedProviders).length + ' provider'
    );
  }
  if (Object.keys(comboAdded).length) {
    parts.push('combo +' + Object.keys(comboAdded).length);
  }
  if (Object.keys(comboRemoved).length) {
    parts.push('combo -' + Object.keys(comboRemoved).length);
  }

  const failed =
    sync.failed.length +
    sync.comboFailed.length;
  if (failed) {
    parts.push('lỗi ' + failed);
  }

  if (!parts.length) return '';
  return '<b>9Router</b>: ' + escapeHtml_(parts.join(' · '));
}
