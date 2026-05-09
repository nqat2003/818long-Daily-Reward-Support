const SITE_ORIGIN = "http://mf.818long.com";

const state = {
  accounts: [],
  captchaResolve: null,
  captchaReject: null,
};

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
};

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
        var signDay = Number((signInData && signInData.data && signInData.data.signDay) || -1);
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
  els.resultsList.appendChild(step);
  return step;
}

function clearResults() {
  els.resultsList.textContent = "";
  els.resultsSection.hidden = false;
}

function showResults() {
  els.resultsSection.hidden = false;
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
    empty.textContent = "No saved accounts yet.";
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
      tick.title = "Claimed today";
      name.appendChild(tick);
    }

    const actions = document.createElement("div");
    actions.className = "account-actions";

    if (!isDone) {
      const claimBtn = document.createElement("button");
      claimBtn.type = "button";
      claimBtn.className = "btn-claim";
      claimBtn.textContent = "Claim";
      claimBtn.addEventListener("click", () => claimAccount(index, claimBtn));
      actions.appendChild(claimBtn);
    }

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn-delete";
    deleteBtn.textContent = "\u{1F5D1}";
    deleteBtn.title = "Delete account";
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
    clearResults();
    addStep("\u274C", "Account already exists", 'Username "' + username + '" is already saved.', "error");
    return;
  }

  try {
    state.accounts.push({ username, password });
    await saveAccounts();
    els.newUsername.value = "";
    els.newPassword.value = "";
    renderAccounts();
    clearResults();
    addStep("\u2705", "Account saved", '"' + username + '" added successfully.', "success");
  } catch (error) {
    state.accounts.pop();
    clearResults();
    addStep("\u274C", "Failed to save", error.message, "error");
  }
}

async function deleteAccount(index) {
  const account = state.accounts[index];
  state.accounts.splice(index, 1);
  await saveAccounts();
  renderAccounts();
  clearResults();
  addStep("\u{1F5D1}", "Account removed", '"' + (account ? account.username : "") + '" was deleted.', "success");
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
  var state = call && call.response && call.response.state;
  var message = claimResult.error || "";

  if (Number(state) === 100024) {
    if (failedStep === "doSignin") return "Daily sign-in reward already claimed today.";
    if (failedStep === "getTaskPrize") return "Daily task prize already claimed today.";
    return "Reward already claimed.";
  }

  if (Number(state) === 100002) return "Captcha expired, please try again.";

  if (message) return message;

  return "Failed at " + (failedStep || "unknown step") + ".";
}

function friendlyLoginError(error) {
  if (!error) return "Login failed for an unknown reason.";
  if (error.includes("state=500") || error.includes("\u8D26\u53F7\u4E0D\u5B58\u5728") || error.includes("\u5BC6\u7801\u9519\u8BEF")) {
    return "Username or password is incorrect.";
  }
  if (error.includes("state=100002") || error.includes("\u9A8C\u8BC1\u7801")) {
    return "Captcha expired or incorrect, please try again.";
  }
  return error;
}

async function claimAccount(index, buttonEl) {
  const account = state.accounts[index];
  if (!account) {
    return;
  }

  const originalText = buttonEl.textContent;
  buttonEl.disabled = true;
  buttonEl.textContent = "Working\u2026";

  clearResults();

  try {
    addStep("\u23F3", "Finding website tab\u2026", null, "pending");

    let tab = await findSiteTab();
    if (!tab) {
      addStep("\u23F3", "Opening mf.818long.com\u2026", null, "pending");
      const newTab = await chromeCall("tabs", "create", [{ url: SITE_ORIGIN + "/" }]);
      await new Promise((resolve) => setTimeout(resolve, 1500));
      tab = await findSiteTab();
      if (!tab) {
        addStep("\u274C", "Website not found", "Could not open http://mf.818long.com/", "error");
        return;
      }
    }

    addStep("\u2705", "Website tab ready", null, "success");
    addStep("\u23F3", "Fetching captcha\u2026", null, "pending");

    const captchaResult = await getCaptchaInTab(tab.id);
    if (!captchaResult || !captchaResult.ok) {
      addStep("\u274C", "Captcha failed", captchaResult ? captchaResult.error : "No result from getCaptcha", "error");
      return;
    }

    showCaptchaModal(captchaResult.dataUrl);
    const code = await waitForCaptchaInput();
    if (!code) {
      addStep("\u274C", "Cancelled", "You cancelled the captcha input.", "error");
      return;
    }

    addStep("\u23F3", "Logging in as " + account.username + "\u2026", null, "pending");

    const loginResult = await doLoginInTab(tab.id, account.username, account.password, code);
    if (!loginResult) {
      addStep("\u274C", "Login failed", "No result returned from login.", "error");
      return;
    }
    if (!loginResult.ok) {
      addStep("\u274C", "Login failed", friendlyLoginError(loginResult.error), "error");
      return;
    }
    if (!loginResult.userId || !loginResult.token) {
      addStep("\u274C", "Login failed", "Token or userId missing from response.", "error");
      return;
    }

    addStep("\u2705", "Logged in as " + loginResult.username, "User ID: " + loginResult.userId, "success");

    addStep("\u23F3", "Claiming daily sign-in reward\u2026", null, "pending");

    const claimResult = await claimWithCredentialsInTab(tab.id, loginResult.token, loginResult.userId);
    if (!claimResult) {
      addStep("\u274C", "Claim failed", "No result returned from claim sequence.", "error");
      return;
    }
    if (!claimResult.ok) {
      const step = claimResult.failedStep || "Unknown";
      const call = claimResult && claimResult.call;
      const state = call && call.response && call.response.state;
      const msg = friendlyErrorMessage(step, claimResult);
      const isAlreadyClaimed = Number(state) === 100024;
      addStep(isAlreadyClaimed ? "\u26A0\uFE0F" : "\u274C", isAlreadyClaimed ? "Already claimed" : "Claim failed", msg, isAlreadyClaimed ? "success" : "error");
      return;
    }

    const rewardName = extractRewardName(claimResult.reward);
    addStep(
      "\u2705",
      "Daily sign-in reward claimed",
      rewardName
        ? "Day " + claimResult.dateNo + ": " + rewardName
        : "Day " + claimResult.dateNo,
      "success"
    );

    addStep("\u2705", "Daily task prize claimed", null, "success");

    account.claimedAt = new Date().toISOString();
    await saveAccounts();
    renderAccounts();

  } catch (error) {
    addStep("\u274C", "Error", error.message, "error");
  } finally {
    buttonEl.disabled = false;
    buttonEl.textContent = originalText;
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

  loadAccounts().then(renderAccounts).catch((error) => {
    clearResults();
    addStep("\u274C", "Failed to load accounts", error.message, "error");
  });
});