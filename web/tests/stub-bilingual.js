/**
 * 双语契约与“关于”页 Node 校验脚本（由 test_bilingual_about.py 调用）。
 *
 * 检验两件事：
 *   1. courses-en.js 与 courses.js / open-source.js 结构 1:1 严格一致；
 *   2. 所有页面模块在 zh-CN 与 en-US 两种语言下均可无报错渲染，且“关于”页包含
 *      真实版本号与可点击 GitHub 链接，英文模式下页面主体无残留中文。
 */
"use strict";

const path = require("path");

function makeNode() {
  const node = {
    children: [],
    style: { setProperty() {} },
    dataset: {},
    attributes: {},
    classList: {
      add() {}, remove() {}, toggle() {}, contains() { return false; },
    },
    setAttribute(k, v) { this.attributes[k] = v; },
    getAttribute(k) { return this.attributes[k] || null; },
    removeAttribute(k) { delete this.attributes[k]; },
    appendChild(c) { this.children.push(c); return c; },
    append(...cs) { cs.forEach((c) => this.children.push(c)); },
    remove() {}, focus() {}, click() {}, blur() {}, submit() {},
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
    querySelector() { return makeNode(); },
    querySelectorAll() { return []; },
    closest() { return makeNode(); },
    matches() { return false; },
    contains() { return false; },
    insertAdjacentHTML() {},
    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; },
    scrollTop: 0, scrollHeight: 0, clientHeight: 100, clientWidth: 1000, scrollIntoView() {},
    set innerHTML(v) { this._h = String(v); },
    get innerHTML() { return this._h || ""; },
    set textContent(v) { this._t = String(v); },
    get textContent() { return this._t || ""; },
    set value(v) { this._v = String(v); },
    get value() { return this._v || ""; },
    set checked(v) { this._c = Boolean(v); },
    get checked() { return Boolean(this._c); },
    set disabled(v) { this._d = Boolean(v); },
    get disabled() { return Boolean(this._d); },
  };
  return node;
}

const staticDir = path.join(__dirname, "..", "static");

function runCourseParity() {
  global.window = global;
  require(path.join(staticDir, "courses.js"));
  require(path.join(staticDir, "open-source.js"));
  require(path.join(staticDir, "courses-en.js"));

  const diffs = [];
  const order = window.PVL_LESSON_ORDER || [];
  const zhCourses = window.PVL_COURSES || {};
  const enCourses = window.PVL_COURSES_EN || {};

  order.forEach(function (id) {
    const z = zhCourses[id];
    const e = enCourses[id];
    if (!e) { diffs.push("missing EN course: " + id); return; }
    if (z.minutes !== e.minutes) diffs.push(id + " minutes mismatch");
    if ((z.goals || []).length !== (e.goals || []).length) diffs.push(id + " goals count mismatch");
    if ((z.checklist || []).length !== (e.checklist || []).length) diffs.push(id + " checklist count mismatch");
    if ((z.prerequisites || []).length !== (e.prerequisites || []).length) diffs.push(id + " prerequisites count mismatch");
    if ((z.demo && z.demo.type) !== (e.demo && e.demo.type)) diffs.push(id + " demo.type mismatch");
    if ((z.sections || []).length !== (e.sections || []).length) {
      diffs.push(id + " sections count mismatch");
    } else {
      z.sections.forEach(function (zs, idx) {
        const es = e.sections[idx];
        if ((zs.paragraphs || []).length !== (es.paragraphs || []).length) diffs.push(id + " s" + idx + " paragraphs mismatch");
        if ((zs.bullets || []).length !== (es.bullets || []).length) diffs.push(id + " s" + idx + " bullets mismatch");
        if ((zs.steps || []).length !== (es.steps || []).length) diffs.push(id + " s" + idx + " steps mismatch");
        if (Boolean(zs.note) !== Boolean(es.note)) diffs.push(id + " s" + idx + " note presence mismatch");
      });
    }
  });

  const zhOs = window.PVL_OPEN_SOURCE || [];
  const enOs = window.PVL_OPEN_SOURCE_EN || [];
  if (zhOs.length !== enOs.length) {
    diffs.push("open-source count mismatch: " + zhOs.length + " vs " + enOs.length);
  } else {
    zhOs.forEach(function (z, idx) {
      const e = enOs[idx];
      if (z.id !== e.id) diffs.push("open-source id mismatch at " + idx);
      if (JSON.stringify(z.lessons) !== JSON.stringify(e.lessons)) diffs.push("open-source lessons mismatch: " + z.id);
      if (!e.guide) { diffs.push("missing EN guide: " + z.id); return; }
      if (z.guide.concepts.length !== e.guide.concepts.length) diffs.push(z.id + " concepts count mismatch");
      if (z.guide.reading.length !== e.guide.reading.length) diffs.push(z.id + " reading count mismatch");
      if (z.guide.workshop.tasks.length !== e.guide.workshop.tasks.length) diffs.push(z.id + " tasks count mismatch");
      if (z.guide.workshop.outputs.length !== e.guide.workshop.outputs.length) diffs.push(z.id + " outputs count mismatch");
      if (z.guide.checks.length !== e.guide.checks.length) diffs.push(z.id + " checks count mismatch");
      if (z.guide.pitfalls.length !== e.guide.pitfalls.length) diffs.push(z.id + " pitfalls count mismatch");
    });
  }

  console.log("PARITY:" + JSON.stringify({
    lessonCount: Object.keys(enCourses).length,
    openSourceCount: enOs.length,
    diffs: diffs,
  }));
}

async function runPageRender(lang, filename) {
  global.window = global;
  global.document = {
    readyState: "complete",
    createElement() { return makeNode(); },
    createDocumentFragment() { return makeNode(); },
    createTextNode() { return makeNode(); },
    getElementById() { return makeNode(); },
    querySelector() { return makeNode(); },
    querySelectorAll() { return []; },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return true; },
    body: makeNode(),
    documentElement: makeNode(),
  };
  global.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {}, clear() {} };
  global.location = { hash: "#/", pathname: "/", search: "", href: "http://127.0.0.1/" };
  global.history = { pushState() {}, replaceState() {} };
  global.fetch = function () { return Promise.reject(Object.assign(new Error("stub"), { code: "network_error" })); };
  global.requestAnimationFrame = function () { return 0; };
  global.cancelAnimationFrame = function () {};
  global.setInterval = function () { return 0; };
  global.clearInterval = function () {};
  const REAL_SET_TIMEOUT = global.setTimeout;
  global.setTimeout = function () { return 0; };
  global.clearTimeout = function () {};
  global.confirm = function () { return false; };
  global.prompt = function () { return null; };

  require(path.join(staticDir, "i18n.js"));
  require(path.join(staticDir, "courses.js"));
  require(path.join(staticDir, "open-source.js"));
  require(path.join(staticDir, "courses-en.js"));

  window.PVL_I18N.setLangInternal(lang);
  const I18N = window.PVL_I18N;

  window.PVL = {
    api(endpoint) {
      if (endpoint === "/api/health") {
        return Promise.resolve({
          ok: true,
          service: "phonevision-lab-web",
          brand: "Continuum",
          engine: "PhoneVision Lab",
          version: "0.1.0-alpha.1",
          release_stage: "pre-release",
          license: "MIT",
          repository: "https://github.com/Sansi-34/phonevision-lab",
        });
      }
      if (endpoint === "/api/train/environment") {
        return Promise.resolve({ ready: true, tensorflow: true, tensorflow_version: "2.21.0", gpu: false, gpu_devices: [] });
      }
      return Promise.reject(new Error("stub: not mocked"));
    },
    store: { completedLessons: [], lastVisited: [], language: lang, lastPhoneAddress: "", lastControllerAddress: "", recentPhones: [], pipelineMarks: {} },
    saveStore() {},
    escapeHtml(s) { return String(s === undefined || s === null ? "" : s); },
    metricValue(v, unit, unavailable) {
      if (v === null || v === undefined || v === "") return "— " + (unavailable || I18N.t("metric.unavailable"));
      return String(v) + (unit || "");
    },
    formatTime() { return "0:00"; },
    el() { return makeNode(); },
    icon() { return "<svg></svg>"; },
    blueprint() { return "<svg></svg>"; },
    workflowBar() { return '<div class="wf-bar"></div>'; },
    copyText() {},
    toast() {},
    log() {},
    getLogs() { return []; },
    clearLogs() {},
    describeError(e) { return { code: (e && e.code) || "unknown", message: (e && e.message) || String(e), hint: "" }; },
    render() {},
    refreshGlobalStatus() { return Promise.resolve(); },
    lang: I18N.getLang,
    isEn: I18N.isEn,
    t: I18N.t,
    bi: I18N.bi,
    trVisionMode: I18N.trVisionMode,
    trVisionParam: I18N.trVisionParam,
    trVisionHint: I18N.trVisionHint,
    trDeviceState: I18N.trDeviceState,
    trBackend: I18N.translateBackend,
    projectMeta() { return Object.assign({}, I18N.PROJECT_META); },
    courses() { return window.PVL_COURSES || {}; },
    course(id) {
      const base = (window.PVL_COURSES || {})[id];
      if (!base) return null;
      if (!I18N.isEn()) return base;
      const en = (window.PVL_COURSES_EN || {})[id];
      return en ? Object.assign({}, base, en, { demo: Object.assign({}, base.demo || {}, en.demo || {}) }) : base;
    },
    coursesLocalized() {
      if (!I18N.isEn()) return window.PVL_COURSES || {};
      const out = {};
      Object.keys(window.PVL_COURSES || {}).forEach(function (id) { out[id] = window.PVL.course(id); });
      return out;
    },
    openSourceLocalized() { return I18N.isEn() ? (window.PVL_OPEN_SOURCE_EN || []) : (window.PVL_OPEN_SOURCE || []); },
    courseMap() { return window.PVL_COURSE_MAP || {}; },
    lessonOrder() { return window.PVL_LESSON_ORDER || []; },
    isLessonComplete() { return false; },
    markLessonComplete() {},
  };
  window.PVL_PAGES = {};

  require(path.join(staticDir, "pages", filename));

  const out = [];
  const names = Object.keys(window.PVL_PAGES);
  for (const name of names) {
    const root = makeNode();
    try {
      const cleanup = await window.PVL_PAGES[name].render(root, { id: "c1", path: "/" });
      if (typeof cleanup === "function") cleanup();
      const html = root.innerHTML || "";
      const cjkMatches = html.match(/[\u4e00-\u9fff]+/g) || [];
      out.push({
        page: name,
        ok: true,
        length: html.length,
        hasVersion: html.includes("0.1.0-alpha.1"),
        hasGithubHref: html.includes('href="https://github.com/Sansi-34/phonevision-lab"'),
        hasTargetBlank: html.includes('target="_blank"'),
        hasIconSvg: html.includes("/icon.svg"),
        cjkCount: cjkMatches.length,
        cjkSample: cjkMatches.slice(0, 6),
      });
    } catch (err) {
      out.push({ page: name, ok: false, error: String(err && err.message) });
    }
  }
  console.log("BILINGUAL:" + JSON.stringify(out));
  const guard = REAL_SET_TIMEOUT(function () { process.exit(0); }, 20);
  if (guard && typeof guard.unref === "function") guard.unref();
}

const mode = process.argv[2];
if (mode === "parity") {
  runCourseParity();
} else if (mode === "render") {
  runPageRender(process.argv[3] || "en-US", process.argv[4]);
} else {
  console.error("Usage: node stub-bilingual.js parity | render <lang> <page.js>");
  process.exit(1);
}
