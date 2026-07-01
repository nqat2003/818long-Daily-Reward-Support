(function attachApiClient(root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
    return;
  }

  root.MfApiClient = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function createApiClient() {
  const API_ORIGIN = "http://mfapi.818long.com";

  const SITE_ORIGIN = "http://mf.818long.com";

  function makePayload(userId, extra) {
    return Object.assign({}, extra, {
      userId: String(userId),
      platForm: "web",
    });
  }

  function isSuccessful(response) {
    return response && Number(response.state) === 200;
  }

  function assertSuccess(stepName, response) {
    if (isSuccessful(response)) {
      return;
    }

    const message = response && response.message ? response.message : "Unknown API error";
    throw new Error(`${stepName} failed: ${message}`);
  }

  function findRewardForDate(signInList, dateNo) {
    const rewards = signInList && signInList.data && Array.isArray(signInList.data.signInDateList)
      ? signInList.data.signInDateList
      : [];
    return rewards.find((reward) => Number(reward.dateNo) === Number(dateNo)) || null;
  }

  function resolveSigninDateNo(signInData) {
    const data = signInData && signInData.data ? signInData.data : {};
    const signDay = Number(data.signDay);

    if (Number.isFinite(signDay) && signDay >= 0) {
      return signDay + 1;
    }

    return 0;
  }

  function resolveMonthFromSignInData(signInData) {
    const data = signInData && signInData.data ? signInData.data : {};
    if (data.curYear && data.todayDate) {
      const monthMatch = String(data.todayDate).match(/^(\d{2})\./);
      if (monthMatch) {
        return String(data.curYear) + monthMatch[1];
      }
    }
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    return `${year}${month}`;
  }

  function resolveDiceActivityName() {
    return "20260617_dice_activity";
  }

  function isFullPrizeEligible(signInData) {
    const data = signInData && signInData.data ? signInData.data : {};
    const signDay = Number(data.signDay);
    const totalDay = Number(data.totalDay);
    const fullPrizeStatus = Number(data.fullPrizeStatus);
    return Number.isFinite(signDay) && Number.isFinite(totalDay) && signDay >= totalDay && fullPrizeStatus === 0;
  }

  async function claimDicePeakReward({ userId, diceActivityName, fetchJson, steps }) {
    const peakReward = await fetchJson(
      "/webapi/DiceAct/getPeakReward",
      makePayload(userId, { activityName: diceActivityName, rewardItemId: 99 })
    );
    let dicePeakRewardClaimed = false;
    let dicePeakRewardAlreadyClaimed = false;
    if (isSuccessful(peakReward)) {
      steps.push({ name: "diceGetPeakReward", ok: true, response: peakReward });
      dicePeakRewardClaimed = true;
    } else {
      const s = Number(peakReward && peakReward.state);
      if (s === 400004 || s === 100024 || s === 100005 || s === 500) {
        steps.push({ name: "diceGetPeakReward", ok: true, alreadyClaimed: true, response: peakReward });
        dicePeakRewardAlreadyClaimed = true;
      } else {
        steps.push({ name: "diceGetPeakReward", ok: false, response: peakReward });
      }
    }
    return { dicePeakRewardClaimed, dicePeakRewardAlreadyClaimed };
  }

  function decodeBase64Url(value) {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), "=");

    if (typeof Buffer !== "undefined") {
      return Buffer.from(padded, "base64").toString("utf8");
    }

    return decodeURIComponent(
      Array.from(atob(padded), (char) => `%${char.charCodeAt(0).toString(16).padStart(2, "0")}`).join("")
    );
  }

  function extractUserIdFromToken(token) {
    if (!token || typeof token !== "string") {
      return "";
    }

    const parts = token.split(".");
    if (parts.length < 2) {
      return "";
    }

    try {
      const payload = JSON.parse(decodeBase64Url(parts[1]));
      return payload && payload.userId ? String(payload.userId) : "";
    } catch (error) {
      return "";
    }
  }

  function extractUserIdFromUserInfoJson(userInfoJson) {
    if (!userInfoJson || typeof userInfoJson !== "string") {
      return "";
    }

    try {
      const userInfo = JSON.parse(userInfoJson);
      return userInfo && userInfo.userId ? String(userInfo.userId) : "";
    } catch (error) {
      return "";
    }
  }

  function normalizeCookieValue(value) {
    const token = String(value || "").trim();

    try {
      return decodeURIComponent(token);
    } catch (error) {
      return token;
    }
  }

  function createCredentialsFromSources({ cookies, localStorageItems }) {
    const sourceCookies = cookies || {};
    const sourceLocalStorage = localStorageItems || {};
    const userId = extractUserIdFromUserInfoJson(sourceLocalStorage.userInfo);

    return {
      sessionId: sourceCookies.JSESSIONID ? sourceCookies.JSESSIONID.value : "",
      token: sourceCookies.cwsl_token ? normalizeCookieValue(sourceCookies.cwsl_token.value) : "",
      userId,
      rawCookies: sourceCookies,
    };
  }

  function normalizeCookieDomain(domain) {
    return String(domain || "").replace(/^\./, "");
  }

  function selectBestCookie(cookies, preferredHosts) {
    const availableCookies = Array.isArray(cookies) ? cookies.filter((cookie) => cookie && cookie.value) : [];
    if (availableCookies.length === 0) {
      return null;
    }

    for (const host of preferredHosts) {
      const exact = availableCookies.find((cookie) => normalizeCookieDomain(cookie.domain) === host);
      if (exact) {
        return exact;
      }
    }

    return availableCookies[0];
  }

  async function runClaimSequence({ userId, fetchJson }) {
    if (!userId) {
      throw new Error("Missing userId");
    }
    if (typeof fetchJson !== "function") {
      throw new Error("Missing fetchJson function");
    }

    const steps = [];

    const signInList = await fetchJson(
      "/webapi/signIn/getSignInList",
      makePayload(userId, { activityName: "signin" })
    );
    assertSuccess("getSignInList", signInList);

    const dateNo = resolveSigninDateNo(signInList);
    if (!Number.isFinite(Number(dateNo)) || Number(dateNo) <= 0) {
      throw new Error("getSignInList did not return a valid signDay");
    }

    steps.push({
      name: "getSignInList",
      ok: true,
      response: signInList,
      reward: findRewardForDate(signInList, dateNo),
    });

    const data = signInList.data || {};
    const signDay = Number(data.signDay);
    let totalDay = Number(data.totalDay);
    let fullPrizeStatus = Number(data.fullPrizeStatus);
    // Derive totalDay from signInDateList length if the field is missing
    if (!Number.isFinite(totalDay) || totalDay <= 0) {
      const list = Array.isArray(data.signInDateList) ? data.signInDateList : [];
      totalDay = list.length;
    }
    // If fullPrizeStatus is missing, default to 0 (unclaimed) so we always try
    if (!Number.isFinite(fullPrizeStatus)) {
      fullPrizeStatus = 0;
    }

    // All days already signed — skip daily claims and go straight to full prize
    if (signDay >= totalDay || dateNo > totalDay) {
      const fullPrize = await fetchJson(
        "/webapi/signIn/getfullPrize",
        makePayload(userId, { month: resolveMonthFromSignInData(signInList) })
      );
      const fullPrizeClaimed = isSuccessful(fullPrize);
      if (fullPrizeClaimed) {
        steps.push({ name: "getfullPrize", ok: true, response: fullPrize });
      }

      const diceActivityName = resolveDiceActivityName();
      let diceDailyTask1Claimed = false;
      let diceDailyTask2Claimed = false;
      let diceDailyTask1TaskNotCompleted = false;
      let diceDailyTask2TaskNotCompleted = false;
      let diceGameRolls = 0;
      const diceGameResults = [];

      const diceDailyTask1 = await fetchJson(
        "/webapi/DiceAct/getDailyTask",
        makePayload(userId, { activityName: diceActivityName, taskId: 1 })
      );
      if (isSuccessful(diceDailyTask1)) {
        steps.push({ name: "diceGetDailyTask1", ok: true, response: diceDailyTask1 });
        diceDailyTask1Claimed = true;
      } else {
        const s = Number(diceDailyTask1 && diceDailyTask1.state);
        if (s === 400005) {
          steps.push({ name: "diceGetDailyTask1", ok: true, taskNotCompleted: true, response: diceDailyTask1 });
          diceDailyTask1Claimed = true;
          diceDailyTask1TaskNotCompleted = true;
        } else if (s === 100024 || s === 100005 || s === 400004 || s === 500) {
          steps.push({ name: "diceGetDailyTask1", ok: true, alreadyClaimed: true, response: diceDailyTask1 });
          diceDailyTask1Claimed = true;
        } else {
          steps.push({ name: "diceGetDailyTask1", ok: false, response: diceDailyTask1 });
        }
      }

      const diceDailyTask2 = await fetchJson(
        "/webapi/DiceAct/getDailyTask",
        makePayload(userId, { activityName: diceActivityName, taskId: 2 })
      );
      if (isSuccessful(diceDailyTask2)) {
        steps.push({ name: "diceGetDailyTask2", ok: true, response: diceDailyTask2 });
        diceDailyTask2Claimed = true;
      } else {
        const s = Number(diceDailyTask2 && diceDailyTask2.state);
        if (s === 400005) {
          steps.push({ name: "diceGetDailyTask2", ok: true, taskNotCompleted: true, response: diceDailyTask2 });
          diceDailyTask2Claimed = true;
          diceDailyTask2TaskNotCompleted = true;
        } else if (s === 100024 || s === 100005 || s === 400004 || s === 500) {
          steps.push({ name: "diceGetDailyTask2", ok: true, alreadyClaimed: true, response: diceDailyTask2 });
          diceDailyTask2Claimed = true;
        } else {
          steps.push({ name: "diceGetDailyTask2", ok: false, response: diceDailyTask2 });
        }
      }

      const activityInfo = await fetchJson(
        "/webapi/DiceAct/getActivityInfo",
        makePayload(userId, { activityName: diceActivityName })
      );
      if (isSuccessful(activityInfo) && activityInfo.data && typeof activityInfo.data.diceCount === "number") {
        const diceCount = activityInfo.data.diceCount;
        steps.push({ name: "diceGetActivityInfo", ok: true, response: activityInfo });
        for (let i = 0; i < diceCount; i++) {
          const roll = await fetchJson(
            "/webapi/DiceAct/startGame",
            makePayload(userId, { activityName: diceActivityName })
          );
          if (isSuccessful(roll)) {
            diceGameRolls++;
            diceGameResults.push(roll);
            steps.push({ name: "diceStartGame", ok: true, response: roll });
          } else {
            const rollState = Number(roll && roll.state);
            if (rollState === 400002 || rollState === 100024 || rollState === 100005 || rollState === 500) {
              steps.push({ name: "diceStartGame", ok: true, alreadyClaimed: true, response: roll });
              break;
            }
            steps.push({ name: "diceStartGame", ok: false, response: roll });
            break;
          }
        }
      } else {
        steps.push({ name: "diceGetActivityInfo", ok: false, response: activityInfo });
      }

      const peakRewardResult = await claimDicePeakReward({
        userId,
        diceActivityName,
        fetchJson,
        steps,
      });

      return {
        dateNo: Number(dateNo),
        steps,
        taskPrizeAlreadyClaimed: true,
        fullPrizeClaimed,
        diceDailyTask1Claimed,
        diceDailyTask1TaskNotCompleted,
        diceDailyTask2Claimed,
        diceDailyTask2TaskNotCompleted,
        diceGameRolls,
        diceGameResults,
        dicePeakRewardClaimed: peakRewardResult.dicePeakRewardClaimed,
        dicePeakRewardAlreadyClaimed: peakRewardResult.dicePeakRewardAlreadyClaimed,
      };
    }

    const doSignin = await fetchJson(
      "/webapi/signIn/doSignin",
      makePayload(userId, { dateNo: Number(dateNo), signInType: 2 })
    );
    let doSigninAlreadyClaimed = false;
    if (!isSuccessful(doSignin)) {
      const stateVal = Number(doSignin.state);
      if (stateVal === 100024 || stateVal === 500) {
        doSigninAlreadyClaimed = true;
      } else {
        assertSuccess("doSignin", doSignin);
      }
    }
    steps.push({ name: "doSignin", ok: true, alreadyClaimed: doSigninAlreadyClaimed, response: doSignin });

    const taskPrize = await fetchJson(
      "/webapi/task/getTaskPrize",
      makePayload(userId, { taskId: 1 })
    );
    let taskPrizeAlreadyClaimed = false;
    if (!isSuccessful(taskPrize)) {
      const stateVal = Number(taskPrize.state);
      if (stateVal === 100024 || stateVal === 100005 || stateVal === 500) {
        taskPrizeAlreadyClaimed = true;
      } else {
        assertSuccess("getTaskPrize", taskPrize);
      }
    }
    steps.push({ name: "getTaskPrize", ok: true, alreadyClaimed: taskPrizeAlreadyClaimed, response: taskPrize });

    let fullPrizeClaimed = false;
    {
      const fullPrize = await fetchJson(
        "/webapi/signIn/getfullPrize",
        makePayload(userId, { month: resolveMonthFromSignInData(signInList) })
      );
      if (isSuccessful(fullPrize)) {
        steps.push({ name: "getfullPrize", ok: true, response: fullPrize });
        fullPrizeClaimed = true;
      }
    }

const diceActivityName = resolveDiceActivityName();
    let diceDailyTask1Claimed = false;
    let diceDailyTask2Claimed = false;
    let diceDailyTask1TaskNotCompleted = false;
    let diceDailyTask2TaskNotCompleted = false;
    let diceGameRolls = 0;
    const diceGameResults = [];

    const diceDailyTask1 = await fetchJson(
      "/webapi/DiceAct/getDailyTask",
      makePayload(userId, { activityName: diceActivityName, taskId: 1 })
    );
    if (isSuccessful(diceDailyTask1)) {
      steps.push({ name: "diceGetDailyTask1", ok: true, response: diceDailyTask1 });
      diceDailyTask1Claimed = true;
    } else {
      const s = Number(diceDailyTask1 && diceDailyTask1.state);
      if (s === 400005) {
        steps.push({ name: "diceGetDailyTask1", ok: true, taskNotCompleted: true, response: diceDailyTask1 });
        diceDailyTask1Claimed = true;
        diceDailyTask1TaskNotCompleted = true;
      } else if (s === 100024 || s === 100005 || s === 400004 || s === 500) {
        steps.push({ name: "diceGetDailyTask1", ok: true, alreadyClaimed: true, response: diceDailyTask1 });
        diceDailyTask1Claimed = true;
      } else {
        steps.push({ name: "diceGetDailyTask1", ok: false, response: diceDailyTask1 });
      }
    }

    const diceDailyTask2 = await fetchJson(
      "/webapi/DiceAct/getDailyTask",
      makePayload(userId, { activityName: diceActivityName, taskId: 2 })
    );
    if (isSuccessful(diceDailyTask2)) {
      steps.push({ name: "diceGetDailyTask2", ok: true, response: diceDailyTask2 });
      diceDailyTask2Claimed = true;
    } else {
      const s = Number(diceDailyTask2 && diceDailyTask2.state);
      if (s === 400005) {
        steps.push({ name: "diceGetDailyTask2", ok: true, taskNotCompleted: true, response: diceDailyTask2 });
        diceDailyTask2Claimed = true;
        diceDailyTask2TaskNotCompleted = true;
      } else if (s === 100024 || s === 100005 || s === 400004 || s === 500) {
        steps.push({ name: "diceGetDailyTask2", ok: true, alreadyClaimed: true, response: diceDailyTask2 });
        diceDailyTask2Claimed = true;
      } else {
        steps.push({ name: "diceGetDailyTask2", ok: false, response: diceDailyTask2 });
      }
    }

    const activityInfo = await fetchJson(
      "/webapi/DiceAct/getActivityInfo",
      makePayload(userId, { activityName: diceActivityName })
    );
    if (isSuccessful(activityInfo) && activityInfo.data && typeof activityInfo.data.diceCount === "number") {
      const diceCount = activityInfo.data.diceCount;
      steps.push({ name: "diceGetActivityInfo", ok: true, response: activityInfo });
      for (let i = 0; i < diceCount; i++) {
        const roll = await fetchJson(
          "/webapi/DiceAct/startGame",
          makePayload(userId, { activityName: diceActivityName })
        );
        if (isSuccessful(roll)) {
          diceGameRolls++;
          diceGameResults.push(roll);
          steps.push({ name: "diceStartGame", ok: true, response: roll });
        } else {
          const rollState = Number(roll && roll.state);
          if (rollState === 400002 || rollState === 100024 || rollState === 100005 || rollState === 500) {
            steps.push({ name: "diceStartGame", ok: true, alreadyClaimed: true, response: roll });
            break;
          }
          steps.push({ name: "diceStartGame", ok: false, response: roll });
          break;
        }
      }
    } else {
      steps.push({ name: "diceGetActivityInfo", ok: false, response: activityInfo });
    }

    const peakRewardResult = await claimDicePeakReward({
      userId,
      diceActivityName,
      fetchJson,
      steps,
    });

    return {
      dateNo: Number(dateNo),
      steps,
      doSigninAlreadyClaimed,
      taskPrizeAlreadyClaimed,
      fullPrizeClaimed,
      diceDailyTask1Claimed,
      diceDailyTask1TaskNotCompleted,
      diceDailyTask2Claimed,
      diceDailyTask2TaskNotCompleted,
      diceGameRolls,
      diceGameResults,
      dicePeakRewardClaimed: peakRewardResult.dicePeakRewardClaimed,
      dicePeakRewardAlreadyClaimed: peakRewardResult.dicePeakRewardAlreadyClaimed,
    };
  }

  function createMfApiFetcher({ token, userId, fetchImpl }) {
    const doFetch = fetchImpl || fetch;

    return async function fetchJson(endpoint, body) {
      const response = await doFetch(`${API_ORIGIN}${endpoint}`, {
        method: "POST",
        credentials: "include",
        referrer: `${SITE_ORIGIN}/`,
        referrerPolicy: "unsafe-url",
        headers: {
          Accept: "application/json, text/plain, */*",
          "Content-Type": "application/json",
          token,
          userId: String(userId),
        },
        body: JSON.stringify(body),
      });

      const text = await response.text();
      let json;
      try {
        json = text ? JSON.parse(text) : {};
      } catch (error) {
        throw new Error(`Invalid JSON from ${endpoint}: ${text.slice(0, 160)}`);
      }

      if (!response.ok) {
        throw new Error(`${endpoint} HTTP ${response.status}: ${json.message || response.statusText}`);
      }

      return json;
    };
  }

  async function getCaptcha(fetchImpl) {
    const doFetch = fetchImpl || fetch;
    const response = await doFetch(`${API_ORIGIN}/webapi/login/getCaptcha`, {
      method: "GET",
      credentials: "include",
      referrer: `${SITE_ORIGIN}/`,
      referrerPolicy: "unsafe-url",
      headers: {
        Accept: "application/json, text/plain, */*",
        token: "undefined",
        userId: "undefined",
      },
    });

    if (!response.ok) {
      throw new Error(`getCaptcha HTTP ${response.status}`);
    }

    const blob = await response.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async function doLogin(username, password, code, fetchImpl) {
    const doFetch = fetchImpl || fetch;
    const response = await doFetch(`${API_ORIGIN}/webapi/login/doLogin`, {
      method: "POST",
      credentials: "include",
      referrer: `${SITE_ORIGIN}/`,
      referrerPolicy: "unsafe-url",
      headers: {
        Accept: "application/json, text/plain, */*",
        "Content-Type": "application/json",
        token: "undefined",
        userId: "undefined",
      },
      body: JSON.stringify({
        username,
        password,
        code,
        type: 1,
        source: "web",
      }),
    });

    const text = await response.text();
    let json;
    try {
      json = text ? JSON.parse(text) : {};
    } catch (error) {
      throw new Error(`Invalid JSON from doLogin: ${text.slice(0, 160)}`);
    }

    if (!response.ok) {
      const detail = json.message || response.statusText;
      throw new Error(`doLogin HTTP ${response.status}: ${detail} (state=${json.state}) | body: ${text.slice(0, 200)}`);
    }

    if (!isSuccessful(json)) {
      const detail = json && json.message ? json.message : "Login failed";
      const state = json && json.state ? json.state : "unknown";
      throw new Error(`doLogin failed: ${detail} (state=${state}) | body: ${text.slice(0, 200)}`);
    }

    const data = json.data || {};
    return {
      userId: data.userId ? String(data.userId) : "",
      token: data.token || "",
      username: data.username || username,
    };
  }

  return {
    API_ORIGIN,
    createCredentialsFromSources,
    createMfApiFetcher,
    doLogin,
    extractUserIdFromToken,
    extractUserIdFromUserInfoJson,
    findRewardForDate,
    getCaptcha,
    isFullPrizeEligible,
    resolveMonthFromSignInData,
    resolveSigninDateNo,
    runClaimSequence,
    selectBestCookie,
  };
});
