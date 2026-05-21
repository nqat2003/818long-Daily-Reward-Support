const SITE_ORIGIN = "http://mf.818long.com";

const state = {
  accounts: [],
  captchaResolve: null,
  captchaReject: null,
};

let activeClaimBlock = null;
let isClaimAllRunning = false;

const CANCELLED = { __cancelled: true };

const els = {
  addAccountForm: document.getElementById("addAccountForm"),
  newUsername: document.getElementById("newUsername"),
  newPassword: document.getElementById("newPassword"),
  accountsList: document.getElementById("accountsList"),
  resultsSection: document.getElementById("resultsSection"),
  resultsList: document.getElementById("resultsList"),
  captchaModal: document.getElementById("captchaModal"),
  captchaImage: document.getElementById("captchaImage"),
  captchaInput: document.getElementById("captchaInput"),
  captchaSubmit: document.getElementById("captchaSubmit"),
  captchaCancel: document.getElementById("captchaCancel"),
  btnShowBulk: document.getElementById("btnShowBulk"),
  bulkAddForm: document.getElementById("bulkAddForm"),
  bulkAccountsInput: document.getElementById("bulkAccountsInput"),
  bulkErrorBox: document.getElementById("bulkErrorBox"),
  btnBackToSingle: document.getElementById("btnBackToSingle"),
  bulkConfirmBox: document.getElementById("bulkConfirmBox"),
  bulkConfirmList: document.getElementById("bulkConfirmList"),
  btnBulkEdit: document.getElementById("btnBulkEdit"),
  btnBulkConfirm: document.getElementById("btnBulkConfirm"),
  btnClaimAll: document.getElementById("btnClaimAll"),
};

function applyTranslations() {
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key) el.textContent = t(key);
  });
  document.querySelectorAll("[data-i18n-html]").forEach((el) => {
    const key = el.getAttribute("data-i18n-html");
    if (key) el.innerHTML = t(key);
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (key) el.placeholder = t(key);
  });
  updateLangSwitcher();
}

function updateLangSwitcher() {
  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.lang === getCurrentLanguage());
  });
}

async function switchLanguage(lang) {
  await saveLanguage(lang);
  applyTranslations();
  renderAccounts();
}

function showAddMode(mode) {
  const isSingle = mode === "single";
  const isBulk = mode === "bulk";
  const isConfirm = mode === "confirm";

  els.addAccountForm.classList.toggle("hidden", !isSingle);
  els.btnShowBulk.parentElement.classList.toggle("hidden", !isSingle);
  els.bulkAddForm.classList.toggle("hidden", !isBulk);
  els.bulkConfirmBox.classList.toggle("hidden", !isConfirm);
}

function parseBulkInput(text) {
  const lines = text.split(/\r?\n/);
  const accounts = [];
  const errors = [];
  const seenUsernames = new Map(); // username -> first line number

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trim();
    if (!line) continue;

    const parts = line.split(",");
    if (parts.length !== 2 || !parts[0].trim() || !parts[1]) {
      errors.push(t("bulkErrorInvalidLine", { line: i + 1, rawLine }));
      continue;
    }

    const username = parts[0].trim();
    const password = parts[1];

    if (seenUsernames.has(username)) {
      errors.push(t("bulkErrorDuplicate", { username, line1: seenUsernames.get(username), line2: i + 1 }));
    } else {
      seenUsernames.set(username, i + 1);
    }

    accounts.push({ username, password, line: i + 1 });
  }

  if (accounts.length === 0 && errors.length === 0) {
    errors.push(t("bulkErrorEmpty"));
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  for (const account of accounts) {
    const exists = state.accounts.some((a) => a.username === account.username);
    if (exists) {
      errors.push(t("bulkErrorAlreadyExists", { username: account.username, line: account.line }));
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, accounts: accounts.map((a) => ({ username: a.username, password: a.password })) };
}

function renderBulkConfirm(accounts) {
  els.bulkConfirmList.textContent = "";
  for (const account of accounts) {
    const row = document.createElement("div");
    row.className = "confirm-row";
    row.innerHTML =
      '<span class="confirm-user"></span> — <span class="confirm-pass"></span>';
    row.querySelector(".confirm-user").textContent = account.username;
    row.querySelector(".confirm-pass").textContent = account.password;
    els.bulkConfirmList.appendChild(row);
  }
}

let lastBulkText = "";
let lastBulkAccounts = [];

function submitBulkAdd(event) {
  event.preventDefault();
  const text = els.bulkAccountsInput.value;
  lastBulkText = text;

  const result = parseBulkInput(text);
  if (!result.ok) {
    els.bulkErrorBox.classList.remove("hidden");
    els.bulkErrorBox.textContent = "";
    const ul = document.createElement("ul");
    for (const error of result.errors) {
      const li = document.createElement("li");
      li.textContent = error;
      ul.appendChild(li);
    }
    els.bulkErrorBox.appendChild(ul);
    return;
  }

  els.bulkErrorBox.classList.add("hidden");
  els.bulkErrorBox.textContent = "";
  lastBulkAccounts = result.accounts;
  renderBulkConfirm(lastBulkAccounts);
  showAddMode("confirm");
}

async function confirmBulkAdd() {
  els.btnBulkConfirm.disabled = true;
  const originalLength = state.accounts.length;
  try {
    for (const account of lastBulkAccounts) {
      state.accounts.push(account);
    }
    await saveAccounts();
    renderAccounts();
    showResults();
    addStep("\u2705", t("accountsSaved"), t("accountsAddedSuccess", { count: lastBulkAccounts.length }), "success");
    lastBulkAccounts = [];
    lastBulkText = "";
    els.bulkAccountsInput.value = "";
    showAddMode("single");
  } catch (error) {
    state.accounts.length = originalLength;
    showResults();
    addStep("\u274C", t("failedToSaveAccounts"), error.message, "error");
  } finally {
    els.btnBulkConfirm.disabled = false;
  }
}

function editBulkAdd() {
  els.bulkAccountsInput.value = lastBulkText;
  showAddMode("bulk");
}

function switchToBulk() {
  els.bulkAccountsInput.value = lastBulkText;
  els.bulkErrorBox.classList.add("hidden");
  els.bulkErrorBox.textContent = "";
  showAddMode("bulk");
}

function switchToSingle() {
  lastBulkText = "";
  lastBulkAccounts = [];
  els.bulkAccountsInput.value = "";
  els.bulkErrorBox.classList.add("hidden");
  els.bulkErrorBox.textContent = "";
  showAddMode("single");
}

function isClaimResetDue(claimedAt) {
  if (!claimedAt) return true;
  const claimed = new Date(claimedAt);
  if (isNaN(claimed.getTime())) return true;
  const now = new Date();
  const claimedDate = claimed.toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });
  const nowDate = now.toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });
  return nowDate > claimedDate;
}

function chromeCall(namespace, method, args) {
  return new Promise((resolve, reject) => {
    const parts = method.split(".");
    const methodName = parts.pop();
    let parent = chrome[namespace];
    for (const part of parts) {
      parent = parent[part];
    }
    parent[methodName](...args, (result) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve(result);
    });
  });
}

async function findSiteTab() {
  const tabs = await chromeCall("tabs", "query", [{ url: `${SITE_ORIGIN}/*` }]);
  return tabs[0] || null;
}

async function getCaptchaInTab(tabId) {
  const [result] = await chromeCall("scripting", "executeScript", [{
    target: { tabId },
    world: "MAIN",
    func: async function fetchCaptchaImage() {
      try {
        var response = await fetch("http://mfapi.818long.com/webapi/login/getCaptcha", {
          method: "GET",
          credentials: "include",
          headers: {
            Accept: "image/webp,image/apng,image/*,*/*;q=0.8",
            token: "undefined",
            userId: "undefined",
          },
        });

        if (!response.ok) {
          return { ok: false, error: "getCaptcha HTTP " + response.status };
        }

        var blob = await response.blob();
        return new Promise(function (resolve) {
          var reader = new FileReader();
          reader.onloadend = function () {
            resolve({ ok: true, dataUrl: reader.result });
          };
          reader.readAsDataURL(blob);
        });
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },
  }]);

  return result && result.result;
}

async function doLoginInTab(tabId, username, password, code) {
  const [result] = await chromeCall("scripting", "executeScript", [{
    target: { tabId },
    world: "MAIN",
    args: [{ username, password, code }],
    func: async function loginOnWebsite(args) {
      try {
        var response = await fetch("http://mfapi.818long.com/webapi/login/doLogin", {
          method: "POST",
          credentials: "include",
          headers: {
            Accept: "application/json, text/plain, */*",
            "Content-Type": "application/json",
            token: "undefined",
            userId: "undefined",
          },
          body: JSON.stringify({
            username: args.username,
            password: args.password,
            code: args.code,
            type: 1,
            source: "web",
          }),
        });

        var text = await response.text();
        var json;
        try {
          json = text ? JSON.parse(text) : {};
        } catch (e) {
          return { ok: false, error: "Invalid JSON: " + text.slice(0, 160) };
        }

        if (!response.ok) {
          return { ok: false, error: "HTTP " + response.status + ": " + (json.message || "Unknown") };
        }

        if (Number(json.state) !== 200) {
          return { ok: false, error: (json.message || "Login failed") + " (state=" + (json.state || "unknown") + ")" };
        }

        var data = json.data || {};
        return {
          ok: true,
          userId: data.userId ? String(data.userId) : "",
          token: data.token || "",
          username: data.username || args.username,
        };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },
  }]);

  return result && result.result;
}

async function claimWithCredentialsInTab(tabId, token, userId) {
  const [result] = await chromeCall("scripting", "executeScript", [{
    target: { tabId },
    world: "MAIN",
    args: [{ token, userId }],
    func: async function claimWithLogin(args) {
      var apiOrigin = "http://mfapi.818long.com";

      function makePayload(extra) {
        return Object.assign({}, extra, {
          userId: args.userId,
          platForm: "web",
        });
      }

      async function fetchJson(endpoint, body) {
        var response = await fetch(apiOrigin + endpoint, {
          method: "POST",
          credentials: "include",
          headers: {
            Accept: "application/json, text/plain, */*",
            "Content-Type": "application/json",
            token: args.token,
            userId: args.userId,
          },
          body: JSON.stringify(body),
        });

        var text = await response.text();
        var json;
        try {
          json = text ? JSON.parse(text) : {};
        } catch (e) {
          return {
            ok: false,
            endpoint: endpoint,
            httpStatus: response.status,
            error: "Invalid JSON: " + text.slice(0, 180),
          };
        }

        return {
          ok: response.ok,
          endpoint: endpoint,
          httpStatus: response.status,
          response: json,
        };
      }

      function apiSucceeded(call) {
        return call && call.ok && call.response && Number(call.response.state) === 200;
      }

      function findRewardForDate(signInList, dateNo) {
        var rewards = signInList && signInList.data && Array.isArray(signInList.data.signInDateList)
          ? signInList.data.signInDateList
          : [];
        return rewards.find(function (reward) { return Number(reward.dateNo) === Number(dateNo); }) || null;
      }

      try {
        var signInList = await fetchJson("/webapi/signIn/getSignInList", makePayload({ activityName: "signin" }));
        if (!apiSucceeded(signInList)) {
          return { ok: false, failedStep: "getSignInList", call: signInList };
        }

        var signInData = signInList.response;
        var rawSignDay = signInData && signInData.data ? signInData.data.signDay : undefined;
        var signDay = (rawSignDay !== undefined && rawSignDay !== null) ? Number(rawSignDay) : -1;
        var dateNo = signDay >= 0 ? signDay + 1 : 0;
        if (dateNo <= 0) {
          return { ok: false, failedStep: "getSignInList", call: signInList, error: "Could not determine sign-in day" };
        }

        var reward = findRewardForDate(signInData, dateNo);

        var doSignin = await fetchJson("/webapi/signIn/doSignin", makePayload({ dateNo: dateNo, signInType: 2 }));
        if (!apiSucceeded(doSignin)) {
          return { ok: false, failedStep: "doSignin", dateNo: dateNo, call: doSignin };
        }

        var taskPrize = await fetchJson("/webapi/task/getTaskPrize", makePayload({ taskId: 1 }));
        if (!apiSucceeded(taskPrize)) {
          return { ok: false, failedStep: "getTaskPrize", dateNo: dateNo, call: taskPrize };
        }

        return {
          ok: true,
          dateNo: dateNo,
          reward: reward,
          steps: [
            { name: "getSignInList", response: signInList.response },
            { name: "doSignin", response: doSignin.response },
            { name: "getTaskPrize", response: taskPrize.response },
          ],
        };
      } catch (e) {
        return { ok: false, failedStep: "exception", error: e.message };
      }
    },
  }]);

  return result && result.result;
}

function addStep(icon, title, detail, type) {
  const step = document.createElement("div");
  step.className = "step";
  step.innerHTML =
    '<span class="step-icon ' + type + '">' + icon + '</span>' +
    '<div class="step-body">' +
      '<div class="step-title">' + title + '</div>' +
      (detail ? '<div class="step-detail' + (type === "error" ? " error-detail" : "") + '">' + detail + '</div>' : "") +
    '</div>';
  if (activeClaimBlock) {
    activeClaimBlock.appendChild(step);
  } else {
    els.resultsList.prepend(step);
  }
  return step;
}

function clearResults() {
  els.resultsList.textContent = "";
  els.resultsSection.hidden = false;
}

function showResults() {
  els.resultsSection.hidden = false;
}

function createClaimBlock(username) {
  showResults();
  const block = document.createElement("div");
  block.className = "claim-block";

  const header = document.createElement("div");
  header.className = "claim-header";
  header.textContent = t("claiming", { username });
  block.appendChild(header);

  els.resultsList.prepend(block);
  activeClaimBlock = block;
}

function clearActiveClaimBlock() {
  activeClaimBlock = null;
}

async function loadAccounts() {
  const result = await chromeCall("storage", "local.get", [["accounts"]]);
  state.accounts = Array.isArray(result.accounts) ? result.accounts : [];
}

async function saveAccounts() {
  await chromeCall("storage", "local.set", [{ accounts: state.accounts }]);
}

function renderAccounts() {
  els.accountsList.textContent = "";

  if (state.accounts.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-hint";
    empty.textContent = t("noSavedAccounts");
    empty.style.cssText = "color:#5d6978;font-size:12px;margin:0;text-align:center;padding:8px 0;";
    els.accountsList.appendChild(empty);
    return;
  }

  state.accounts.forEach((account, index) => {
    const item = document.createElement("div");
    item.className = "account-item";

    const name = document.createElement("span");
    name.className = "account-name";
    name.textContent = account.username;

    const isDone = account.claimedAt && !isClaimResetDue(account.claimedAt);
    if (isDone) {
      const tick = document.createElement("span");
      tick.className = "account-done";
      tick.textContent = "\u2705";
      tick.title = t("claimedToday");
      name.appendChild(tick);
    }

    const actions = document.createElement("div");
    actions.className = "account-actions";

    if (!isDone) {
      const claimBtn = document.createElement("button");
      claimBtn.type = "button";
      claimBtn.className = "btn-claim";
      claimBtn.textContent = t("claim");
      claimBtn.addEventListener("click", () => claimAccount(index, claimBtn));
      actions.appendChild(claimBtn);
    }

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn-delete";
    deleteBtn.textContent = "\u{1F5D1}";
    deleteBtn.title = t("deleteAccount");
    deleteBtn.addEventListener("click", () => deleteAccount(index));
    actions.appendChild(deleteBtn);

    item.append(name, actions);
    els.accountsList.appendChild(item);
  });
}

async function addAccount(event) {
  event.preventDefault();
  const username = els.newUsername.value.trim();
  const password = els.newPassword.value;

  if (!username || !password) {
    return;
  }

  const exists = state.accounts.some((a) => a.username === username);
  if (exists) {
    showResults();
    addStep("\u274C", t("accountAlreadyExists"), t("addedSuccessfully", { username }), "error");
    return;
  }

  try {
    state.accounts.push({ username, password });
    await saveAccounts();
    els.newUsername.value = "";
    els.newPassword.value = "";
    renderAccounts();
    showResults();
    addStep("\u2705", t("accountSaved"), t("addedSuccessfully", { username }), "success");
  } catch (error) {
    state.accounts.pop();
    showResults();
    addStep("\u274C", t("failedToSave"), error.message, "error");
  }
}

async function deleteAccount(index) {
  const account = state.accounts[index];
  state.accounts.splice(index, 1);
  await saveAccounts();
  renderAccounts();
  showResults();
  addStep("\u{1F5D1}", t("accountRemoved"), t("wasDeleted", { username: account ? account.username : "" }), "success");
}

function showCaptchaModal(captchaDataUrl) {
  els.captchaImage.src = captchaDataUrl;
  els.captchaInput.value = "";
  els.captchaModal.classList.remove("hidden");
  els.captchaInput.focus();
}

function hideCaptchaModal() {
  els.captchaModal.classList.add("hidden");
  els.captchaImage.src = "";
  els.captchaInput.value = "";
}

function waitForCaptchaInput() {
  return new Promise((resolve, reject) => {
    state.captchaResolve = resolve;
    state.captchaReject = reject;
  });
}

function extractRewardName(reward) {
  if (!reward || !reward.prizeName) {
    return null;
  }
  return reward.prizeName.trim();
}

function friendlyErrorMessage(failedStep, claimResult) {
  var call = claimResult && claimResult.call;
  var stateVal = call && call.response && call.response.state;
  var message = claimResult.error || "";

  if (Number(stateVal) === 100024) {
    if (failedStep === "doSignin") return t("dailySignInAlreadyClaimed");
    if (failedStep === "getTaskPrize") return t("dailyTaskAlreadyClaimed");
    return t("rewardAlreadyClaimed");
  }

  if (Number(stateVal) === 100002) return t("captchaExpiredPleaseRetry");

  if (message) return message;

  return t("failedAt", { step: failedStep || "unknown step" });
}

function friendlyLoginError(error) {
  if (!error) return t("loginFailedUnknown");
  if (error.includes("state=500") || error.includes("\u8D26\u53F7\u4E0D\u5B58\u5728") || error.includes("\u5BC6\u7801\u9519\u8BEF")) {
    return t("usernameOrPasswordIncorrect");
  }
  if (error.includes("state=100002") || error.includes("\u9A8C\u8BC1\u7801")) {
    return t("captchaExpiredOrIncorrect");
  }
  return error;
}

async function doLoginWithCaptchaRetry(tabId, account) {
  while (true) {
    addStep("\u23F3", t("fetchingCaptcha"), null, "pending");

    const captchaResult = await getCaptchaInTab(tabId);
    if (!captchaResult || !captchaResult.ok) {
      addStep("\u274C", t("captchaFailed"), captchaResult ? captchaResult.error : t("noResultFromCaptcha"), "error");
      return null;
    }

    showCaptchaModal(captchaResult.dataUrl);
    let code;
    try {
      code = await waitForCaptchaInput();
    } catch (e) {
      addStep("\u274C", t("cancelled"), t("youCancelledCaptcha"), "error");
      return CANCELLED;
    }

    if (!code) {
      addStep("\u274C", t("cancelled"), t("youCancelledCaptcha"), "error");
      return CANCELLED;
    }

    addStep("\u23F3", t("loggingInAs", { username: account.username }), null, "pending");

    const loginResult = await doLoginInTab(tabId, account.username, account.password, code);
    if (!loginResult) {
      addStep("\u274C", t("loginFailed"), t("noResultFromLogin"), "error");
      return null;
    }

    if (loginResult.ok) {
      if (!loginResult.userId || !loginResult.token) {
        addStep("\u274C", t("loginFailed"), t("tokenOrUserIdMissing"), "error");
        return null;
      }
      return loginResult;
    }

    if (loginResult.error &&
        (loginResult.error.includes("state=100002") || loginResult.error.includes("\u9A8C\u8BC1\u7801"))) {
      addStep("\u26A0\uFE0F", t("captchaExpiredOrIncorrect"), null, "error");
      continue;
    }

    addStep("\u274C", t("loginFailed"), friendlyLoginError(loginResult.error), "error");
    return null;
  }
}

async function performClaimSteps(tabId, loginResult, account) {
  addStep("\u2705", t("loggedInAs", { username: loginResult.username }), t("userId", { userId: loginResult.userId }), "success");
  addStep("\u23F3", t("claimingDailyReward"), null, "pending");

  const claimResult = await claimWithCredentialsInTab(tabId, loginResult.token, loginResult.userId);
  if (!claimResult) {
    addStep("\u274C", t("claimFailed"), t("noResultFromClaim"), "error");
    return false;
  }
  if (!claimResult.ok) {
    const step = claimResult.failedStep || "Unknown";
    const call = claimResult && claimResult.call;
    const stateVal = call && call.response && call.response.state;
    const msg = friendlyErrorMessage(step, claimResult);
    const isAlreadyClaimed = Number(stateVal) === 100024;
    addStep(isAlreadyClaimed ? "\u26A0\uFE0F" : "\u274C", isAlreadyClaimed ? t("alreadyClaimed") : t("claimFailed"), msg, isAlreadyClaimed ? "success" : "error");
    if (isAlreadyClaimed) {
      account.claimedAt = new Date().toISOString();
      await saveAccounts();
      return true;
    }
    return false;
  }

  const rewardName = extractRewardName(claimResult.reward);
  addStep(
    "\u2705",
    t("dailySignInRewardClaimed"),
    rewardName
      ? t("dayReward", { day: claimResult.dateNo, reward: rewardName })
      : t("day", { day: claimResult.dateNo }),
    "success"
  );

  addStep("\u2705", t("dailyTaskPrizeClaimed"), null, "success");

  account.claimedAt = new Date().toISOString();
  await saveAccounts();
  return true;
}

async function claimAccount(index, buttonEl) {
  const account = state.accounts[index];
  if (!account) {
    return;
  }

  const originalText = buttonEl.textContent;
  buttonEl.disabled = true;
  buttonEl.textContent = t("working");

  createClaimBlock(account.username);

  try {
    addStep("\u23F3", t("findingWebsiteTab"), null, "pending");

    let tab = await findSiteTab();
    if (!tab) {
      addStep("\u23F3", t("openingWebsite"), null, "pending");
      const newTab = await chromeCall("tabs", "create", [{ url: SITE_ORIGIN + "/" }]);
      await new Promise((resolve) => setTimeout(resolve, 1500));
      tab = await findSiteTab();
      if (!tab) {
        addStep("\u274C", t("websiteNotFound"), t("couldNotOpenWebsite"), "error");
        return;
      }
    }

    addStep("\u2705", t("websiteTabReady"), null, "success");

    const loginResult = await doLoginWithCaptchaRetry(tab.id, account);
    if (!loginResult || loginResult === CANCELLED) {
      return;
    }

    await performClaimSteps(tab.id, loginResult, account);

  } catch (error) {
    addStep("\u274C", t("error"), error.message, "error");
  } finally {
    clearActiveClaimBlock();
    buttonEl.disabled = false;
    buttonEl.textContent = originalText;
  }
}

async function claimAllAccounts() {
  if (isClaimAllRunning) return;
  isClaimAllRunning = true;

  if (els.btnClaimAll) {
    els.btnClaimAll.disabled = true;
    els.btnClaimAll.textContent = t("working");
  }

  document.querySelectorAll(".btn-claim").forEach((btn) => { btn.disabled = true; });

  clearResults();

  try {
    addStep("\u23F3", t("findingWebsiteTab"), null, "pending");

    let tab = await findSiteTab();
    if (!tab) {
      addStep("\u23F3", t("openingWebsite"), null, "pending");
      const newTab = await chromeCall("tabs", "create", [{ url: SITE_ORIGIN + "/" }]);
      await new Promise((resolve) => setTimeout(resolve, 1500));
      tab = await findSiteTab();
      if (!tab) {
        addStep("\u274C", t("websiteNotFound"), t("couldNotOpenWebsite"), "error");
        return;
      }
    }

    addStep("\u2705", t("websiteTabReady"), null, "success");

    const unclaimedAccounts = state.accounts.filter((a) => !a.claimedAt || isClaimResetDue(a.claimedAt));

    if (unclaimedAccounts.length === 0) {
      addStep("\u2705", t("allAccountsClaimed"), null, "success");
      return;
    }

    for (const account of unclaimedAccounts) {
      createClaimBlock(account.username);

      const loginResult = await doLoginWithCaptchaRetry(tab.id, account);
      if (loginResult === CANCELLED) {
        clearActiveClaimBlock();
        break;
      }
      if (!loginResult) {
        clearActiveClaimBlock();
        continue;
      }

      await performClaimSteps(tab.id, loginResult, account);
      clearActiveClaimBlock();
    }

    addStep("\u2705", t("claimAllComplete"), null, "success");

  } catch (error) {
    addStep("\u274C", t("error"), error.message, "error");
  } finally {
    isClaimAllRunning = false;
    if (els.btnClaimAll) {
      els.btnClaimAll.disabled = false;
      els.btnClaimAll.textContent = t("claimAll");
    }
    renderAccounts();
  }
}

function onCaptchaSubmit() {
  const code = els.captchaInput.value.trim();
  if (!code) {
    return;
  }
  hideCaptchaModal();
  if (state.captchaResolve) {
    state.captchaResolve(code);
    state.captchaResolve = null;
    state.captchaReject = null;
  }
}

function onCaptchaCancel() {
  hideCaptchaModal();
  if (state.captchaReject) {
    state.captchaReject(new Error("Captcha cancelled by user"));
    state.captchaResolve = null;
    state.captchaReject = null;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  els.addAccountForm.addEventListener("submit", addAccount);
  els.btnShowBulk.addEventListener("click", switchToBulk);
  els.bulkAddForm.addEventListener("submit", submitBulkAdd);
  els.btnBackToSingle.addEventListener("click", switchToSingle);
  els.btnBulkEdit.addEventListener("click", editBulkAdd);
  els.btnBulkConfirm.addEventListener("click", confirmBulkAdd);
  els.btnClaimAll.addEventListener("click", claimAllAccounts);
  els.captchaSubmit.addEventListener("click", onCaptchaSubmit);
  els.captchaCancel.addEventListener("click", onCaptchaCancel);
  els.captchaInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      onCaptchaSubmit();
    }
    if (event.key === "Escape") {
      onCaptchaCancel();
    }
  });

  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchLanguage(btn.dataset.lang));
  });

  loadLanguage().then(() => {
    applyTranslations();
    loadAccounts().then(renderAccounts).catch((error) => {
      showResults();
      addStep("\u274C", t("failedToLoadAccounts"), error.message, "error");
    });
  });
});
