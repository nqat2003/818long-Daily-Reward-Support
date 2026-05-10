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

    const doSignin = await fetchJson(
      "/webapi/signIn/doSignin",
      makePayload(userId, { dateNo: Number(dateNo), signInType: 2 })
    );
    assertSuccess("doSignin", doSignin);
    steps.push({ name: "doSignin", ok: true, response: doSignin });

    const taskPrize = await fetchJson(
      "/webapi/task/getTaskPrize",
      makePayload(userId, { taskId: 1 })
    );
    assertSuccess("getTaskPrize", taskPrize);
    steps.push({ name: "getTaskPrize", ok: true, response: taskPrize });

    return {
      dateNo: Number(dateNo),
      steps,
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
    resolveSigninDateNo,
    runClaimSequence,
    selectBestCookie,
  };
});
